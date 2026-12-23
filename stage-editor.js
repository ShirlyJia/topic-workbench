import {assigneeListMarkup,mountAssigneePicker} from './project-assignee.js';
import {stages,stageKey,stageNames,stageOwners,dispositions,moveStage,stageColumns,stageChoices,columnPhase,stagePhase,queueAhead,validateColumns,priorityRank,transferred,validWorkLink,finishOptions} from './schedule-stages.js';

export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opt=(id,name,selected)=>`<option value="${id}"${selected?' selected':''}>${esc(name)}</option>`;
export const stageVersion=(state,p)=>JSON.stringify([state.scheduleStages,p?.name,p?.scheduleStage,p?.scheduleHistory,p?.lifecycle,p?.closed,p?.priority,p?.flow,p?.assignees,p?.result,p?.freezeReason,p?.terminationReason,p?.stageRestart,p?.participatingTeams]);
const memo=(title,text)=>text?`<div>${title}${esc(text)}</div>`:'';
function stageLog(p,names){
  const log=p.scheduleHistory||[];
  if(!log.length)return '';
  return `<details class="sb-log"><summary>阶段记录 · ${log.length}</summary>${[...log].reverse().map(e=>`<div>
    <small>${esc(e.date)}　${esc(e.actor)}</small>
    <strong>${esc(e.fromName||names[e.from]||'原阶段')}${e.from===e.to?' · 更新':' → '+esc(e.toName||names[e.to]||'原阶段')}${e.outcome?' · '+esc(dispositions[e.outcome]):''}</strong>
    ${memo('负责人　',e.owners)}${memo('优先级　',e.priority)}${memo('开工　',e.startDate)}
    ${memo('',e.note)}${memo('优先排期原因　',e.reason)}
    ${validWorkLink(e.link)?`<a href="${esc(e.link)}" target="_blank" rel="noopener noreferrer">相关链接 ↗</a>`:''}
  </div>`).join('')}</details>`;
}
export function stageDetail(p,config,editable){
  const names=stageNames(config),key=stageKey(p),s=p.scheduleStage;
  const label=transferred(p)?'落地完成 · '+(dispositions[s?.outcome]||names[key]):names[key]+(key==='ended'&&p.scheduleOutcome?' · '+dispositions[p.scheduleOutcome]:'');
  return `<div class="sb-detail"><span>项目阶段</span>${editable?
    `<button type="button" data-stage-edit="${esc(p.id)}">${esc(label)}${key==='ended'||key==='frozen'?' · 恢复':' ⌄'}</button>`:`<strong>${esc(label)}</strong>`}
    ${s&&key!=='ended'?esc(s.owners.map(o=>o.name).join('、')):''}
    ${s?.startDate&&key!=='ended'?`<span>开工日 ${esc(s.startDate)}</span>`:''}
    ${validWorkLink(s?.link)?`<a href="${esc(s.link)}" target="_blank" rel="noopener noreferrer">${stagePhase(p)==='handoff'?'交接记录':'工程工作项'} ↗</a>`:''}
    ${key==='frozen'&&p.stageRestart?`<span>重启条件　${esc(p.stageRestart)}</span>`:''}
    ${stageLog(p,names)}</div>`;
}
export function editColumns({getState,editor,update,canMaintain},{focus,after}={}){
  const config=stageColumns(getState().scheduleStages),initial=JSON.stringify(config);
  const defaults=stageNames();
  const occupied=id=>getState().projects.some(p=>p.scheduleStage?.column===id);
  function row({id,name,phase}){
    const locked=phase&&occupied(id);
    return `<div data-config="${id}">
      ${phase?`<select aria-label="沿用哪个阶段的流转规则"${locked?' disabled title="移出全部项目后可调整规则"':''}>${stages.filter(s=>s.id!=='ended').map(s=>opt(s.id,s.name,s.id===phase)).join('')}</select>`:`<span>${defaults[id]}</span>`}
      <input aria-label="${esc(defaults[id]||'自定义阶段')}的显示名称" placeholder="阶段名称" value="${esc(name)}" maxlength="16" required>
      <button type="button" data-shift="-1" aria-label="向左移">↑</button><button type="button" data-shift="1" aria-label="向右移">↓</button>
      ${phase?`<button type="button" data-remove-column aria-label="移除空阶段"${locked?' disabled title="请先移出该阶段的项目"':''}>×</button>`:''}
    </div>`;
  }
  editor('管理阶段',`<p class="sb-explain">修改后所有人可见。新增阶段可选用已有的流转规则，移动列不会改变项目进度。</p>
    <div class="sb-config-head"><span>流转规则</span><span>显示名称</span></div>
    <div class="sb-config">${config.map(row).join('')}</div>
    <div class="sb-config-tools"><button type="button" class="sb-reset" data-new-column>＋ 新增阶段</button>
    <button type="button" class="sb-reset" data-reset-columns>恢复默认名称和顺序</button></div>`,()=>{
    if(!canMaintain()||JSON.stringify(stageColumns(getState().scheduleStages))!==initial)throw Error('阶段配置已更新，请重新打开');
    const next=[...box.children].map(el=>{
      const phase=el.querySelector('select')?.value;
      return {id:el.dataset.config,name:el.querySelector('input').value.trim(),...(phase?{phase}:{})};
    });
    validateColumns(next);
    for(const c of config)if(c.phase&&occupied(c.id)&&!next.some(s=>s.id===c.id&&s.phase===c.phase))throw Error('请先移出该阶段内的项目');
    if(JSON.stringify(next)===initial)return true;
    const ok=update(()=>{getState().scheduleStages=next;},'已更新阶段',{rollbackOnSaveFailure:true});
    if(ok&&inserted)document.querySelector(`[data-lane="${inserted}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
    return ok;
  });
  const box=document.querySelector('#editorFields .sb-config');
  let inserted;
  const add=id=>{
    inserted='custom-'+crypto.randomUUID();
    const el=box.querySelector(`[data-config="${id}"]`)||box.lastElementChild;
    const phase=el.querySelector('select')?.value||el.dataset.config;
    el.insertAdjacentHTML('afterend',row({id:inserted,name:'',phase:phase==='ended'?'research':phase}));
    el.nextElementSibling.querySelector('input').focus();
  };
  box.addEventListener('click',e=>{
    const button=e.target.closest('button');if(!button)return;
    const el=button.parentNode;
    if(button.hasAttribute('data-remove-column')){el.remove();return;}
    if(button.dataset.shift==='-1')el.previousElementSibling?.before(el);
    else el.nextElementSibling?.after(el);
    button.focus();
  });
  box.nextElementSibling.querySelector('[data-new-column]').onclick=()=>add('research');
  box.nextElementSibling.querySelector('[data-reset-columns]').onclick=()=>{
    const custom=[...box.querySelectorAll('[data-remove-column]')].map(b=>b.parentNode);
    for(const {id,name} of stages){
      const el=box.querySelector(`[data-config="${id}"]`);
      el.querySelector('input').value=name;box.append(el);
    }
    box.lastElementChild.before(...custom);
  };
  if(after)add(after);
  if(focus)box.querySelector(`[data-config="${focus}"] input`)?.select();
}
export function createStageEditor(api){
  const {getState,editor,update,field,area,flush,canMaintain,actor,notify,lifecycleEditor,reopen}=api;
  const root=document.getElementById('editorFields');
  let draft;
  if(canMaintain())mountAssigneePicker({
    root,stageOwners:true,beforeOpen:()=>true,knownPeople:()=>getState().projects.flatMap(stageOwners),
    getProject:button=>draft&&button.dataset.stageOwner===draft.pid?{id:draft.pid,assignees:draft.owners}:null,
    recentStorageKey:api.recentStorageKey,lookup:api.lookup,authorizeSearch:api.authorizeSearch,showPhotos:api.showPhotos,
    assign:(pid,people,button)=>{
      if(pid!==draft?.pid)return false;
      draft.owners=people;button.innerHTML=assigneeListMarkup(people,4)||'＋ 选择负责人';api.showPhotos?.(root,true);return true;
    }
  });
  function open(pid,target='',onCreated){
    if(!canMaintain()||!flush())return;
    const creating=pid===null;
    const state=getState(),p=creating?api.newProject():state.projects.find(item=>item.id===pid);if(!p)return;
    pid=p.id;
    const source=stagePhase(p),config=state.scheduleStages;
    const initial=stageVersion(state,p),from=stageKey(p),names=stageNames(state.scheduleStages),s=p.scheduleStage;
    const engineering=transferred(p);
    if(from==='ended'&&engineering){
      editor('恢复工程排期',`<p class="sb-explain">${esc(p.name)} 将回到「${esc(names.handoff)}」。落地成果和交接日期保留。</p>`+area('reason','重新排期原因','',2),form=>{
        const note=form.get('reason').trim();
        if(!note)throw Error('请填写重新排期原因');
        return save({id:'handoff',owners:s.owners,link:s.link,note});
      });return;
    }
    if(from==='ended'||from==='frozen')return reopen(pid);
    if(!engineering&&(target==='ended'||target==='frozen'))return lifecycleEditor(pid,target==='frozen'?'frozen':finishOptions(p).length?'completed':'terminated');
    const choices=stageChoices(p,config);
    if(target&&!choices.includes(target))return notify('请按照流转规则选择下一阶段');
    const label=id=>{
      const phase=columnPhase(id,config);
      if(phase==='ended')return '结束工程跟踪';
      if(id===from)return '调整排期';
      if(phase==='handoff'&&!engineering)return '确认接手 · '+names[id];
      if(source!=='inbox'&&phase!==source&&['research','delivery','handoff'].includes(phase)&&!(source==='research'&&phase==='delivery'))return '退回'+names[id];
      return names[id];
    };
    function save(input,priority,name){
      const now=getState(),record=creating?structuredClone(p):now.projects.find(item=>item.id===pid);
      if(!record||stageVersion(now,record)!==initial)throw Error('项目进度已更新，请重新打开确认');
      if(creating&&!name)throw Error('请填写项目名称');
      const ok=update(()=>{
        if(priority)record.priority=priority;
        if(creating)record.name=name;
        moveStage(now.projects,record,input,{actor:actor(),config:now.scheduleStages});
        if(creating)api.insertProject(record);
        if(!engineering&&transferred(record))api.showResult(record);
      },creating?'已新建项目卡片':'已更新项目阶段',{rollbackOnSaveFailure:true});
      if(creating&&ok)onCreated?.(pid);
      return ok;
    }
    const title=creating?'新建项目卡片':from==='inbox'?'确认当前阶段':engineering?'工程进展':'项目流转';
    const heading=creating?field('name','项目名称','','text','required maxlength="180" placeholder="输入项目名称"'):
      `<div class="sb-source"><span>${esc(names[from])}</span>${esc(p.name)}${p.priority?' · '+esc(p.priority):''}</div>`;
    editor(title,`${heading}
      <label class="form-field"><span>${creating?'所在阶段':from==='inbox'?'按实际进度归类':'下一步'}</span><select name="nextStage">
      ${choices.map(id=>opt(id,label(id),target===id)).join('')}</select></label>
      <div class="sb-form"></div>${engineering||creating?'':`<div class="sb-life">${finishOptions(p).length?'<button type="button" data-life="completed">记录研究去向</button>':''}
      <button type="button" data-life="frozen">冻结</button><button type="button" data-life="terminated">终止</button></div>`}`,form=>{
      return save({id:form.get('nextStage'),owners:draft.owners,note:form.get('note'),link:form.get('link'),startDate:form.get('startDate'),reason:form.get('reason'),outcome:form.get('engineeringOutcome')},form.get('stagePriority'),form.get('name')?.trim());
    },'确认');
    const select=root.querySelector('[name="nextStage"]'),body=root.querySelector('.sb-form');
    const saved=new Map(),people=new Map();
    let previous,ownerType;
    function draw(){
      if(previous){
        saved.set(previous,new Map([...body.querySelectorAll('[name]')].map(el=>[el.name,el.value])));
        if(ownerType)people.set(ownerType,draft.owners);
      }
      const target=select.value,to=columnPhase(target,config),plan=to==='engineering';
      const accepting=!engineering&&(to==='handoff'||plan);
      const submit=document.getElementById('editorSubmit');
      submit.textContent=accepting?'确认接手并记录落地完成':creating?'新建':'确认';
      document.getElementById('editorError').hidden=true;
      previous=target;
      ownerType=to==='ended'?'':accepting?'handoff':'current';
      draft={pid,owners:people.get(ownerType)||(accepting?[]:stageOwners(p))};
      const values=saved.get(target);
      const restore=()=>{
        for(const el of body.querySelectorAll('[name]'))if(values?.has(el.name))el.value=values.get(el.name);
      };
      if(to==='ended'){
        body.innerHTML=`<p class="sb-explain">只更新工程去向，保留落地成果。暂未确定是否投入时，保留在「${esc(names.handoff)}」。</p>
          <label class="form-field"><span>工程去向</span><select name="engineeringOutcome">
            ${source==='engineering'?opt('delivered','工程已交付',true):''}${opt('notPlanned','确定不开发或停止投入')}
          </select></label>${area('note','交付结果或停止原因','',3)}`;
        restore();return;
      }
      const back=source!==to&&source!=='inbox'&&(to==='research'||to==='delivery'&&source==='ready'||to==='handoff'&&engineering);
      const needPriority=plan&&priorityRank(p)>2;
      const noteLabel=back?'退回原因与下一步':from===target?'调整原因':to==='ready'?'研发结论与交接材料':accepting?'研发结论和接手依据':to==='delivery'?'交付说明（选填）':'补充说明（选填）';
      body.innerHTML=`${accepting?'<p class="sb-explain">确认接手后，项目从自由画板移入成果与历史，工程排期在这里继续跟踪。</p>':
        to==='delivery'?'<p class="sb-explain">准备代码、评测结果和复现说明，交付材料齐备后再提交给工程。</p>':!creating&&from==='inbox'?'<p class="sb-explain">首次归类可直接登记已有进度，之后按阶段流转。</p>':''}
        ${creating||needPriority||to==='ready'||accepting?`<label class="form-field"><span>项目优先级</span><select name="stagePriority">
        ${priorityRank(p)>2?opt('',p.priority||'请选择优先级',true):''}
        ${['P0','P1','P2'].map(key=>opt(key,key,String(p.priority).trim()===key)).join('')}</select></label>`:''}
        <div class="form-field"><span>${accepting?'工程接手人':engineering?'工程负责人':'阶段负责人'}</span>
          <button type="button" class="sb-owner-pick" data-stage-owner="${esc(pid)}">${assigneeListMarkup(draft.owners,4)||'＋ 选择负责人'}</button></div>
        ${plan?field('startDate','开工日期',s?.startDate||'','date','required'):''}
        ${plan||to==='handoff'?field('link',plan?'工程工作项链接':'交接记录或工作项链接',s?.link||'','url','required placeholder="https://"'):''}
        ${plan&&!accepting&&source!=='engineering'?'':area('note',noteLabel,!back&&((accepting&&source==='ready')||to==='ready')?s?.note||'':'',2)}
        <div class="sb-exception"></div>`;
      restore();
      const priority=body.querySelector('[name=stagePriority]');
      if(plan&&source!=='engineering'){
        let reason=values?.get('reason')||'';
        const check=()=>{
          reason=body.querySelector('[name=reason]')?.value??reason;
          const count=queueAhead(state.projects,{...p,priority:priority?.value||p.priority}).length;
          body.querySelector('.sb-exception').innerHTML=count?area('reason',`还有 ${count} 个更高优先级项目待排期，请说明本次优先安排的原因`,reason,2):'';
        };
        if(priority)priority.onchange=check;
        check();
      }
      api.showPhotos?.(body,true);
    }
    select.onchange=draw;draw();
    root.querySelectorAll('[data-life]').forEach(button=>button.onclick=()=>lifecycleEditor(pid,button.dataset.life));
  }
  return open;
}
