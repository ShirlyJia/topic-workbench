import {readProjectFlow, renameFlowNode, insertFlowNode, removeFlowNode, moveFlowNode, setCurrentFlowNode, setFlowNodeClosing, setFlowNodeReminder, setFlowNodeDate} from './project-flow.js';
import {assignmentPeople,canRemind,assigneeListMarkup} from './project-assignee.js';
import {projectLifecycle} from './project-lifecycle.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
  calendar:'M5 2v3m8-3v3M2 7h14M4 4h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  person:'M3 15c0-3 2.5-5 6-5s6 2 6 5M12 5.5a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  edit:'m3 12 9-9 3 3-9 9-4 1 1-4Zm7-7 3 3',
  add:'M3 9h12M9 3v12',prev:'m11 4-5 5 5 5',next:'m7 4 5 5-5 5',
  bin:'M2 5h14M7 2h4M4 5l1 11h8l1-11M7.5 8v5m3-5v5',
  close:'m4 4 10 10M14 4 4 14',check:'m3 9 4 4 8-8'
};
const icon=key=>'<svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[key]+'"/></svg>';
const tool=(key,label,attrs)=>'<button type="button" class="flow-tool" title="'+label+'" aria-label="'+label+'" '+attrs+'>'+icon(key)+'</button>';

function nodeMeta(node,current,editable){
  const id=esc(node.id),name=esc(node.title),date=node.estimatedDate,people=node.assignees||[];
  const when=date?'<time datetime="'+date+'">'+date+'</time>':'添加日期';
  const label=name+' · 预计完成日期'+(date?' '+date:'');
  const calendar=date||current&&editable?(editable?
    '<button type="button" class="flow-when" data-flow-calendar="'+id+'" title="'+label+'" aria-label="'+label+'">'+icon('calendar')+when+'</button>':
    '<span class="flow-when" title="'+label+'">'+icon('calendar')+when+'</span>'):'';
  if(!people.length)return calendar;
  const title=esc('负责人 · '+people.map(person=>person.name).join('、'));
  const caption=esc(people[0].name)+(people.length>1?' +'+(people.length-1):'');
  const owner=editable?'<button type="button" class="flow-owners" data-flow-assignee="'+id+'" title="'+title+'" aria-label="'+name+' · '+title+'">'+caption+'</button>':
    '<span class="flow-owners" title="'+title+'">'+caption+'</span>';
  return calendar+owner;
}

function contents(project,editable) {
  const flow=readProjectFlow(project),current=flow.nodes.findIndex(node=>node.id===flow.currentId);
  if(!editable&&!flow.nodes.length)return '';
  const steps=flow.nodes.map((node,index)=>{
    const active=index===current,passed=index<current,id=esc(node.id),name=esc(node.title);
    const mark='<span class="flow-dot" aria-hidden="true">'+(passed?icon('check'):'')+'</span>';
    const title=mark+'<span class="flow-name">'+name+'</span>';
    const step=active?' aria-current="step"':'';
    return '<div class="flow-node'+(active?' current':'')+(passed?' passed':'')+'" role="listitem" data-flow-node="'+id+'">'+
      (editable?'<button type="button" class="flow-node-label" data-flow-options="'+id+'" data-flow-drag="'+id+'" draggable="true" aria-controls="projectFlowSettings" aria-expanded="false" aria-label="编辑节点 '+name+'" title="'+name+' · 点击编辑，拖动排序"'+step+'>'+title+'</button>':
        '<span class="flow-node-label" title="'+name+'"'+step+'>'+title+'</span>')+
      '<div class="flow-meta">'+nodeMeta(node,active,editable)+'</div></div>';
  }).join('');
  const add=editable?'<button type="button" class="flow-add-button" data-flow-add="" aria-label="添加节点" title="添加节点">'+icon('add')+(steps?'':'添加节点')+'</button>':'';
  const links='<svg class="flow-links" aria-hidden="true" focusable="false"><path/></svg>';
  return '<div class="flow-strip"><span class="flow-strip-label">项目流程</span><div class="flow-rail" role="list" aria-label="项目流程节点">'+links+steps+'</div>'+add+'</div>'+
    (editable?'<div id="projectFlowSettings" class="flow-options" role="region" aria-label="编辑流程节点" hidden></div><p class="flow-save-error" role="status" hidden></p>':'');
}

function settingsMarkup(node,index,total,current,lifecycle) {
  const id=esc(node.id),name=esc(node.title),people=assignmentPeople(node),linked=people.some(canRemind);
  const date=node.estimatedDate||'';
  const closed=lifecycle==='completed'||lifecycle==='terminated';
  const aligned=current&&(node.closesProject?closed:lifecycle==='active');
  let switchLabel='设为当前节点';
  if(node.closesProject&&!closed)switchLabel=current?'结项':'设为当前并结项';
  if(!node.closesProject&&lifecycle!=='active')switchLabel=current?'恢复推进':'恢复推进并切换';
  const hint=linked?'进入此节点时，仅提醒已登录过工作台的负责人':'需选择已登录过工作台的负责人才能发送提醒';
  return '<div class="flow-settings-head">'+
    '<label class="flow-name-field">'+icon('edit')+'<input class="flow-title" data-flow-title="'+id+'" aria-label="节点名称" title="修改名称，按回车保存" value="'+name+'" maxlength="120" autocomplete="off"></label>'+
    (aligned?'<span class="flow-settings-current">当前节点</span>':'<button type="button" class="flow-activate" data-flow-current="'+id+'">'+switchLabel+'</button>')+
    '<div class="flow-edit-actions" role="group" aria-label="节点操作">'+
      tool('add','在后面添加节点','data-flow-add="'+id+'"')+
      tool('prev','前移','data-flow-move="'+id+'" data-step="-1"'+(index===0?' disabled':''))+
      tool('next','后移','data-flow-move="'+id+'" data-step="1"'+(index===total-1?' disabled':''))+
      tool('bin','删除节点','data-flow-remove="'+id+'" aria-expanded="false"')+
      tool('close','收起节点设置','data-flow-close-options')+
    '</div></div>'+
    '<div class="flow-settings-fields">'+
      '<div class="flow-date-setting"><label for="flowNodeDate">预计完成日期</label>'+
        '<div class="flow-date-control"><input id="flowNodeDate" data-flow-date="'+id+'" type="date" value="'+date+'" min="0001-01-01" max="9999-12-31">'+
          '<span class="flow-date-display" aria-hidden="true"><span>'+(date||'选择日期')+'</span>'+icon('calendar')+'</span></div>'+
        tool('close','清除日期','data-flow-clear-date="'+id+'"'+(date?'':' hidden'))+'</div>'+
      '<button type="button" class="flow-owner-setting" data-flow-assignee="'+id+'" aria-label="'+(people.length?'修改节点负责人':'选择节点负责人')+'">'+
        (people.length?assigneeListMarkup(people,1):icon('person')+'选择负责人')+'</button>'+
      '<label class="flow-switch" title="'+hint+'"><input type="checkbox" role="switch" aria-label="进入时飞书提醒" aria-describedby="flowReminderHint" data-flow-reminder="'+id+'"'+(node.notifyOnEntry?' checked':'')+(linked?'':' disabled')+'>进入时飞书提醒<span id="flowReminderHint" class="sr-only">'+hint+'</span></label>'+
      '<label class="flow-ending" title="以后切换到此节点时，项目将结项"><input type="checkbox" data-flow-closing="'+id+'"'+(node.closesProject?' checked':'')+'>结束节点</label>'+
    '</div>'+
    '<div class="flow-delete-check" hidden><span>删除此节点及其日期和负责人？</span><button type="button" data-flow-cancel-remove>取消</button><button type="button" data-flow-confirm-remove="'+id+'">确认删除</button></div>';
}

export function flowMarkup(project,{editable=true}={}) {
  const inner=contents(project,editable);
  return inner?'<section class="project-flow" data-project-flow="'+esc(project.id)+'" aria-label="项目流程"'+(editable?'':' data-flow-readonly')+'>'+inner+'</section>':'';
}

// Flex lines stretch all nodes to the row height. Route returns through the gap
// below that row so dates, names and controls always stay clear of the line.
function drawFlowLinks(rail){
  const bounds=rail.getBoundingClientRect();
  if(!bounds.width)return;
  const x=value=>Math.round(value-bounds.left)+.5;
  const y=value=>Math.round(value-bounds.top)+.5;
  const nodes=[...rail.querySelectorAll('.flow-node')].map(node=>{
    const box=node.getBoundingClientRect();
    const label=node.querySelector('.flow-node-label').getBoundingClientRect();
    const dot=node.querySelector('.flow-dot').getBoundingClientRect();
    return {left:x(box.left),right:x(box.right),top:y(box.top),bottom:y(box.bottom),
      start:x(label.left)-1,end:x(label.right)+1,center:y(dot.top+dot.height/2)};
  });
  let path='';
  for(let i=1;i<nodes.length;i++){
    const prev=nodes[i-1],next=nodes[i];
    path+='M'+prev.end+' '+prev.center;
    if(prev.top===next.top){
      path+='H'+next.start;
    }else{
      const right=prev.right+11,left=next.left-11,middle=(prev.bottom+next.top)/2;
      path+='H'+(right-6)+'a6 6 0 0 1 6 6V'+(middle-6)+'a6 6 0 0 1 -6 6'+
        'H'+(left+6)+'a6 6 0 0 0 -6 6V'+(next.center-6)+'a6 6 0 0 0 6 6H'+next.start+
        'm-3 -3l3 3 -3 3';
    }
  }
  rail.querySelector('.flow-links path').setAttribute('d',path);
}

/** Owns only the embedded strip. Project facts and persistence remain with the app. */
export function mountProjectFlow(root,{getProject,mutate,beforeCurrent,toast=()=>{},onChange=()=>{},onPendingChange=()=>{},canAutoSave=()=>true,showPhotos}={}) {
  const host=root?.matches?.('[data-project-flow]')?root:root?.querySelector('[data-project-flow]');
  const inert={flush:()=>true,destroy:()=>{}};
  if(!host)return inert;
  let rail;
  const layout=new ResizeObserver(()=>drawFlowLinks(rail));
  function watchRail(){
    layout.disconnect();
    rail=host.querySelector('.flow-rail');
    layout.observe(rail);
    rail.querySelectorAll('.flow-node,.flow-node-label').forEach(el=>layout.observe(el));
  }
  watchRail();
  if(host.hasAttribute('data-flow-readonly'))return {flush:inert.flush,destroy:()=>layout.disconnect()};
  const owner=host.dataset.projectFlow, controller=new AbortController();
  let committing=false, destroyed=false, dragging=null, saveTimer;
  const project=()=>{const value=getProject();return value?.id===owner?value:null;};
  const listen=(name,fn)=>host.addEventListener(name,fn,{signal:controller.signal});
  const error=message=>{const target=host.querySelector('.flow-save-error');if(target){target.textContent=message;target.hidden=!message;}if(message)toast(message);};
  const settings=()=>host.querySelector('.flow-options');
  const optionButton=id=>[...host.querySelectorAll('[data-flow-options]')].find(button=>button.dataset.flowOptions===id);
  function refresh(editId=null) {
    const value=project();if(!value||destroyed||!host.isConnected)return;
    host.innerHTML=contents(value,true);
    watchRail();
    if(editId)showOptions(editId,{focus:true});
  }
  function commit(input, {automatic=false} = {}) {
    if(!input?.dataset.flowPending)return true;
    clearTimeout(saveTimer);
    if(input.dataset.flowComposing==='true'){error('请完成输入后再切换。');return false;}
    const value=project();if(!value)return false;
    const next=input.value.trim();
    if(!next){input.setAttribute('aria-invalid','true');onPendingChange();error('请填写节点名称，或按 Esc 恢复。');return false;}
    let ok=false;committing=true;
    try {ok=mutate(()=>renameFlowNode(project(),input.dataset.flowTitle,next),'',{keepDetail:true})!==false;}
    catch(failure){error(failure.message||'节点名称未保存');}
    finally{committing=false;}
    if(!ok){error('节点修改尚未保存，请重试。');return false;}
    delete input.dataset.flowPending;input.removeAttribute('aria-invalid');
    if(!automatic)input.value=next;
    error('');onPendingChange();
    const trigger=optionButton(input.dataset.flowTitle);
    const name=trigger.querySelector('.flow-name'),previous=name.textContent;
    name.textContent=next;
    trigger.title=next+' · 点击编辑，拖动排序';
    trigger.setAttribute('aria-label','编辑节点 '+next);
    // Preserve the date/owner button under the pointer when blur saves a rename.
    for(const button of trigger.nextElementSibling.querySelectorAll('button')){
      const label=button.getAttribute('aria-label');
      if(label)button.setAttribute('aria-label',next+label.slice(previous.length));
      if(button.hasAttribute('data-flow-calendar'))button.title=button.getAttribute('aria-label');
    }
    onChange({kind:'rename',project:project(),nodeId:input.dataset.flowTitle});
    return true;
  }
  function flush(exceptId=null) {
    if(committing||destroyed)return true;
    let ok=true;for(const input of host.querySelectorAll('[data-flow-pending]'))if(input.dataset.flowTitle!==exceptId&&!commit(input))ok=false;
    return ok;
  }
  function change(kind,nodeId,operation,{focus=null,skipPendingId=null}={}) {
    if(!flush(skipPendingId)||!project())return false;
    let ok=false,result;committing=true;
    try {ok=mutate(()=>{result=operation(project());},'',{keepDetail:true})!==false;}
    catch(failure){error(failure.message||'流程修改未保存');}
    finally{committing=false;}
    if(!ok){error('流程修改尚未保存，请重试。');return false;}
    refresh(typeof focus==='function'?focus(result):focus);
    onChange({kind,project:project(),nodeId:result?.id||nodeId});return true;
  }
  function add(after) {
    const value=project();if(!value)return;
    const {nodes}=readProjectFlow(value);
    // The global + keeps a final closing step last. Insertion in the editor is exact.
    if(!after&&nodes.at(-1)?.closesProject)after=nodes.at(-2)?.id;
    return change('add',after,p=>{
      const inserted=insertFlowNode(p,after||null);
      if(!after&&nodes.length===1&&nodes[0].closesProject)moveFlowNode(p,inserted.id,0);
      return inserted;
    },{focus:result=>result.id});
  }
  function move(id,step) {
    const flow=readProjectFlow(project()),index=flow.nodes.findIndex(node=>node.id===id),next=index+step;
    if(index<0||next<0||next>=flow.nodes.length)return false;
    const saved=change('move',id,p=>moveFlowNode(p,id,next));
    if(saved){
      showOptions(id);
      const panel=settings();
      const nextAction=panel.querySelector('[data-step="'+step+'"]:enabled')||panel.querySelector('[data-flow-move]:enabled');
      nextAction?.focus({preventScroll:true});
    }
    return saved;
  }
  function closeOptions(restoreFocus=false) {
    const panel=settings();
    if(!panel||panel.hidden)return;
    const trigger=optionButton(panel.dataset.node);
    const input=panel.querySelector('[data-flow-title]');
    if(input)delete input.dataset.flowPending;
    trigger?.setAttribute('aria-expanded','false');
    panel.hidden=true;
    panel.replaceChildren();
    if(restoreFocus)trigger?.focus({preventScroll:true});
  }
  function showOptions(id,{focus=false}={}) {
    const value=project(),trigger=optionButton(id);
    if(!value||!trigger)return;
    const flow=readProjectFlow(value),index=flow.nodes.findIndex(node=>node.id===id);
    if(index<0)return;
    closeOptions();
    const panel=settings();
    panel.dataset.node=id;
    panel.innerHTML=settingsMarkup(flow.nodes[index],index,flow.nodes.length,id===flow.currentId,projectLifecycle(value));
    panel.hidden=false;
    trigger.setAttribute('aria-expanded','true');
    showPhotos?.(panel,true);
    if(focus){
      const input=panel.querySelector('[data-flow-title]');
      input.focus({preventScroll:true});input.select();
    }
  }
  function openCalendar(input){
    input.focus({preventScroll:true});
    // Keep a native, keyboard-editable date field even when the picker is unavailable.
    if(!input.showPicker)return;
    try{input.showPicker();input.dataset.picking='';}catch{}
  }
  function saveDate(input,date) {
    const id=input.dataset.flowDate;
    const value=project();if(!value)return;
    const flow=readProjectFlow(value),node=flow.nodes.find(n=>n.id===id);
    if(!node)return;
    const old=node.estimatedDate||'';
    if(!input.validity.valid&&date!=='')return;
    if(date===old)return;
    if(!flush()){input.value=old;return;}
    let ok=false;
    committing=true;
    try{ok=mutate(()=>setFlowNodeDate(project(),id,date),'',{keepDetail:true})!==false;}
    finally{committing=false;}
    if(!ok){input.value=old;error('节点日期未保存，请重试。');return;}
    input.value=date;
    settings().querySelector('.flow-date-display span').textContent=date||'选择日期';
    settings().querySelector('[data-flow-clear-date]').hidden=!date;
    const trigger=optionButton(id);
    const updated=readProjectFlow(project()).nodes.find(n=>n.id===id);
    trigger.nextElementSibling.innerHTML=nodeMeta(updated,flow.currentId===id,true);
    error('');onChange({kind:'date',project:project(),nodeId:id});
  }
  function scheduleSave(input) {
    clearTimeout(saveTimer);
    onPendingChange();
    if(input.dataset.flowComposing==='true')return;
    saveTimer=setTimeout(()=>{
      if(destroyed||!host.contains(input)||!input.dataset.flowPending)return;
      if(!input.value.trim()){input.setAttribute('aria-invalid','true');onPendingChange();return;}
      if(!canAutoSave()){scheduleSave(input);return;}
      commit(input,{automatic:true});
    },700);
  }
  listen('input',event=>{
    const input=event.target.closest('[data-flow-title]');if(!input)return;
    input.dataset.flowPending='true';input.removeAttribute('aria-invalid');scheduleSave(input);
  });
  listen('compositionstart',event=>{
    if(!event.target.matches('[data-flow-title]'))return;
    event.target.dataset.flowComposing='true';clearTimeout(saveTimer);onPendingChange();
  });
  listen('compositionend',event=>{
    if(!event.target.matches('[data-flow-title]'))return;
    delete event.target.dataset.flowComposing;
    event.target.dataset.flowPending='true';scheduleSave(event.target);
  });
  listen('focusout',event=>{
    if(event.target.matches('[data-flow-title]'))commit(event.target);
    if(event.target.matches('[data-flow-date]'))delete event.target.dataset.picking;
  });
  function confirmRemoval(show){
    const panel=settings();
    panel.querySelector('[data-flow-remove]').setAttribute('aria-expanded',String(show));
    panel.querySelector('.flow-delete-check').hidden=!show;
    panel.querySelector(show?'[data-flow-cancel-remove]':'[data-flow-remove]').focus({preventScroll:true});
  }
  listen('keydown',event=>{
    event.stopPropagation();
    if(event.target.matches('[data-flow-date]'))delete event.target.dataset.picking;
    const input=event.target.closest('[data-flow-title]'),panel=settings();
    const id=event.target.closest('[data-flow-node]')?.dataset.flowNode||panel.dataset.node;
    if(event.isComposing||input?.dataset.flowComposing==='true')return;
    if(event.key==='Escape'&&!panel.hidden){
      event.preventDefault();
      if(!panel.querySelector('.flow-delete-check').hidden){confirmRemoval(false);return;}
      clearTimeout(saveTimer);closeOptions(true);error('');onPendingChange();return;
    }
    if(event.altKey&&['ArrowLeft','ArrowRight'].includes(event.key)&&id&&!event.target.matches('[data-flow-date]')){
      event.preventDefault();move(id,event.key==='ArrowLeft'?-1:1);return;
    }
    if(input&&event.key==='Enter'){
      event.preventDefault();
      if(commit(input)){if(event.shiftKey)add(id);else closeOptions(true);}
    }
  });
  listen('click',event=>{
    if(event.target.matches('[data-flow-date]')&&event.detail&&event.target.showPicker){
      openCalendar(event.target);return;
    }
    const button=event.target.closest('button');
    if(!button||button.hasAttribute('data-flow-assignee'))return;
    event.stopPropagation();
    if(button.hasAttribute('data-flow-add')){add(button.dataset.flowAdd);return;}
    if(button.hasAttribute('data-flow-current')){if(!flush()||beforeCurrent?.(button.dataset.flowCurrent))return;change('current',button.dataset.flowCurrent,p=>setCurrentFlowNode(p,button.dataset.flowCurrent));return;}
    if(button.hasAttribute('data-flow-move')){move(button.dataset.flowMove,Number(button.dataset.step));return;}
    if(button.hasAttribute('data-flow-options')){
      const id=button.dataset.flowOptions,panel=settings();
      if(!flush())return;
      if(!panel.hidden&&panel.dataset.node===id)closeOptions(true);
      else showOptions(id,{focus:event.detail===0||!window.matchMedia('(pointer:coarse)').matches});
      return;
    }
    if(button.hasAttribute('data-flow-calendar')){
      if(!flush())return;
      const id=button.dataset.flowCalendar;
      if(settings().hidden||settings().dataset.node!==id)showOptions(id);
      openCalendar(settings().querySelector('[data-flow-date]'));
      return;
    }
    if(button.hasAttribute('data-flow-clear-date')){
      const input=settings().querySelector('[data-flow-date]');
      saveDate(input,'');input.focus({preventScroll:true});return;
    }
    if(button.hasAttribute('data-flow-remove')){confirmRemoval(true);return;}
    if(button.hasAttribute('data-flow-cancel-remove')){confirmRemoval(false);return;}
    if(button.hasAttribute('data-flow-confirm-remove')){
      const id=button.dataset.flowConfirmRemove;
      change('remove',id,p=>removeFlowNode(p,id),{skipPendingId:id});return;
    }
    if(button.hasAttribute('data-flow-close-options')&&flush())closeOptions(true);
  });
  listen('change',event=>{
    if(event.target.hasAttribute('data-flow-date')){
      const input=event.target;
      if(input.validity.valid)saveDate(input,input.value);
      return;
    }
    const input=event.target.closest('[data-flow-closing],[data-flow-reminder]');if(!input)return;
    const checked=input.checked;
    const reminder=input.hasAttribute('data-flow-reminder'),id=reminder?input.dataset.flowReminder:input.dataset.flowClosing;
    const update=reminder?setFlowNodeReminder:setFlowNodeClosing;
    if(change(reminder?'reminder':'closing',id,p=>update(p,id,checked))){
      showOptions(id);
      settings().querySelector(reminder?'[data-flow-reminder]':'[data-flow-closing]')?.focus({preventScroll:true});
    }else input.checked=!checked;
  });
  listen('dragstart',event=>{
    const handle=event.target.closest('[data-flow-drag]');if(!handle)return;
    if(!flush()){event.preventDefault();return;}
    closeOptions();
    dragging=handle.dataset.flowDrag;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',dragging);handle.closest('.flow-node').classList.add('dragging');
  });
  listen('dragover',event=>{
    if(!dragging)return;const target=event.target.closest('[data-flow-node]');if(!target)return;
    event.preventDefault();event.dataTransfer.dropEffect='move';host.querySelectorAll('.drop-target').forEach(el=>el.classList.remove('drop-target'));if(target.dataset.flowNode!==dragging)target.classList.add('drop-target');
  });
  listen('drop',event=>{
    if(!dragging)return;event.preventDefault();event.stopPropagation();
    const id=dragging,target=event.target.closest('[data-flow-node]')?.dataset.flowNode;dragging=null;
    const index=readProjectFlow(project()).nodes.findIndex(node=>node.id===target);
    host.querySelectorAll('.dragging,.drop-target').forEach(el=>el.classList.remove('dragging','drop-target'));
    if(target&&target!==id&&index>=0)change('move',id,p=>moveFlowNode(p,id,index),{focus:id});
  });
  listen('dragend',()=>{dragging=null;host.querySelectorAll('.dragging,.drop-target').forEach(el=>el.classList.remove('dragging','drop-target'));});
  return {flush,showOptions,destroy(){destroyed=true;layout.disconnect();clearTimeout(saveTimer);closeOptions();controller.abort();}};
}
