// Read-through adapters only. A planned date is not a commitment until the
// owner confirms it. Importing a card or opening a form never writes anything.
import {deliveryState,isDeliveryDate,todayDate} from './delivery-model.js';
import {planPeople} from './plan-follow-up.js';
import {projectAssignees} from './project-assignee.js';
import {isSourcePlaceholder} from './presentation.js';
import {validWorkLink,initialDraft,columnPhase} from './schedule-stages.js';

export const meaningful=value=>{
  const s=typeof value==='string'?value.trim():'';
  return s.length>2000||/^(开始|待开始|处理中|进行中|已关闭|已完成|待定|未填写|暂无|未设置|待补充|无|-+)$/.test(s)?'':s;
};
export const activeNode=p=>p.flow?.nodes?.find(n=>n.id===p.flow.currentId&&!n.closesProject);
export const oneName=people=>{
  const name=people?.length===1?meaningful(people[0].name):'';
  return name.length<=80&&!/[、，,；;\n]/.test(name)&&!/^待定负责人|^待分配$|^未指定$/.test(name)?name:'';
};
const singleOwner=node=>node?oneName(planPeople(node)):'';
// Only the single, generated assignee follows the card. An explicitly staffed
// plan owns its own assignments, including any associated directory IDs.
export function syncCardLead(p,source,previousName){
  const m=p.pipeline;
  if(!m||!['work','plan'].includes(m.step)||m.ownerSource!=='plan')return;
  const linked=p.planNodes?.find(n=>n.id===m.planId);
  if(!linked)return;
  let name=singleOwner(linked);
  if(source==='project'){
    const replacement=oneName(projectAssignees(p));
    if(!replacement||!m.inheritProjectOwner||!m.createdPlan||name!==previousName||
      linked.followUps?.length||linked.assignmentReminder)return;
    linked.owner=name=replacement;
  }else if(source===m.planId){
    delete m.inheritProjectOwner;
  }else return;
  const stage=p.scheduleStage;
  if(m.step==='work'&&name&&stage?.id==='research'&&oneName(stage.owners)===previousName&&previousName!==name){
    stage.owners=[{name}];
  }
}
// Read explicit round numbers only. Multiple different rounds in a note
// describe history, not necessarily the planned iteration.
function explicitRound(...sources){
  const digit=s=>'零一二三四五六七八九'.indexOf(s);
  const rounds=new Set();
  for(const text of sources){
    for(const match of String(text||'').matchAll(/第\s*([1-9]\d{0,3}|[一二三四五六七八九两]?十[一二三四五六七八九]?|[一二三四五六七八九两])\s*轮/g)){
      const n=match[1].replace('两','二');
      if(/^\d+$/.test(n))rounds.add(n);
      else if(n.includes('十')){
        const [t,u]=n.split('十');
        rounds.add(String((t?digit(t):1)*10+(u?digit(u):0)));
      }else rounds.add(String(digit(n)));
    }
  }
  return rounds.size===1?[...rounds][0]:'';
}
export function currentPlans(p,today=todayDate()){
  const m=p.pipeline||{},rows=p.planNodes||[];
  const following=m.step==='next'||m.step==='retry';
  const linked=!following&&m.planId?rows.find(n=>n.id===m.planId):null;
  const broken=!!(!following&&m.planId&&!linked);
  const open=rows.filter(n=>n.id&&!(following&&n.id===m.planId)&&!isSourcePlaceholder(p,n)&&
    (n.focus||meaningful(n.title)||n.owner||n.estimatedDate||n.targetDate||n.note)&&
    deliveryState(p,n,{today}).kind!=='delivered');
  const focus=open.filter(n=>n.focus);
  const candidate=focus.length===1?focus[0]:open.length===1?open[0]:null;
  // A spare plan, even a sole focused one, is not evidence it is for this
  // retry. Let the operator explicitly reuse it or create a separate plan.
  const round=m.step==='next'&&m.round&&explicitRound(candidate?.title,candidate?.note);
  const requiresChoice=m.step==='retry'||(round&&+round!==+m.round+1);
  const chosen=linked||(!broken&&!requiresChoice&&candidate)||null;
  return {linked,broken,open,chosen,choose:!chosen&&open.length>0};
}

export function readCard(p,config,today=todayDate()){
  const m=p.pipeline||{},draft=initialDraft(p);
  const proposed=draft?columnPhase(draft.id,config):'';
  const rolesReversed=['engineering','handoff'].includes(proposed);
  const current=activeNode(p),projectPeople=projectAssignees(p);
  const plans=currentPlans(p,today),plan=plans.chosen;
  const stageName=oneName(p.scheduleStage?.owners);
  const flowName=oneName(current?.assignees),projectName=oneName(projectPeople);
  const draftName=oneName(rolesReversed?draft?.otherOwners:draft?.owners);
  const planName=singleOwner(plan);
  const fallback=draftName||stageName||flowName||projectName;
  // A separately assigned research lead never replaces the plan's follow-up team.
  const live=['plan','work'].includes(m.step);
  const lead=live&&m.ownerSource==='plan'&&plans.linked?
    (planName||(planPeople(plan).some(x=>x.name===stageName)?stageName:'')):
    m.owner||draftName||stageName||planName||flowName||projectName;
  const title=meaningful(plan?.title);
  const expect=live&&m.usePlanTitle?title:meaningful(m.expect)||title||meaningful(current?.title);
  const handover=p.scheduleHistory?.findLast?.(e=>e.initialDraft)?.initialDraft;
  const prior=draft||handover;
  const engineeringDraft=prior&&['engineering','handoff'].includes(columnPhase(prior.id,config));
  const contact=m.contact||oneName(engineeringDraft?prior?.owners:prior?.otherOwners);
  const algorithmOwner=m.algorithmOwner||(!rolesReversed&&proposed==='delivery'?draftName:'')||
    (rolesReversed?oneName(draft.otherOwners):'')||(!draft&&p.scheduleStage?.id==='delivery'&&m.track!=='foundation'?stageName:'');
  const previousWork=p.scheduleHistory?.findLast?.(e=>e.startDate&&validWorkLink(e.link));
  return {plans,plan,current,lead,fallback,role:draftName||stageName,expect,flowName,projectName,contact,algorithmOwner,planName,
    work:previousWork?.link||(engineeringDraft&&columnPhase(prior.id,config)==='engineering'&&validWorkLink(prior.link)?prior.link:''),
    startDate:engineeringDraft&&isDeliveryDate(prior.startDate)?prior.startDate:''};
}

// Resolve new-round defaults independently of the previous round's actual delivery.
export function planDefaults(r,action,plan=r.plan){
  const p=r.p,m=p.pipeline||{},info=r.info;
  const fresh=['next','retry'].includes(action);
  const linked=!!plan&&plan.id===m.planId;
  const goal=linked?info.expect:meaningful(plan?.title)||(!fresh?meaningful(info.current?.title):'');
  const plannedRound=explicitRound(plan?.title,plan?.note,
    !fresh&&(!plan||plan.title===info.current?.title)?info.current?.title:'',
    !fresh&&!plan?p.scheduleDraft?.note:'');
  let round=m.round||plannedRound;
  // A new P1 plan begins at round one. Never guess the round on imported work.
  if(!round&&!plan&&!p.planNodes?.length&&!p.researchCycle?.startDate&&!r.draft&&
    r.phase==='inbox'&&!m.step&&!p.scheduleStage&&!p.scheduleHistory?.length&&!r.info.current?.estimatedDate&&
    !meaningful(r.info.current?.title)&&['grade','plan'].includes(action))round='1';
  if(action==='next'&&m.round){
    round=plannedRound||String(+m.round+1);
    if(+round<=+m.round)round='';
  }
  const fromFlow=!fresh&&!plan&&!info.plans.broken&&isDeliveryDate(info.current?.estimatedDate);
  return {
    owner:linked||action==='retry'&&m.ownerSource==='role'?info.lead:
      (!fresh&&info.role)||singleOwner(plan)||info.fallback||m.owner||'',
    ddl:plan?.estimatedDate||(fromFlow?info.current.estimatedDate:''),
    expect:action==='retry'&&info.expect?info.expect:goal,
    round,fromFlow
  };
}

// One editable start day by default. An existing research date is only a
// suggestion for the first algorithm leg, never evidence it has started.
export function planDates(r,action,today){
  const research=r.p.researchCycle?.startDate;
  const existing=isDeliveryDate(research)?research:'';
  const fresh=action==='next'||action==='retry';
  const start=existing||(!r.draft&&r.phase==='inbox'?today:'');
  const askAlgorithm=!fresh&&!r.algorithmStart;
  return {existing,start,askAlgorithm};
}

export function savedStandard(m,action){
  return action==='next'&&m.standard===m.expect?'':meaningful(m.standard);
}

// Suggestions require an explicit choice. A document has no authority to sign
// for engineering or to establish that a research result exists.
export function references(p,key){
  const m=p.pipeline||{},links=new Map();
  const add=(url,title)=>{if(validWorkLink(url)&&!links.has(url))links.set(url,title||new URL(url).hostname)};
  if(key==='work')add(m.receipt||p.scheduleStage?.link,'沿用接手凭据');
  if(key==='kit')add(m.evidence,'沿用评测报告');
  if(key==='receipt')add(m.receipt,'原接手记录');
  if(!['work','receipt'].includes(key)&&!['engineering','handoff','scheduled'].includes(p.scheduleDraft?.id))add(p.scheduleDraft?.link,'原卡暂存链接');
  for(const item of p.materials||[])add(item.url,item.title);
  return [...links].map(([url,title])=>({url,title}));
}
