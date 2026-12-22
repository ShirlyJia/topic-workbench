import {setProjectLifecycle} from './project-flow.js';
import {projectLifecycle} from './project-lifecycle.js';
import {projectAssignees} from './project-assignee.js';
import {isDeliveryDate,todayDate} from './delivery-model.js';

// Column order is presentation only. Saved projects, edges and decisions use stable keys.
export const stages=[
  {id:'research',name:'算法研发'}, {id:'ready',name:'待工程接手'}, {id:'handoff',name:'待排期'},
  {id:'scheduled',name:'已排期'}, {id:'engineering',name:'工程中'}, {id:'ended',name:'已结束'}
];
export const stageNames=config=>Object.fromEntries([
  ['inbox','待归类'],['frozen','已冻结'],...(config||stages).map(s=>[s.id,s.name])
]);
export const dispositions={
  handedOff:'落地完成',delivered:'工程已交付',notPlanned:'工程不开发',research:'研究结论',foundation:'转交基模',paper:'论文沉淀',product:'产品探索',terminated:'终止'
};
// Engineering follows a completed research result. Its own progress cannot
// close the research a second time, change the completion day, or reopen it.
export const transferred=p=>projectLifecycle(p)==='completed'&&p.scheduleOutcome==='handedOff';
export function stageKey(p){
  const kind=projectLifecycle(p);
  if(kind==='frozen')return 'frozen';
  if(kind==='terminated')return 'ended';
  if(kind==='completed')return transferred(p)?p.scheduleStage?.id||'ended':'ended';
  const id=p.scheduleStage?.id;
  return ['research','ready'].includes(id)?id:'inbox';
}
export function stageOwners(p){
  const current=p.flow?.nodes?.find(n=>n.id===p.flow.currentId);
  return p.scheduleStage?.owners?.length?p.scheduleStage.owners:current?.assignees?.length?current.assignees:projectAssignees(p);
}
const priorityOrder=new Map([['P0',0],['P1',1],['P2',2]]);
export const priorityRank=p=>priorityOrder.get(typeof p.priority==='string'?p.priority.trim():'')??3;
export function queueAhead(projects,p){
  return projects.filter(other=>other.id!==p.id&&stageKey(other)==='handoff'&&priorityRank(other)<priorityRank(p));
}
export const stageSince=p=>({frozen:p.frozenAt,ended:transferred(p)?p.scheduleStage?.since:p.closedAt})[stageKey(p)]||p.scheduleStage?.since||'';
export function compareStage(a,b){
  const key=stageKey(a);
  if(key==='ended'||key==='frozen')return stageSince(b).localeCompare(stageSince(a));
  if(key==='scheduled')return a.scheduleStage.startDate.localeCompare(b.scheduleStage.startDate)||priorityRank(a)-priorityRank(b);
  return priorityRank(a)-priorityRank(b)||stageSince(a).localeCompare(stageSince(b));
}
export const nextStages={
  inbox:['research','ready','handoff','scheduled','engineering'],
  research:['ready'], ready:['handoff','research'],
  handoff:['scheduled','ended'], scheduled:['engineering','scheduled','handoff','ended'],
  engineering:['ended','handoff'], frozen:[],ended:[]
};
export function finishOptions(p){
  // Only research with no engineering deliverable can use direct completion.
  return ['research','inbox'].includes(stageKey(p))?['research','foundation','paper','product']:[];
}
export function validateColumns(config){
  if(config===undefined)return;
  if(!Array.isArray(config)||config.length!==stages.length||!stages.every(s=>config.some(c=>s.id===c?.id)))throw Error('请保留完整的阶段列表');
  const names=new Set(['待归类','已冻结']);
  for(const {name} of config){
    if(typeof name!=='string'||!name.trim()||name.length>16)throw Error('阶段名称需填写 1 到 16 个字');
    if(names.has(name.trim()))throw Error('阶段名称不能重复');
    names.add(name.trim());
  }
}
const validOwner=o=>typeof o?.name==='string'&&o.name.trim()&&o.name.length<=80;
export function validWorkLink(value){
  try{
    if(typeof value!=='string')return false;
    const url=new URL(value);
    return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password&&value.length<=2048;
  }catch{return false;}
}
export function validateStage(p){
  const s=p.scheduleStage;
  if(p.scheduleOutcome!==undefined&&!Object.hasOwn(dispositions,p.scheduleOutcome))throw Error('结项去向无效');
  if(transferred(p)&&!['handoff','scheduled','engineering','ended'].includes(s?.id))throw Error('缺少工程接手记录');
  if(s!==undefined){
    if(!stages.some(c=>c.id===s?.id)||!isDeliveryDate(s.since))throw Error('项目阶段或日期无效');
    if(!Array.isArray(s.owners)||!s.owners.length||s.owners.length>8||!s.owners.every(validOwner))throw Error('请选择阶段负责人');
    if(s.id==='ended'&&!['delivered','notPlanned'].includes(s.outcome))throw Error('请选择工程去向');
    if(s.id==='handoff'&&!validWorkLink(s.link))throw Error('请填写工程接手凭据链接');
    if(['scheduled','engineering'].includes(s.id)&&(!isDeliveryDate(s.startDate)||!validWorkLink(s.link)))throw Error('请填写开工日期和工程工作项链接');
  }
  if(p.scheduleHistory!==undefined&&(!Array.isArray(p.scheduleHistory)||p.scheduleHistory.some(e=>!e||!isDeliveryDate(e.date)||!Object.hasOwn(nextStages,e.from)||!Object.hasOwn(nextStages,e.to)||typeof e.note!=='string')))throw Error('阶段流转记录无效');
}
export function logStage(p,from,{date=todayDate(),actor='',note='',reason='',outcome=''}={}){
  const to=stageKey(p),s=p.scheduleStage;
  (p.scheduleHistory||=[]).push({from,to,date,actor,note,reason,outcome,priority:p.priority||'',
    owners:stageOwners(p).map(o=>o.name).join('、'),startDate:s?.startDate||'',link:s?.link||''});
}
export function moveStage(projects,p,input,{date=todayDate(),actor=''}={}){
  const from=stageKey(p),to=input.id;
  const resuming=transferred(p)&&from==='ended'&&to==='handoff';
  if(!resuming&&!nextStages[from]?.includes(to))throw Error('不能直接进入该阶段，请按流转规则操作');
  const note=(input.note||'').trim(),reason=(input.reason||'').trim();
  const planning=to==='scheduled',starting=to==='engineering',ending=to==='ended';
  const accepting=!transferred(p)&&['handoff','scheduled','engineering'].includes(to);
  const returning=(from==='ready'&&to==='research')||(!accepting&&to==='handoff');
  if((returning||from===to)&&!note)throw Error('请填写变更原因');
  if(to==='ready'&&!note)throw Error('请写明研发结论和交接材料');
  if(accepting&&!input.owners?.length)throw Error('请选择工程接手人');
  if(accepting&&!note)throw Error('请填写研究结论和工程接手依据');
  if((planning||starting)&&priorityRank(p)>2)throw Error('请先在项目中设置 P0、P1 或 P2 优先级');
  if(planning&&from==='handoff'&&queueAhead(projects,p).length&&!reason)throw Error('还有更高优先级的项目待排期，请说明本次优先安排的原因');
  const previous=p.scheduleStage;
  const next={id:to,since:from===to?previous.since:date,owners:accepting?input.owners:input.owners||previous?.owners,note};
  if(accepting||planning||starting||to==='handoff')next.link=(input.link??previous?.link??'').trim();
  if(planning||starting){
    next.startDate=input.startDate;
    if(!isDeliveryDate(next.startDate))throw Error('请填写开工日期');
    if(starting&&next.startDate>date)throw Error('实际开工日期不能晚于今天');
    if(planning&&from!=='inbox'&&next.startDate<date)throw Error('计划开工日期不能早于今天');
  }
  if(ending){
    if(input.outcome!=='notPlanned'&&!(from==='engineering'&&input.outcome==='delivered'))throw Error('请确认工程去向，实际开工后才能记录交付');
    if(!note)throw Error('请填写工程决定或交付记录');
    next.outcome=input.outcome;
    next.link=previous.link;
  }
  validateStage({scheduleStage:next});
  if(accepting){
    // Preserve existing rich research notes, including attachments and previous conclusions.
    if(!p.result?.trim()&&!p.richText?.result?.trim())p.result=note;
    setProjectLifecycle(p,'completed',{date});
    p.scheduleOutcome='handedOff';
  }
  p.scheduleStage=next;
  logStage(p,from,{date,actor,note,reason,outcome:accepting?'handedOff':next.outcome||''});
}
