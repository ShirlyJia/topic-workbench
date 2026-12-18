import {reverseChanges} from './board-changes.js?v=20261218-1';
import {previewDeliveryUndo,applyDeliveryUndo} from './delivery-undo.js';
import {recordDeliveryLifecycle,reconcileDelivery} from './delivery-model.js';
import {projectLifecycle,recordProjectLifecycle} from './project-lifecycle.js';
import {boardRequest} from './board-delta.js?v=20261217-1';

const times=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
export function preserveHistory(current,candidate,reason,actor) {
  const next=applyDeliveryUndo(current,candidate,{reason,actor});
  const from=new Map(current.projects.map(p=>[p.id,p]));
  for(const p of next.projects){
    const old=from.get(p.id);
    if(old&&projectLifecycle(old)!==projectLifecycle(p)){
      recordProjectLifecycle(p,projectLifecycle(old),projectLifecycle(p));
    }
  }
  recordDeliveryLifecycle(next,current,{actor});
  reconcileDelivery(next);
  return next;
}

// No historical board is ever published. Read the latest head, check all
// changed values and send one new conditional edit against that exact head.
export async function submitRecovery({item,mode,request,check,validate,ask,actor,approve=()=>true}){
  const history={revision:item.revision,mode};
  const [{changes},base]=await Promise.all([
    request('board-history?mode='+mode+'&revision='+item.revision),request('board')
  ]);
  if(!check())throw Error('有尚未同步的编辑，已保留草稿。请同步后重试。');
  if(!changes?.length)throw Error('没有可以恢复的内容。');
  const candidate=reverseChanges(base.data,changes);
  const preview=previewDeliveryUndo(base.data,candidate);
  const reason=preview.requiresReason?await ask(preview.changes):'';
  if(reason===null||!check()||!approve())return null;
  const data=preserveHistory(base.data,candidate,reason,actor);
  validate(data);
  const ticket={data,history,baseRevision:base.revision,writeId:crypto.randomUUID().replaceAll('-','')};
  const patch=base.boardPatch===1?await boardRequest(ticket,{revision:base.revision,raw:JSON.stringify(base.data)}).catch(()=>ticket):ticket;
  if(!check()||!approve())return null;
  const send=body=>request('board',{method:'PUT',body:{...body,history},timeout:75000});
  let saved;
  try{saved=await send(patch);}
  catch(error){
    if(error.status===409)throw Error('线上版本已变化，未覆盖新内容。请刷新记录后重试。');
    if(patch===ticket||![400,422].includes(error.status)||!check())throw error;
    saved=await send(ticket);
  }
  if(!/^[a-f0-9]{32}$/.test(saved?.revision)||!Number.isFinite(Date.parse(saved.updatedAt)))throw Error('未收到保存确认，请刷新核对。');
  return {...saved,data};
}

export function createRecoveryPanel({button,request,check,validate,apply,actor,notify,flush}) {
  const dialog=document.createElement('dialog');
  dialog.className='board-recovery';
  dialog.setAttribute('aria-labelledby','recovery-title');
  dialog.innerHTML=`<header><h2 id="recovery-title">撤销与回收站</h2><button type="button" class="recovery-close" aria-label="关闭撤销与回收站">×</button></header>
    <nav aria-label="恢复范围"><button type="button" data-mode="undo">我的操作</button><button type="button" data-mode="trash">回收站</button></nav>
    <p class="recovery-help"></p><div class="recovery-status" role="status"></div><ol></ol>
    <footer><span>北京时间</span><button type="button" class="recovery-refresh">刷新记录</button></footer>`;
  document.body.append(dialog);
  const el=s=>dialog.querySelector(s),list=el('ol'),status=el('.recovery-status');
  let busy=false,mode='undo',sequence=0,resolveReason;
  function lock(value){
    busy=value;
    dialog.querySelectorAll('button').forEach(b=>b.disabled=value);
  }
  function ask(changes){
    return new Promise(resolve=>{
      resolveReason=resolve;
      list.replaceChildren();
      status.textContent='这次操作涉及交付记录。原记录会保留，请填写调整理由。';
      const form=document.createElement('form');
      const label=document.createElement('label');
      label.textContent=changes.map(c=>c.projectName+' · '+(c.nodeTitle||'未命名计划')).join('、');
      const input=document.createElement('input');
      input.placeholder='调整理由';input.required=true;input.maxLength=500;input.setAttribute('aria-label','撤销理由');
      const submit=document.createElement('button');submit.type='submit';submit.textContent='确认并留档';
      const cancel=document.createElement('button');cancel.type='button';cancel.textContent='取消';
      cancel.onclick=()=>{resolveReason=null;resolve(null);};
      form.onsubmit=event=>{event.preventDefault();if(input.value.trim()){resolveReason=null;resolve(input.value.trim());}};
      form.append(label,input,cancel,submit);list.append(form);input.focus();
    });
  }
  async function run(item){
    if(busy)return;
    lock(true);
    status.textContent='正在核对最新版本…';
    try{
      const saved=await submitRecovery({item,mode,request,check,validate,ask,actor:actor(),approve:()=>dialog.open});
      if(!saved){lock(false);if(dialog.open)await load();return;}
      const applied=apply(saved);
      dialog.close();
      notify(applied?(mode==='undo'?'已撤销本次修改':'已恢复删除的内容'):'线上已保存，本机草稿已保留，请核对后同步。');
    }catch(error){
      status.textContent=error.message;
      status.classList.add('has-error');
    }finally{lock(false);}
  }
  async function load(){
    const seq=++sequence;
    list.replaceChildren();status.classList.remove('has-error');
    for(const b of dialog.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
    el('.recovery-help').textContent=mode==='undo'?'最近 7 天内本人最新 20 次同步。只撤销所选修改，保留其他人的编辑。':'保留近 30 天删除的项目、栏目、材料等。按同一次删除恢复关联内容。';
    status.textContent='正在读取…';
    try{
      const response=await request('board-history');
      if(seq!==sequence||!dialog.open)return;
      const items=response[mode];
      status.textContent=items.length?'':mode==='undo'?'暂无可撤销的操作。':'回收站为空。';
      for(const item of items){
        const li=document.createElement('li'),info=document.createElement('div'),name=document.createElement('strong'),time=document.createElement('time'),action=document.createElement('button');
        name.textContent=item.label;time.dateTime=item.at;time.textContent=times.format(new Date(item.at));
        action.type='button';action.textContent=mode==='undo'?'撤销':'恢复';action.onclick=()=>run(item);
        info.append(name,time);li.append(info,action);list.append(li);
      }
    }catch(error){if(seq===sequence)status.textContent=error.message;}
  }
  el('.recovery-close').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  el('.recovery-refresh').onclick=load;
  for(const b of dialog.querySelectorAll('[data-mode]'))b.onclick=()=>{mode=b.dataset.mode;load();};
  function open(next='undo'){
    if(!flush()||busy)return;
    mode=next;dialog.showModal();load();
  }
  button.addEventListener('click',()=>open('trash'));
  return {open};
}
