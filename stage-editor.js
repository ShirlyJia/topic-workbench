import {stageKey,stageNames,dispositions,stagePhase,transferred,validWorkLink} from './schedule-stages.js';
import {cardFlow,checkNativeMove,primaryAction} from './card-flow.js';
import {assigneeListMarkup,mountAssigneePicker} from './project-assignee.js';
import {stageOwners,moveStage,stageRule,stageChoices,columnPhase,queueAhead,priorityRank,finishOptions,initialDraft,placeDraft} from './schedule-stages.js';
import {esc,opt} from './stage-settings.js';
import {priorities,priorityLabel} from './project-priorities.js';

export const stageVersion=(state,p)=>JSON.stringify([state.scheduleStages,p?.pipeline,p?.planNodes,p?.researchCycle,p?.name,p?.scheduleDraft,p?.scheduleStage,p?.scheduleHistory,p?.lifecycle,p?.closed,p?.priority,p?.flow,p?.assignees,p?.result,p?.freezeReason,p?.terminationReason,p?.stageRestart,p?.participatingTeams]);
const memo=(title,text)=>text?`<div>${title}${esc(text)}</div>`:'';
function stageLog(p,names){
  const log=p.scheduleHistory||[];
  if(!log.length)return '';
  return `<details class="sb-log"><summary>阶段记录 · ${log.length}</summary>${[...log].reverse().map(e=>`<div>
    <small>${esc(e.date)}　${esc(e.actor)}</small>
    <strong>${esc(e.fromName||names[e.from]||'原阶段')}${e.from===e.to&&e.fromName===e.toName?' · 更新':' → '+esc(e.toName||names[e.to]||'原阶段')}${e.pipelineAction?' · '+esc(e.pipelineAction):e.outcome?' · '+esc(dispositions[e.outcome]):''}</strong>
    ${memo('负责人　',e.owners)}${memo('优先级　',e.priority)}${memo('开工　',e.startDate)}
    ${memo('',e.note)}${memo('优先排期原因　',e.reason)}
    ${validWorkLink(e.link)?`<a href="${esc(e.link)}" target="_blank" rel="noopener noreferrer">相关链接 ↗</a>`:''}
  </div>`).join('')}</details>`;
}
export function stageDetail(p,config,editable){
  const names=stageNames(config),key=stageKey(p),s=p.scheduleStage;
  const r=cardFlow(p,config),next=primaryAction(r);
  const label=r.manual?r.label:r.draft?(names[p.scheduleDraft.id]||r.label)+' · 待补充':
    transferred(p)?'落地完成 · '+(dispositions[s?.outcome]||names[key]||r.label):
    key==='ended'&&p.scheduleOutcome?names[key]+' · '+(dispositions[p.scheduleOutcome]||r.label):r.label;
  return `<div class="sb-detail"><span>项目阶段</span>${editable&&next.key&&next.key!=='archive'?
    `<button type="button" data-stage-edit="${esc(p.id)}" data-stage-action="${esc(next.key)}">${esc(label)} · ${esc(next.title)}</button>`:`<strong>${esc(label)}</strong>`}
    ${r.detailName&&key!=='ended'?esc(r.detailName):''}
    ${s?.startDate&&key!=='ended'?`<span>开工日 ${esc(s.startDate)}</span>`:''}
    ${validWorkLink(s?.link)?`<a href="${esc(s.link)}" target="_blank" rel="noopener noreferrer">${stagePhase(p)==='handoff'?'交接记录':'工程工作项'} ↗</a>`:''}
    ${key==='frozen'&&p.stageRestart?`<span>重启条件　${esc(p.stageRestart)}</span>`:''}
    ${stageLog(p,names)}</div>`;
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
    const pending=initialDraft(p),canPlace=from==='inbox'&&!s;
    const selected=target||pending?.id;
    const ruleFrom=stageRule(from,config);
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
    if(target&&!choices.includes(target))return notify('请从当前可用阶段中选择');
    const label=id=>{
      const phase=columnPhase(id,config);
      if(phase==='ended')return '结束工程跟踪';
      if(id===from)return '调整排期';
      if(phase==='handoff'&&!engineering&&!canPlace)return '确认接手 · '+names[id];
      if(source!=='inbox'&&phase!==source&&['research','delivery','handoff'].includes(phase)&&!(source==='research'&&phase==='delivery'))return '退回'+names[id];
      return names[id];
    };
    function save(input,priority,name,temporary=false){
      const now=getState(),record=creating?structuredClone(p):now.projects.find(item=>item.id===pid);
      if(!canMaintain())throw Error('需要维护权限');
      if(!record||stageVersion(now,record)!==initial)throw Error('项目进度已更新，请重新打开确认');
      if(!temporary)checkNativeMove(record,input,priority,now.scheduleStages);
      if(creating&&!name)throw Error('请填写项目名称');
      const ok=update(()=>{
        if(creating)record.name=name;
        if(temporary){
          const {id,owners,note,link,startDate,reason}=input;
          const fields={id,owners,priority:priority||'',note:note||''};
          for(const [key,value] of Object.entries({link,startDate,reason}))if(value!==null)fields[key]=value;
          placeDraft(record,fields,{config:now.scheduleStages});
        }else{
          if(priority)record.priority=priority;
          moveStage(now.projects,record,input,{actor:actor(),config:now.scheduleStages});
        }
        if(creating)api.insertProject(record);
        if(!engineering&&transferred(record))api.showResult(record);
      },temporary?'已归类，信息可稍后补充':creating?'已新建项目卡片':'已更新项目阶段',{rollbackOnSaveFailure:true});
      if(creating&&ok)onCreated?.(pid);
      if(ok&&!creating&&canPlace){
        document.querySelectorAll('[data-stage-card]').forEach(card=>{
          if(card.dataset.stageCard===pid)card.scrollIntoView({block:'nearest',inline:'nearest'});
        });
      }
      return ok;
    }
    const title=creating?'新建项目卡片':pending?'确认项目阶段':from==='inbox'?'项目归类':engineering?'工程进展':'项目流转';
    const heading=creating?field('name','项目名称','','text','required maxlength="180" placeholder="输入项目名称"'):
      `<div class="sb-source"><span>${esc(names[pending?.id||from])}</span>${esc(p.name)}${p.priority?' · '+esc(p.priority):''}</div>`;
    editor(title,`${heading}
      <label class="form-field"><span>${creating?'所在阶段':from==='inbox'?'按实际进度归类':'下一步'}</span><select name="nextStage">
      ${choices.map(id=>opt(id,label(id),selected===id)).join('')}</select></label>
      ${canPlace?`<div class="sb-place"><span>可以先移动卡片，稍后补齐信息再确认。</span>
        <button type="submit" data-place formnovalidate>${pending?'暂存修改':'先归类'}</button></div>`:''}
      <div class="sb-form"></div>${engineering||creating?'':`<div class="sb-life">${finishOptions(p).length?'<button type="button" data-life="completed">记录研究去向</button>':''}
      <button type="button" data-life="frozen">冻结</button><button type="button" data-life="terminated">终止</button></div>`}`,(form,submitter)=>{
      return save({id:form.get('nextStage'),owners:draft.owners,note:form.get('note'),link:form.get('link'),startDate:form.get('startDate'),reason:form.get('reason'),outcome:form.get('engineeringOutcome')},form.get('stagePriority'),form.get('name')?.trim(),canPlace&&submitter?.hasAttribute('data-place'));
    },'确认');
    const select=root.querySelector('[name="nextStage"]'),body=root.querySelector('.sb-form');
    const saved=new Map(),people=new Map();
    const existing=cardFlow(p,config);
    const planOwners=existing.plan?.followUps?.map(o=>({name:o.name})).filter(o=>o.name)||[];
    const sourceOwners=stageOwners(p);
    if(!sourceOwners.length&&existing.displayNames.length)people.set('current',planOwners.length?planOwners:existing.displayNames.map(name=>({name})));
    if(pending){
      const fields=new Map();
      for(const key of ['note','link','startDate','reason'])fields.set(key,pending[key]||'');
      if(pending.priority)fields.set('stagePriority',pending.priority);
      saved.set(pending.id,fields);
      if(pending.owners||pending.otherOwners){
        const receiving=['engineering','handoff'].includes(columnPhase(pending.id,config));
        if(pending.owners?.length)people.set(receiving?'handoff':'current',pending.owners);
        if(pending.otherOwners?.length)people.set(receiving?'current':'handoff',pending.otherOwners);
      }
    }
    let previous,ownerType;
    function draw(){
      if(previous){
        saved.set(previous,new Map([...body.querySelectorAll('[name]')].map(el=>[el.name,el.value])));
        if(ownerType)people.set(ownerType,draft.owners);
      }
      const target=select.value,to=columnPhase(target,config),plan=to==='engineering';
      const accepting=!engineering&&(to==='handoff'||plan);
      const submit=document.getElementById('editorSubmit');
      submit.textContent=accepting?'确认接手并记录落地完成':creating?'新建':canPlace?'确认阶段':'确认';
      const rule=stageRule(target,config),leaving=target!==from&&ruleFrom.exitNote;
      const place=root.querySelector('[data-place]');
      if(place){
        const editing=target===pending?.id;
        place.textContent=editing?'暂存修改':'先归类';
        place.previousElementSibling.textContent=editing?'信息还没齐，可以先保存已填的部分。':'先移动卡片，稍后补齐信息再确认。';
      }
      document.getElementById('editorError').hidden=true;
      previous=target;
      ownerType=to==='ended'?'':accepting?'handoff':'current';
      draft={pid,owners:people.get(ownerType)||(accepting?[]:sourceOwners)};
      const values=saved.get(target)||saved.get(pending?.id);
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
      const noteRequired=back||from===target||leaving||rule.note||accepting;
      const noteLabel=(back?'退回原因与下一步':from===target?'调整原因':to==='ready'?'研发结论与交接材料':accepting?'研发结论和接手依据':leaving?'转出说明':to==='delivery'?'交付说明':'补充说明')+(noteRequired?'':'（选填）');
      body.innerHTML=`${accepting?'<p class="sb-explain">确认接手后，项目从自由画板移入成果与历史，工程排期在这里继续跟踪。</p>':
        to==='delivery'?'<p class="sb-explain">准备代码、评测结果和复现说明，交付材料齐备后再提交给工程。</p>':''}
        ${canPlace||needPriority||to==='ready'||accepting?`<label class="form-field"><span>项目优先级</span><select name="stagePriority">
        ${priorityRank(p)>2?opt('',p.priority||'请选择优先级',true):''}
        ${priorities.map(key=>opt(key,priorityLabel(key),String(p.priority).trim()===key)).join('')}</select></label>`:''}
        <div class="form-field"><span>${accepting?'工程接手人':engineering?'工程负责人':['delivery','ready'].includes(to)?'算法交付人、工程对接人':'阶段负责人'}${rule.owner?'':'（选填）'}</span>
          <button type="button" class="sb-owner-pick" data-stage-owner="${esc(pid)}">${assigneeListMarkup(draft.owners,4)||'＋ 选择负责人'}</button></div>
        ${plan?field('startDate','开工日期',s?.startDate||'','date','required'):''}
        ${plan||to==='handoff'?field('link',plan?'工程工作项链接':'交接记录或工作项链接',s?.link||'','url','required placeholder="https://"'):''}
        ${plan&&!accepting&&!leaving&&source!=='engineering'?'':area('note',noteLabel,!back&&((accepting&&source==='ready')||to==='ready')?s?.note||'':'',2)}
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
