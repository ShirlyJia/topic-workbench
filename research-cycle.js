import {isDeliveryDate,todayDate} from './delivery-model.js';
import {projectLifecycle} from './project-lifecycle.js';

export const reviewLabels = Object.freeze({pending:'待 Review',foundation:'建议推基模',hold:'暂不推'});

const validDecision=value=>typeof value==='string'&&Object.hasOwn(reviewLabels,value);

export function validateResearchCycle(cycle,path='项目') {
  if(cycle===undefined)return;
  if(!isDeliveryDate(cycle?.startDate))throw Error(path+' 的研发开始日无效');
  if(cycle.decision!==undefined && !validDecision(cycle.decision))throw Error(path+' 的评估结论无效');
}

// A month after Jan 31 ends on Feb 28 (or 29). Review starts the following day.
export function researchTiming(startDate,today=todayDate()) {
  if(!isDeliveryDate(startDate)||startDate>today)return null;
  const start=new Date(startDate+'T00:00:00Z'),next=new Date(start);
  next.setUTCMonth(start.getUTCMonth()+2,0);
  next.setUTCDate(Math.min(start.getUTCDate(),next.getUTCDate())+1);
  const now=Date.parse(today+'T00:00:00Z');
  return {startDate,days:(now-start.getTime())/86400000,reviewOn:next.toISOString().slice(0,10),due:now>=next.getTime()};
}

// Derive a single entry per project, independent of its placements, plans and creation date.
export function researchIndex(projects,today=todayDate()) {
  const byId=new Map(),groups={pending:[],foundation:[],hold:[]};
  for(const project of projects){
    if(!project.researchCycle||projectLifecycle(project)!=='active')continue;
    const timing=researchTiming(project.researchCycle.startDate,today);
    if(!timing)continue;
    const status=timing.due?(project.researchCycle.decision||'pending'):'';
    const entry={...timing,status,project};
    byId.set(project.id,entry);
    if(status)groups[status].push(entry);
  }
  for(const rows of Object.values(groups))rows.sort((a,b)=>b.days-a.days);
  return {byId,groups};
}

export function setResearchCycle(project,startDate,decision='pending',today=todayDate()) {
  if(!project||projectLifecycle(project)!=='active')throw Error('仅推进中的项目可设置研发周期。');
  if(startDate===''){delete project.researchCycle;return;}
  const timing=researchTiming(startDate,today);
  if(!timing)throw Error('请填写有效的研发开始日，不能晚于今天。');
  if(!validDecision(decision)||(!timing.due&&decision!=='pending'))throw Error('研发超过一个月后才能记录评估结论。');
  project.researchCycle=decision==='pending'?{startDate}:{startDate,decision};
}
