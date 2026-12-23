import {setProjectLifecycle} from './project-flow.js';
import {projectLifecycle} from './project-lifecycle.js';
import {projectAssignees} from './project-assignee.js';
import {isDeliveryDate,todayDate} from './delivery-model.js';

// Column order is presentation only. Saved projects, edges and decisions use stable keys.
export const stages=[
  {id:'research',name:'算法研发'}, {id:'delivery',name:'算法交付'}, {id:'ready',name:'待工程接手'},
  {id:'handoff',name:'待排期'}, {id:'engineering',name:'工程中'}, {id:'ended',name:'已结束'}
];
const custom=id=>typeof id==='string'&&/^custom-[a-z0-9-]{1,60}$/.test(id);
const core=id=>stages.some(s=>s.id===id);
const canonical=id=>id==='scheduled'?'engineering':id;
// Read old boards without rewriting their saved configuration or historical events.
export function stageColumns(config=stages){
  if(!config.some(s=>s.id==='scheduled'))return config;
  const columns=config.filter(s=>s.id!=='scheduled').map(s=>({...s}));
  const delivery={...stages.find(s=>s.id==='delivery')};
  while(columns.some(s=>s.name.trim()===delivery.name))delivery.name='算法交付 '+(Number(delivery.name.split(' ')[1]||1)+1);
  columns.splice(columns.findIndex(s=>s.id==='research')+1,0,delivery);
  return columns;
}
export const stageNames=config=>Object.fromEntries([
  ['inbox','待归类'],['frozen','已冻结'],['scheduled',config?.find(s=>s.id==='scheduled')?.name||'已排期'],
  ...stageColumns(config).map(s=>[s.id,s.name])
]);
export function columnPhase(id,config){
  return stageColumns(config).find(s=>s.id===id)?.phase||canonical(id);
}
const flexible=phase=>['research','delivery','ready'].includes(phase);
export function stageRule(id,config){
  const column=stageColumns(config).find(c=>c.id===id),rule=column?.rule||{},phase=column?.phase||id;
  return {
    enter:rule.enter||'',leave:rule.leave||'',flexible:flexible(phase),
    owner:!flexible(phase)||rule.owner!==false,
    note:flexible(phase)?rule.note??(phase==='ready'):phase==='handoff'||phase==='ended',
    exitNote:!!rule.exitNote
  };
}
function validateRule(rule,phase){
  if(rule===undefined)return;
  if(!rule||typeof rule!=='object'||Array.isArray(rule))throw Error('无效的阶段规则');
  for(const [key,value] of Object.entries(rule)){
    if(['enter','leave'].includes(key)){
      if(typeof value!=='string'||value.length>600)throw Error('每条阶段说明最多 600 个字');
    }else if(typeof value!=='boolean'||!(key==='exitNote'||flexible(phase)&&['owner','note'].includes(key))){
      throw Error('无效的阶段确认条件');
    }
  }
}
export const dispositions={
  handedOff:'落地完成',delivered:'工程已交付',notPlanned:'工程不开发',research:'研究结论',foundation:'转交基模',paper:'论文沉淀',product:'产品探索',terminated:'终止'
};
// Engineering follows a completed research result. Its own progress cannot
// close the research a second time, change the completion day, or reopen it.
export const transferred=p=>projectLifecycle(p)==='completed'&&p.scheduleOutcome==='handedOff';
export function stagePhase(p){
  const kind=projectLifecycle(p);
  if(kind==='frozen')return 'frozen';
  if(kind==='terminated')return 'ended';
  const id=canonical(p.scheduleStage?.id);
  if(kind==='completed')return transferred(p)?id||'ended':'ended';
  return ['research','delivery','ready'].includes(id)?id:'inbox';
}
export function stageKey(p){
  const phase=stagePhase(p);
  return phase===canonical(p.scheduleStage?.id)&&p.scheduleStage?.column||phase;
}
// An initial placement only affects the schedule board. Lifecycle, queues and
// the calendar use confirmed stages, even when the draft points to engineering.
export const initialDraft=p=>stagePhase(p)==='inbox'?p.scheduleDraft:undefined;
export const boardLane=p=>initialDraft(p)?.id||stageKey(p);
export const boardOwners=p=>initialDraft(p)?.owners??stageOwners(p);
export function stageOwners(p){
  const current=p.flow?.nodes?.find(n=>n.id===p.flow.currentId);
  return p.scheduleStage?.owners?.length?p.scheduleStage.owners:current?.assignees?.length?current.assignees:projectAssignees(p);
}
const priorityOrder=new Map([['P0',0],['P1',1],['P2',2]]);
export const priorityRank=p=>priorityOrder.get(typeof p.priority==='string'?p.priority.trim():'')??3;
export function queueAhead(projects,p){
  return projects.filter(other=>other.id!==p.id&&stagePhase(other)==='handoff'&&priorityRank(other)<priorityRank(p));
}
export const stageSince=p=>({frozen:p.frozenAt,ended:transferred(p)?p.scheduleStage?.since:p.closedAt})[stageKey(p)]||p.scheduleStage?.since||'';
export function compareStage(a,b){
  const key=stagePhase(a);
  if(key==='ended'||key==='frozen')return stageSince(b).localeCompare(stageSince(a));
  if(key==='engineering')return a.scheduleStage.startDate.localeCompare(b.scheduleStage.startDate)||priorityRank(a)-priorityRank(b);
  return priorityRank(a)-priorityRank(b)||stageSince(a).localeCompare(stageSince(b));
}
export const nextStages={
  inbox:['research','delivery','ready','handoff','engineering'],
  research:['delivery'],delivery:['ready','research'],ready:['handoff','delivery','research'],
  handoff:['engineering','ended'],engineering:['ended','engineering','handoff'],frozen:[],ended:[]
};
// A custom column shares its selected phase's entry checks and outgoing transitions.
// Its display position may change without changing the state of any card.
export function stageChoices(p,config){
  const phase=stagePhase(p),from=stageKey(p);
  const choices=nextStages[phase].slice();
  if(from!==phase&&phase==='engineering')choices.splice(1,0,from);
  if(from!==phase&&!choices.includes(phase))choices.push(phase);
  for(const c of stageColumns(config)){
    if(c.phase&&c.id!==from&&(c.phase===phase||choices.includes(c.phase)))choices.push(c.id);
  }
  return choices;
}
export function finishOptions(p){
  return ['research','inbox'].includes(stagePhase(p))?['research','foundation','paper','product']:[];
}
export function validateColumns(config){
  if(config===undefined)return;
  if(!Array.isArray(config))throw Error('阶段配置无效');
  const ids=new Set(config.map(s=>s?.id)),legacy=ids.has('scheduled');
  if(ids.size!==config.length||!stages.every(s=>ids.has(legacy&&s.id==='delivery'?'scheduled':s.id))||
     (legacy&&config.length!==stages.length))throw Error('请保留完整的阶段列表');
  const names=new Set(['待归类','已冻结']);
  for(const {id,name,phase,rule} of config){
    validateRule(rule,phase||id);
    if(custom(id)){
      if(!core(phase)||phase==='ended')throw Error('请选择阶段的流转规则');
    }else if((!core(id)&&id!=='scheduled')||phase!==undefined)throw Error('阶段标识无效');
    if(typeof name!=='string'||!name.trim()||name.length>16)throw Error('阶段名称需填写 1 到 16 个字');
    if(names.has(name.trim()))throw Error('阶段名称不能重复');
    names.add(name.trim());
  }
}

export function laneProjects(projects,lane){
  const items=projects.filter(p=>boardLane(p)===lane);
  const rank=p=>p.scheduleRank?.lane===lane?p.scheduleRank.index:Infinity;
  return items.sort((a,b)=>{
    const order=rank(a)-rank(b);
    if(order)return order;
    const x=initialDraft(a),y=initialDraft(b);
    if(x&&y)return x.since.localeCompare(y.since);
    if(x||y)return x?1:-1;
    return compareStage(a,b);
  });
}
export function arrangeCard(projects,lane,id,before){
  const list=laneProjects(projects,lane);
  const p=list.find(item=>item.id===id);
  if(!p||id===before)return false;
  const others=list.filter(item=>item!==p);
  const at=before==null?others.length:others.findIndex(item=>item.id===before);
  if(at<0||at===list.indexOf(p))return false;
  others.splice(at,0,p);
  others.forEach((item,index)=>{item.scheduleRank={lane,index};});
  return true;
}
const validOwner=o=>typeof o?.name==='string'&&o.name.trim()&&o.name.length<=80;
export function validWorkLink(value){
  try{
    if(typeof value!=='string')return false;
    const url=new URL(value);
    return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password&&value.length<=2048;
  }catch{return false;}
}
const known=id=>Object.hasOwn(nextStages,id)||id==='scheduled'||custom(id);
function validateDraft(d,config){
  if(!d||!stageColumns(config).some(c=>c.id===d.id&&c.id!=='ended')||!isDeliveryDate(d.since))throw Error('暂存的归类阶段无效');
  for(const people of [d.owners,d.otherOwners]){
    if(people!==undefined&&(!Array.isArray(people)||people.length>8||!people.every(validOwner)))throw Error('请选择有效的阶段负责人');
  }
  if(['priority','note','reason','link','startDate'].some(k=>d[k]!==undefined&&typeof d[k]!=='string'))throw Error('暂存信息无效');
  if(d.startDate&&!isDeliveryDate(d.startDate))throw Error('开工日无效');
  if(d.priority&&!priorityOrder.has(d.priority))throw Error('请选择有效优先级');
}
export function placeDraft(p,fields,{config,date=todayDate()}={}){
  if(stagePhase(p)!=='inbox'||p.scheduleStage)throw Error('已确认的项目请按阶段流转');
  const from=boardLane(p),previous=p.scheduleDraft;
  if(fields.id==='inbox'){
    delete p.scheduleDraft;
  }else{
    const receiving=id=>['handoff','engineering'].includes(columnPhase(id,config));
    const draft={...previous,since:from===fields.id?previous.since:date};
    // Never carry a tentative research owner into the engineering receipt.
    if(receiving(from)!==receiving(fields.id)){
      if(previous?.owners)draft.otherOwners=previous.owners;
      else delete draft.otherOwners;
      if(previous?.otherOwners||receiving(fields.id))draft.owners=previous?.otherOwners||[];
      else delete draft.owners;
    }
    Object.assign(draft,fields);
    validateDraft(draft,config);
    p.scheduleDraft=draft;
  }
  if(from!==fields.id)delete p.scheduleRank;
}
export function validateStage(p,config){
  if(p.scheduleDraft!==undefined)validateDraft(p.scheduleDraft,config);
  if(p.scheduleRank!==undefined&&(!known(p.scheduleRank?.lane)||!Number.isSafeInteger(p.scheduleRank.index)||p.scheduleRank.index<0))throw Error('卡片顺序无效');
  const s=p.scheduleStage;
  if(p.scheduleOutcome!==undefined&&!Object.hasOwn(dispositions,p.scheduleOutcome))throw Error('结项去向无效');
  if(transferred(p)&&!['handoff','scheduled','engineering','ended'].includes(s?.id))throw Error('缺少工程接手记录');
  if(s!==undefined){
    if(!core(canonical(s?.id))||!isDeliveryDate(s.since))throw Error('项目阶段或日期无效');
    if(s.column!==undefined&&(!custom(s.column)||!config?.some(c=>c.id===s.column&&c.phase===canonical(s.id))))throw Error('项目引用的自定义阶段无效');
    // A later rule edit must not invalidate an earlier, valid confirmation.
    const optional=s.ownerOptional===true&&flexible(s.id);
    if(!Array.isArray(s.owners)||(!s.owners.length&&!optional)||s.owners.length>8||!s.owners.every(validOwner))throw Error('请选择阶段负责人');
    if(s.id==='ended'&&!['delivered','notPlanned'].includes(s.outcome))throw Error('请选择工程去向');
    if(s.id==='handoff'&&!validWorkLink(s.link))throw Error('请填写工程接手凭据链接');
    if(['scheduled','engineering'].includes(s.id)&&(!isDeliveryDate(s.startDate)||!validWorkLink(s.link)))throw Error('请填写开工日期和工程工作项链接');
  }
  if(p.scheduleHistory!==undefined&&(!Array.isArray(p.scheduleHistory)||p.scheduleHistory.some(e=>!e||!isDeliveryDate(e.date)||!known(e.from)||!known(e.to)||typeof e.note!=='string')))throw Error('阶段流转记录无效');
}
export function logStage(p,from,{date=todayDate(),actor='',note='',reason='',outcome='',config}={}){
  const to=stageKey(p),s=p.scheduleStage;
  if(from!==to)delete p.scheduleRank;
  const names=stageNames(config);
  (p.scheduleHistory||=[]).push({from,to,date,actor,note,reason,outcome,priority:p.priority||'',
    ...(custom(from)?{fromName:names[from]}:{}),...(custom(to)?{toName:names[to]}:{}),
    owners:stageOwners(p).map(o=>o.name).join('、'),startDate:s?.startDate||'',link:s?.link||''});
}
export function moveStage(projects,p,input,{date=todayDate(),actor='',config}={}){
  const from=stageKey(p),source=stagePhase(p),target=input.id,to=columnPhase(target,config);
  const resuming=transferred(p)&&source==='ended'&&target==='handoff';
  if(!resuming&&!stageChoices(p,config).includes(target))throw Error('不能直接进入该阶段，请按流转规则操作');
  const note=(input.note||'').trim(),reason=(input.reason||'').trim();
  const planning=to==='engineering',ending=to==='ended';
  const accepting=!transferred(p)&&(to==='handoff'||planning);
  const returning=source!=='inbox'&&(to==='research'&&source!=='research'||to==='delivery'&&source==='ready'||to==='handoff'&&(source==='engineering'||resuming));
  if((returning||from===target)&&!note)throw Error('请填写变更原因');
  const rule=stageRule(target,config);
  if(from!==target&&stageRule(from,config).exitNote&&!note)throw Error('请填写转出说明');
  if(rule.flexible&&rule.note&&!note)throw Error(to==='ready'?'请写明研发结论和交接材料':'请填写进入阶段的说明');
  if(accepting&&!input.owners?.length)throw Error('请选择工程接手人');
  if(accepting&&!note)throw Error('请填写研究结论和工程接手依据');
  if(planning&&priorityRank(p)>2)throw Error('请先在项目中设置 P0、P1 或 P2 优先级');
  if(planning&&source!=='engineering'&&queueAhead(projects,p).length&&!reason)throw Error('还有更高优先级的项目待排期，请说明本次优先安排的原因');
  const previous=p.scheduleStage;
  const next={id:to,since:from===target?previous.since:date,owners:accepting?input.owners:input.owners||previous?.owners,note};
  if(!rule.owner&&!next.owners?.length){
    next.owners=[];next.ownerOptional=true;
  }
  if(target!==to)next.column=target;
  if(to==='handoff'||planning)next.link=(input.link??previous?.link??'').trim();
  if(planning){
    next.startDate=input.startDate;
    if(!isDeliveryDate(next.startDate))throw Error('请填写开工日期');
    if(source==='engineering'&&next.startDate!==previous.startDate&&!note)throw Error('请填写改期原因');
  }
  if(ending){
    if(input.outcome!=='notPlanned'&&!(source==='engineering'&&input.outcome==='delivered'))throw Error('请确认工程去向，进入工程后才能记录交付');
    if(!note)throw Error('请填写工程决定或交付记录');
    next.outcome=input.outcome;
    next.link=previous.link;
  }
  validateStage({scheduleStage:next},config);
  if(accepting){
    if(!p.result?.trim()&&!p.richText?.result?.trim())p.result=note;
    setProjectLifecycle(p,'completed',{date});
    p.scheduleOutcome='handedOff';
  }
  delete p.scheduleDraft;
  p.scheduleStage=next;
  logStage(p,from,{date,actor,note,reason,config,outcome:accepting?'handedOff':next.outcome||''});
}
