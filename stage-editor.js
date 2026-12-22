import {assigneeListMarkup,mountAssigneePicker} from './project-assignee.js';
import {todayDate} from './delivery-model.js';
import {stages,stageKey,stageNames,stageOwners,dispositions,moveStage,nextStages,queueAhead,validateColumns,priorityRank,transferred,validWorkLink,finishOptions} from './schedule-stages.js';

export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opt=(id,name,selected)=>`<option value="${id}"${selected?' selected':''}>${esc(name)}</option>`;
export const stageVersion=(state,p)=>JSON.stringify([state.scheduleStages,p?.scheduleStage,p?.scheduleHistory,p?.lifecycle,p?.closed,p?.priority,p?.flow,p?.assignees,p?.result,p?.freezeReason,p?.terminationReason,p?.stageRestart,p?.participatingTeams]);
const memo=(title,text)=>text?`<div>${title}${esc(text)}</div>`:'';
function stageLog(p,names){
  const log=p.scheduleHistory||[];
  if(!log.length)return '';
  return `<details class="sb-log"><summary>阶段记录 · ${log.length}</summary>${[...log].reverse().map(e=>`<div>
    <small>${esc(e.date)}　${esc(e.actor)}</small>
    <strong>${esc(names[e.from])}${e.from===e.to?' · 更新':' → '+esc(names[e.to])}${e.outcome?' · '+esc(dispositions[e.outcome]):''}</strong>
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
    ${s?.startDate&&key!=='ended'?`<span>${key==='scheduled'?'计划开工':'开工'} ${esc(s.startDate)}</span>`:''}
    ${validWorkLink(s?.link)?`<a href="${esc(s.link)}" target="_blank" rel="noopener noreferrer">${key==='handoff'?'交接记录':'工程工作项'} ↗</a>`:''}
    ${key==='frozen'&&p.stageRestart?`<span>重启条件　${esc(p.stageRestart)}</span>`:''}
    ${stageLog(p,names)}</div>`;
}
export function editColumns({getState,editor,update}){
  const config=getState().scheduleStages||stages,initial=JSON.stringify(config);
  const defaults=stageNames();
  editor('管理阶段',`<p class="sb-explain">改名和排序对所有人可见。调整的是看板列顺序，流转条件不变。</p>
    <div class="sb-config">${config.map(({id,name})=>`<div data-config="${id}">
      <span>${defaults[id]}</span><input aria-label="${defaults[id]}的显示名称" value="${esc(name)}" maxlength="16" required>
      <button type="button" data-shift="-1" aria-label="向左移">↑</button><button type="button" data-shift="1" aria-label="向右移">↓</button>
    </div>`).join('')}</div><button type="button" class="sb-reset">恢复默认名称和顺序</button>`,()=>{
    if(JSON.stringify(getState().scheduleStages||stages)!==initial)throw Error('阶段配置已更新，请重新打开');
    const next=[...box.children].map(row=>({id:row.dataset.config,name:row.querySelector('input').value.trim()}));
    validateColumns(next);
    if(JSON.stringify(next)===initial)return true;
    return update(()=>{getState().scheduleStages=next;},'已更新阶段',{rollbackOnSaveFailure:true});
  });
  const box=document.querySelector('#editorFields .sb-config');
  box.addEventListener('click',e=>{
    const button=e.target.closest('[data-shift]');if(!button)return;
    const row=button.parentNode;
    if(button.dataset.shift==='-1')row.previousElementSibling?.before(row);
    else row.nextElementSibling?.after(row);
    button.focus();
  });
  box.nextElementSibling.onclick=()=>stages.forEach(({id,name})=>{
    const row=box.querySelector(`[data-config="${id}"]`);row.querySelector('input').value=name;box.append(row);
  });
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
  function open(pid,target=''){
    if(!canMaintain()||!flush())return;
    const state=getState(),p=state.projects.find(item=>item.id===pid);if(!p)return;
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
    const choices=nextStages[from];
    if(target&&!choices.includes(target))return notify('请按照流转规则选择下一阶段');
    const labels={
      research:from==='inbox'?names.research:'退回'+names.research+'补验',
      ready:names.ready,
      handoff:engineering?'退回'+names.handoff:'确认接手 · '+names.handoff,
      scheduled:from==='scheduled'?'调整排期':names.scheduled,engineering:names.engineering,
      ended:'结束工程跟踪'
    };
    function save(input,priority){
      const now=getState(),record=now.projects.find(item=>item.id===pid);
      if(!record||stageVersion(now,record)!==initial)throw Error('项目进度已更新，请重新打开确认');
      return update(()=>{
        if(priority)record.priority=priority;
        moveStage(now.projects,record,input,{actor:actor()});
        if(!engineering&&transferred(record))api.showResult(record);
      },'已更新项目阶段',{rollbackOnSaveFailure:true});
    }
    const title=from==='inbox'?'确认当前阶段':engineering?'工程进展':'项目流转';
    editor(title,`<div class="sb-source"><span>${esc(names[from])}</span>${esc(p.name)}${p.priority?' · '+esc(p.priority):''}</div>
      <label class="form-field"><span>${from==='inbox'?'按实际进度归类':'下一步'}</span><select name="nextStage">
      ${choices.map(id=>opt(id,labels[id],target===id)).join('')}</select></label>
      <div class="sb-form"></div>${engineering?'':`<div class="sb-life">${finishOptions(p).length?'<button type="button" data-life="completed">记录研究去向</button>':''}
      <button type="button" data-life="frozen">冻结</button><button type="button" data-life="terminated">终止</button></div>`}`,form=>{
      return save({id:form.get('nextStage'),owners:draft.owners,note:form.get('note'),link:form.get('link'),startDate:form.get('startDate'),reason:form.get('reason'),outcome:form.get('engineeringOutcome')},form.get('stagePriority'));
    },'确认');
    const select=root.querySelector('[name="nextStage"]'),body=root.querySelector('.sb-form');
    function draw(){
      const to=select.value,plan=to==='scheduled',start=to==='engineering';
      const accepting=!engineering&&(to==='handoff'||plan||start);
      const submit=document.getElementById('editorSubmit');
      submit.textContent=accepting?'确认接手并记录落地完成':'确认';
      document.getElementById('editorError').hidden=true;
      draft={pid,owners:accepting?[]:stageOwners(p)};
      if(to==='ended'){
        body.innerHTML=`<p class="sb-explain">只更新工程去向，保留落地成果。暂未确定是否投入时，保留在「${esc(names.handoff)}」。</p>
          <label class="form-field"><span>工程去向</span><select name="engineeringOutcome">
            ${from==='engineering'?opt('delivered','工程已交付',true):''}${opt('notPlanned','确定不开发或停止投入')}
          </select></label>${area('note','交付结果或停止原因','',3)}`;
        return;
      }
      const back=from!=='inbox'&&(to==='research'||to==='handoff'&&engineering);
      const needPriority=(plan||start)&&priorityRank(p)>2;
      const noteLabel=back?'退回原因与下一步':from===to?'调整原因':to==='ready'?'研发结论与交接材料':accepting?'研发结论和接手依据':'补充说明（选填）';
      body.innerHTML=`${accepting?'<p class="sb-explain">确认接手后，项目从自由画板移入成果与历史，工程排期在这里继续跟踪。</p>':
        from==='inbox'?'<p class="sb-explain">首次归类可直接登记已有进度，之后按阶段流转。</p>':''}
        ${needPriority||to==='ready'||accepting?`<label class="form-field"><span>项目优先级</span><select name="stagePriority">
        ${priorityRank(p)>2?opt('',p.priority||'请选择优先级',true):''}
        ${['P0','P1','P2'].map(key=>opt(key,key,String(p.priority).trim()===key)).join('')}</select></label>`:''}
        <div class="form-field"><span>${accepting?'工程接手人':engineering?'工程负责人':'阶段负责人'}</span>
          <button type="button" class="sb-owner-pick" data-stage-owner="${esc(pid)}">${assigneeListMarkup(draft.owners,4)||'＋ 选择负责人'}</button></div>
        ${plan||start?field('startDate',plan?'计划开工日期':'实际开工日期',start?todayDate():s?.startDate||'','date','required '+(start?'max="'+todayDate()+'"':from==='inbox'?'':'min="'+todayDate()+'"')):''}
        ${plan||start||accepting?field('link',start||plan?'工程工作项链接':'交接记录或工作项链接',s?.link||'','url','required placeholder="https://"'):''}
        ${(start||plan)&&!accepting&&to!==from?'':area('note',noteLabel,accepting&&from==='ready'?s?.note||'':'',2)}
        <div class="sb-exception"></div>`;
      const priority=body.querySelector('[name=stagePriority]');
      if(plan&&from==='handoff'){
        const check=()=>{
          const count=queueAhead(state.projects,{...p,priority:priority?.value||p.priority}).length;
          body.querySelector('.sb-exception').innerHTML=count?area('reason',`还有 ${count} 个更高优先级项目待排期，请说明本次优先安排的原因`,'',2):'';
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
