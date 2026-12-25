// One project is represented once. The pipeline is a projection of the existing
// schedule, lifecycle and confirmed delivery records, never of canvas placements.
import {boardOwners, columnPhase, stagePhase, stageNames, stageKey, stageSince, stageColumns,
  transferred, initialDraft, moveStage, logStage, validWorkLink, priorityRank} from './schedule-stages.js';
import {todayDate, isDeliveryDate, deliveryState, updateDelivery} from './delivery-model.js';
import {projectLifecycle} from './project-lifecycle.js';
import {setProjectLifecycle} from './project-flow.js';
import {setResearchStart} from './research-cycle.js';
import {projectAssignees} from './project-assignee.js';
import {assignPlanPeople,planPeople} from './plan-follow-up.js';
import {readCard,meaningful,oneName} from './pipeline-reuse.js';
import {displayPriority} from './presentation.js';

export const lanes=[
 ['inbox','立项定级','定人、定级、约定验收','entry'],
 ['research','研发中','基模研发 ⇄ 算法研发','base'],
 ['verify','验收分流','按约核验，决定去向','choose'],
 ['package','算法交付','算法、工程双方备齐材料','package'],
 ['accept','待工程接手','核对版本和交接凭据','accept'],
 ['engineering','工程跟踪','待排期 → 工程中 → 已结束','engineering']
];
export const laneNames=Object.fromEntries([...lanes,['long','长期跟踪'],['frozen','已冻结'],['ended','已结束']]);
// A column groups adjacent nodes. Priority, supervision and signed receipts are
// independent lenses. None of them creates a second project or moves a card.
export const groupOf=r=>r.lane==='transfer'?r.node:
  r.lane==='handoff'?'engineering':r.node==='explore'?'verify':r.lane;
export function researchBranch(r){
  if(r.node==='base'||r.node==='algo')return r.node;
  if(r.node==='continue'&&r.confirmedTrack)return r.confirmedTrack==='foundation'?'base':'algo';
  return 'research';
}
export const inNode=(r,node)=>{
  if(!node)return true;
  if(node.startsWith('group-'))return groupOf(r)===node.slice(6);
  if(['p0','p1','p2'].includes(node))return pipelinePriority(r).toLowerCase()===node;
  if(node==='watch')return r.review||r.late||r.forced||r.warning==='待追问';
  if(node==='handoff')return transferred(r.p);
  if(node==='engineering')return transferred(r.p)||r.node==='engineering';
  if(node==='plan-rd')return r.node===node||r.main==='plan'||['retry','next'].includes(r.main);
  if(node==='entry')return groupOf(r)==='inbox';
  if(node==='base'||node==='algo')return researchBranch(r)===node;
  return r.node===node;
};
export const launchLabel='立项并开研';
export const targets={transfer:'算法交付',finish:'研究结项',next:'进入下一轮',paper:'撰写论文',product:'产品验证'};
export const tracks={foundation:'基模研发',algorithm:'算法研发'};
export const actionNames={
  register:'登记问题',grade:'立项定级',plan:'约定验收并开研',pending:'暂列待定',long:'转长期跟踪',updateLong:'记录进展',split:'拆分课题',
  submit:'提交验收',verify:'核对结果',resolve:'记录裁决',back:'转回基模',scene:'转算法验证',amend:'调整计划',
  review:'记录复审',freeze:'冻结项目',resume:'恢复跟进',retry:'安排补验',next:'安排下一轮',
  prepare:'提交交接',receive:'确认接手',missing:'退回补件',retest:'退回补验',schedule:'确认排期',
  cancel:'撤销排期',reschedule:'调整排期',ship:'确认交付',stop:'停止投入',requeue:'恢复排期',
  logTest:'记录复验',publish:'提交成果',archive:'查看记录',record:'核实原结论',withdraw:'撤回暂存',extend:'登记新问题'
};
export const priorities=['P0','P1','P2'];
// The card picker includes 长期. Formal research and engineering still use P0–P2.
// Keep its key distinct from the "long" column, which only changes placement.
export const cardPriorities=[...priorities,'长期'];
export const priorityKey=value=>value==='长期'?'long-term':value.toLowerCase();
export const priorityForZone=zone=>cardPriorities.find(value=>priorityKey(value)===zone);
// A missing limit means the project has no cap. Zero is an explicit no-retry agreement.
export const hasRetryLimit=m=>String(m.limit??'').trim()!=='';
export const canRetry=m=>!hasRetryLimit(m)||(m.used||0)<Number(m.limit);
// Only an explicitly named reviewer can be carried into acceptance.
export const reviewerOf=m=>oneName([{name:m.reviewer}]).replace(/^—+$/,'');
const people=xs=>xs.map(o=>o.name).filter(Boolean);
const lifecycleName=p=>projectLifecycle(p)==='terminated'?'研究终止':!transferred(p)?'研究完成':
  p.scheduleStage?.outcome==='delivered'?'工程已交付':'工程未开发';
export function nextMonth(day) {
  if(!isDeliveryDate(day))return '';
  const [y,m,d]=day.split('-').map(Number);
  return new Date(Date.UTC(y,m,Math.min(d,new Date(Date.UTC(y,m+1,0)).getUTCDate()))).toISOString().slice(0,10);
}
function sameWeek(a,b){
  if(!isDeliveryDate(a))return false;
  const monday=d=>Date.parse(d)-((new Date(d).getUTCDay()+6)%7)*86400000;
  return monday(a)===monday(b);
}
function legacyTrack(p,config){
  const id=initialDraft(p)?.id||stageKey(p);
  return /基模|基础模型/.test(stageNames(config)[id]||'')?'foundation':'algorithm';
}
// Only a confirmed, identifiable research lane can supply an earlier start.
// Draft placement dates, project creation and total research time do not.
function researchTrack(p,config){
  if(stagePhase(p)!=='research')return '';
  if(Object.hasOwn(tracks,p.pipeline?.track))return p.pipeline.track;
  const id=stageKey(p),name=stageNames(config)[id]||'';
  if(/基模|基础模型/.test(name))return 'foundation';
  return id==='research'||/算法/.test(name)?'algorithm':'';
}
const hasConclusion=value=>!!meaningful(value)&&!/^(?:暂无|尚无|还没有|没有|无|未出|未有)(?:任何|可复核的?)?(?:结果|结论|成果)[。！!\s]*$/.test(value.trim());
function originalFinding(p,start,today){
  if(hasConclusion(p.result))return true;
  if(!start)return false;
  return (p.planNodes||[]).some(node=>{
    const result=deliveryState(p,node,{today});
    return result.kind==='delivered'&&result.completedAt>=start&&result.completedAt<=today;
  });
}
export function inspect(p,config,today=todayDate()){
  const m=p.pipeline||{},s=p.scheduleStage||{},draft=initialDraft(p);
  const phase=stagePhase(p),proposed=draft?columnPhase(draft.id,config):'';
  const priority=displayPriority(p)||draft?.priority||m.proposed||'';
  const longPriority=priority==='长期'&&!p.scheduleHistory?.at(-1)?.placement?.rankOnly;
  const confirmedTrack=researchTrack(p,config);
  const track=confirmedTrack||m.track||legacyTrack(p,config);
  const algorithmStart=confirmedTrack==='algorithm'?
    (isDeliveryDate(m.algorithmStart)?m.algorithmStart:isDeliveryDate(s.since)?s.since:''):'';
  const stageOwners=people(boardOwners(p));
  const info=readCard(p,config,today),plan=info.plan;
  const owner=phase==='research'||phase==='inbox'?info.lead:stageOwners[0]||'';
  const start=p.researchCycle?.startDate||'';
  const delivery=plan?deliveryState(p,plan,{today}):null;
  let lane=phase;
  if(['delivery','ready'].includes(phase))lane='transfer';
  if(phase==='research'&&m.step==='verify')lane='verify';
  if(phase==='inbox'){
    if(proposed==='research')lane='research';
    else if(proposed)lane='transfer';
    else if(p.kind==='direction'||longPriority)lane='long';
  }
  if(longPriority&&phase==='research'&&!m.step)lane='long';
  const active=phase==='research'&&!draft;
  const forced=active&&!!algorithmStart&&nextMonth(algorithmStart)<today&&
    !m.hasFinding&&!hasConclusion(m.finding)&&!(!m.step&&originalFinding(p,algorithmStart,today));
  if(forced)lane='research';
  // Older cards may only have a research cycle or a confirmed stage.
  // A total start enables review, never the algorithm-specific return clock.
  const legacyCycle=lane==='inbox'&&!draft&&!m.step&&!m.pending&&!m.trackOwner&&isDeliveryDate(start);
  const research=legacyCycle||active&&['research','verify'].includes(lane);
  const reviewStart=isDeliveryDate(start)?start:!m.step&&isDeliveryDate(s.since)?s.since:'';
  const review=research&&!!reviewStart&&nextMonth(reviewStart)<today&&(!!m.reviewPending||!sameWeek(m.reviewedOn,today));
  let late=!!delivery?.calendarComplete&&delivery.kind==='overdue';
  let date=delivery?.date||'',when='交付',lead=owner,label='',main='',description='',missing=[],more=[];
  if(plan&&!plan.dateConfirmed)when='预计';
  if(delivery?.kind==='delivered'&&delivery.completedAt&&m.step==='work'){date=delivery.completedAt;when='已交'}
  if(!plan&&!info.plans.broken&&!info.plans.choose&&isDeliveryDate(info.current?.estimatedDate)){
    date=info.current.estimatedDate;when='节点';
  }
  const needed=(v,t)=>{if(!v)missing.push(t)};
  const planMissing=()=>{
    needed(owner,'负责人');needed(priorities.includes(priority),'优先级');
    if(priority==='P0')needed(info.expect,'预期结果');
    if(priority==='P1')needed(m.round,'轮次');
    needed(date&&plan?.dateConfirmed,info.plans.broken?'关联计划':priority==='P2'?'阶段日期':'DDL');
    needed(m.standard&&m.dest,'验收约定');
    needed(start,'研发开始日');
    if(track==='algorithm')needed(algorithmStart,'算法开始日');
  };
  if(lane==='inbox'){
    label=m.pending?'待定':m.step==='plan'?'确认研发计划':owner?'待定级':'科学问题';
    main=m.step==='plan'?'plan':'grade';more=['plan','pending','long','freeze'];
    if(m.step==='plan'){lead=info.lead;description=info.expect;more=['grade','freeze'];if(!plan?.dateConfirmed)needed(false,'确认日期')}
    if(m.pending){description=m.pending;date=m.supplyDate;lead=m.supplier;when='补齐';needed(false,'立项信息')}
    else{needed(lead,'负责人');needed(priority,'优先级');description=info.expect||''}
  }else if(lane==='long'){
    lead=m.trackOwner||owner;label='方向跟踪';main='updateLong';more=['split','freeze'];date='';description=m.progress||'按进展更新，无固定交期';needed(lead,'负责人');
  }else if(lane==='research'){
    label=tracks[track];more=['freeze'];
    if(forced){main='back';label='算法研发';description='超过一个月无可复核结果';more=[]}
    else if(m.step==='conversion'&&!draft){
      main='publish';label=targets[m.conversion];lead=info.planName||m.writer;date=delivery?.date||'';description=label;
    }else if(m.step==='next'||m.step==='retry'){
      main=m.step;label=actionNames[main];description=m.verdict;date=delivery?.date||'';
    }else{
      planMissing();main=draft||missing.length?'plan':'submit';
      if(draft){label='拟'+label;description=label+'，未确认'}
      else description=info.expect||m.standard||'';
      if(active&&m.step==='work')more.unshift('amend');
      if(active)more.unshift(track==='algorithm'?'back':'scene');
    }
  }else if(lane==='verify'){
    label=m.dispute?'争议裁决会':'待核验';lead=m.reviewer;main=m.dispute?'resolve':'verify';
    date=m.submitted;when='提交';description=m.finding;more=['freeze'];
  }else if(lane==='transfer'){
    const ready=phase==='ready'&&!draft;
    label=ready?'待签收':'准备材料';lead=ready?m.contact||owner:m.algorithmOwner||owner;
    date=ready?m.replyBy||'':'';when='答复';late=false;
    needed(ready?m.algorithmOwner:info.algorithmOwner,'算法交付人');needed(ready?m.contact:info.contact,'工程对接人');needed(m.kit,'交接材料');
    if(draft){label='拟'+(stageNames(config)[draft.id]||'交接');main='record';description='先核实原研发结论';more=['plan','freeze']}
    else if(ready&&missing.length){main='prepare';more=['missing','retest','freeze']}
    else if(ready){main='receive';more=['missing','retest','freeze'];description='由 '+m.contact+' 核对材料'}
    else{main='prepare';description=m.feedback||s.note;more=['retest','freeze']}
  }else if(lane==='handoff'){
    label='待排期';date=s.since;when='入队';main='schedule';more=['stop'];description='已计落地，等待工程排期';
    needed(priorities.includes(priority),'优先级');
  }else if(lane==='engineering'){
    date=s.startDate;when='开工';label=date>today?'已排期':'工程中';main=date>today?'reschedule':'ship';more=['logTest',...(date>today?[]:['reschedule']),'cancel','stop'];description=m.test||'按工程工作项推进';
  }else if(lane==='ended'){
    date=stageSince(p);when='结束';label=lifecycleName(p);main='archive';description=s.outcome?s.note:p.terminationReason||p.result;
    more=transferred(p)?['requeue','extend']:['resume','extend'];
  }else if(lane==='frozen'){
    date=stageSince(p);when='冻结';label='已冻结';main='resume';description=p.stageRestart||p.freezeReason;
  }
  if(draft){
    // Tentative placement stays visible close to its original work, but cannot
    // establish an engineering receipt, start, deadline or achievement.
    more.push('withdraw');
    const current=p.flow?.nodes?.find(n=>n.id===p.flow.currentId);
    if(!date&&isDeliveryDate(current?.estimatedDate)){date=current.estimatedDate;when='节点'}
    if(!date&&isDeliveryDate(draft.startDate)){date=draft.startDate;when='拟开工'}
  }
  if(review&&!forced)more.push('review');
  if(['frozen','ended','long','transfer','handoff','engineering'].includes(lane))late=false;
  const warning=forced?'超 1 个月无结果':m.dispute&&lane==='verify'?'需裁决':late?'交付延期':
    m.reviewPending&&review?'复审未决':m.pending&&lane==='inbox'?(date<today?'待追问':m.pending):missing.length?'缺'+missing[0]+(missing.length>1?'等 '+missing.length+' 项':''):review?'本周复审':
    date&&date<today&&['答复','补齐'].includes(when)?'待追问':'';
  const node=forced?'algo':draft?(proposed==='research'?track==='foundation'?'base':'algo':
    proposed==='delivery'?'package':proposed==='ready'?'accept':'engineering'):
    lane==='inbox'?m.pending?'pending':m.step==='plan'?'plan-rd':owner?'entry':'source':
    lane==='research'?m.step==='conversion'?'explore':['next','retry'].includes(m.step)?'continue':track==='foundation'?'base':'algo':
    lane==='verify'?m.dispute?'exception':'choose':lane==='transfer'?phase==='ready'?'accept':'package':
    lane==='long'?'long':lane==='frozen'?'pause':lane==='ended'?'done':lane==='handoff'?'handoff':'engineering';
  const action=(main==='plan'&&draft?'补齐开研':main==='plan'&&active?'补计划':main==='prepare'&&missing.length?'补交接信息':actionNames[main]);
  return {p,lane,node,phase,priority,track,confirmedTrack,algorithmStart,label,main,more,action,lead,date,when,info,delivery,description:description||'',late,review,missing,forced,warning,
    draft:!!draft,plan,people:[...new Set([lead,...stageOwners,...(plan?people(planPeople(plan)):[]),...(info.current?.assignees||[]).map(o=>o.name),m.reviewOwner,m.reviewer,m.contact,m.algorithmOwner,...people(projectAssignees(p))].filter(Boolean))]};
}

// The displayed priority can come from an existing draft or proposal.
export function pipelinePriority(row){
  const value=(displayPriority(row)||displayPriority(row.p??{})).toUpperCase();
  return cardPriorities.includes(value)?value:'';
}
const priorityOrder=[...cardPriorities,''];
const archived=row=>row.lane==='ended'||row.lane==='frozen';
export function pipelineSort(a,b){
  const rank=priorityOrder.indexOf(pipelinePriority(a))-priorityOrder.indexOf(pipelinePriority(b));
  if(rank)return rank;
  if(!a.date||!b.date)return Number(!!b.date)-Number(!!a.date);
  // The diagram mixes upcoming deadlines with historical dates.
  if(archived(a)!==archived(b))return archived(a)?1:-1;
  return archived(a)?b.date.localeCompare(a.date):a.date.localeCompare(b.date);
}
export function waitingBefore(projects,p){
  return projects.filter(x=>x.id!==p.id&&stagePhase(x)==='handoff'&&
    (priorityRank(x)<priorityRank(p)||priorityRank(x)===priorityRank(p)&&x.scheduleStage.since<p.scheduleStage.since));
}

export const stageFields={
  owner:'研发负责人',priority:'优先级',track:'研发路径',start:'实际研发开始日',algorithmStart:'算法研发开始日',expect:'预期结果',
  ddl:'交付日期',round:'轮次',standard:'验收标准',reviewer:'验收人',dest:'达标去向',stopRule:'停止条件',limit:'最多补验次数',
  note:'说明',reason:'变更原因',evidence:'证据或报告',finding:'研究结论',verdict:'验收依据',restart:'重启条件',
  algorithmOwner:'算法交付人',contact:'工程对接人',kit:'交接材料链接',replyBy:'答复日',receipt:'交接凭据链接',
  work:'工程工作项链接',startDate:'开工日',newOwner:'接手人',lead:'管理者',writer:'主笔或产品负责人',writerDate:'提交日',
  supplyDate:'补齐日',supplier:'补充人',pending:'缺项',when:'下次复审日',response:'复审安排',trackOwner:'方向负责人'
};
const ownerList=(p,name)=>[boardOwners(p).find(o=>o.name===name)||{name}];
function openResearch(p,track,owner,date,config,previousTrack){
  const baseColumn=stageColumns(config).find(c=>c.phase==='research'&&/基模|基础模型/.test(c.name))?.id;
  const same=previousTrack===track;
  const column=track==='foundation'?baseColumn:same?p.scheduleStage?.column:undefined;
  p.scheduleStage={id:'research',...(column?{column}:{}),since:same?p.scheduleStage.since:date,owners:ownerList(p,owner),note:p.pipeline.standard||''};
  delete p.scheduleDraft;
}
function done(p,m,termination,note,date){
  const field=termination?'terminationReason':'result';
  if(termination||(!p.result?.trim()&&!p.richText?.result?.trim())){
    p[field]=note;if(p.richText)delete p.richText[field];
  }
  p.scheduleOutcome=termination?'terminated':m.conversion||'research';
  setProjectLifecycle(p,termination?'terminated':'completed',{date});
  delete p.scheduleDraft;
}
const required=(v,key,label=stageFields[key])=>{
  const value=String(v[key]??'').trim();
  if(!value)throw Error('请填写'+label);
  if(value.length>2000)throw Error(label+'请控制在 2000 字内');
  return value;
};
const oneOf=(value,options,label)=>{
  if(!options.includes(value))throw Error('请选择'+label);
  return value;
};
// Work on an isolated copy. A failed prerequisite cannot leave half a transfer behind.
export function transition(state,project,action,values={},actor='',now=new Date().toISOString()){
  const date=todayDate(now),config=state.scheduleStages;
  const before=inspect(project,config,date);
  const {lane,phase,main,more}=before;
  if(![main,...more].includes(action)||['archive','split','extend'].includes(action))throw Error(before.forced?'算法超过一个月无结果，必须转回基模':'当前阶段不能这样流转，请重新打开卡片');
  const p=structuredClone(project),m=p.pipeline||={};
  const data={projects:[p],deliveryEvents:[...(state.deliveryEvents||[])]};
  const from=stageKey(project);
  const read=(key,label)=>required(values,key,label);
  const person=(key,label,source=values)=>{
    const name=required(source,key,label);
    if(name.length>80||/^(待定|暂无|待补充|未指定|待分配|无|[-—]+)$/.test(name))throw Error('请指定实际人员');
    return name;
  };
  function assignReviewer(){
    const name=person('reviewer');
    if(!reviewerOf(values))throw Error('请指定一位验收人');
    m.reviewer=name;
  }
  function handoffPeople(reuse=false){
    // Only reuse roles explicitly confirmed in an earlier handover step.
    // Suggestions from source cards remain unconfirmed until the form is sent.
    const source=reuse?{algorithmOwner:m.algorithmOwner,contact:m.contact,...values}:values;
    const algorithmOwner=person('algorithmOwner',undefined,source),contact=person('contact',undefined,source);
    const key=name=>name.normalize('NFKC').replace(/\s/g,'').toLowerCase();
    if(key(algorithmOwner)===key(contact)||[algorithmOwner,contact].some(name=>/[、，,；;\n]/.test(name)))
      throw Error('算法、工程须分别指定一位对接人');
    return {algorithmOwner,contact};
  }
  function enterDelivery(note){
    // A resolved reproduction question is history, not a missing kit item.
    delete m.feedback;
    Object.assign(m,handoffPeople(),{step:'delivery'});
    move('delivery',{owners:handoffOwners(),note});
  }
  function handoffOwners(){
    return [m.algorithmOwner,m.contact].flatMap(name=>ownerList(p,name));
  }
  const day=(k,label)=>{const v=read(k,label);if(!isDeliveryDate(v))throw Error('请填写有效日期');return v};
  const url=k=>{const v=read(k);if(!validWorkLink(v))throw Error('请填写有效的 '+stageFields[k]);return v};
  let log='',moved=false;
  function move(id,input){
    moveStage(state.projects,p,{id,...input},{date,actor,config});moved=true;
  }
  function selectedPlan(){
    const available=before.info.plans;
    if(available.linked&&['grade','plan','amend'].includes(action))return available.linked.id;
    if(values.planId==='@choose'||(available.choose&&values.planId==null))throw Error('请选择本轮交付计划或明确另建');
    return values.planId??available.chosen?.id;
  }
  function linkPlan(id,when,name,title,reason=''){
    p.planNodes||=[];
    let node=id?p.planNodes.find(n=>n.id===id):null;
    if(id&&!node)throw Error('关联计划已移除，请重新选择');
    if(node&&deliveryState(p,node,{today:date}).kind==='delivered'){
      // A card can be marked delivered before its research details are recorded.
      if(id!==project.pipeline?.planId||action!=='plan'||when!==node.estimatedDate)
        throw Error('已交付计划不可改期或重复使用');
      if(before.info.lead!==name){m.ownerSource='role';m.owner=name}
      if(before.info.expect!==title){delete m.usePlanTitle;m.expect=title}
      return;
    }
    const auto=!node||!!(id===project.pipeline?.planId&&project.pipeline?.createdPlan);
    if(!node){
      node={id:'plan-'+crypto.randomUUID(),owner:name,title};
      p.planNodes.push(node);
    }else{
      // Explicit members, reminders and collaborator lists belong to the plan.
      // Only a name we wrote into an otherwise empty plan may follow a transfer.
      if(!node.owner&&!node.followUps?.length&&!node.assignmentReminder)assignPlanPeople(node,[{name}]);
      else if(auto&&!node.followUps?.length&&!node.assignmentReminder&&node.owner===before.lead)node.owner=name;
      if(!node.title?.trim()||auto&&node.title===before.info.expect)node.title=title;
    }
    if(auto)m.createdPlan=true;else delete m.createdPlan;
    if(node.dateConfirmed&&node.estimatedDate!==when&&!reason)throw Error('原计划日期不同，请说明改期原因或新建计划');
    updateDelivery(data,p.id,node.id,{estimatedDate:when,dateConfirmed:true},{reason,actor,now});
    m.planId=node.id;
    if(m.step!=='conversion'){
      m.ownerSource=planPeople(node).length===1&&node.owner?.trim()===name?'plan':'role';
      if(m.ownerSource==='plan')delete m.owner;else m.owner=name;
      const inherited=project.pipeline?.inheritProjectOwner&&id===project.pipeline.planId;
      if(auto&&m.ownerSource==='plan'&&before.info.projectName===name&&
        (inherited||(!id&&!before.info.flowName&&!before.draft&&action==='grade'))&&
        !['scene','back'].includes(action))m.inheritProjectOwner=true;
      else delete m.inheritProjectOwner;
      if(meaningful(node.title)===title){m.usePlanTitle=true;delete m.expect}
      else{delete m.usePlanTitle;m.expect=title}
      delete m.ddl;delete m.priority;
      const current=before.info.current;
      if(current&&current.title.trim()===title&&current.estimatedDate===when)m.sourceNodeId=current.id;
      else if(id!==project.pipeline?.planId)delete m.sourceNodeId;
    }
  }
  function freeze(note){
    p.stageRestart=read('restart');p.freezeReason=note;p.frozenNoteVersion=1;
    if(p.richText)delete p.richText.freezeReason;
    setProjectLifecycle(p,'frozen',{date});
    log=note+' · 重启条件 '+p.stageRestart;
  }
  if(action==='withdraw'){
    log=read('note','撤回原因');
    delete p.scheduleDraft;delete p.scheduleRank;
  }else if(action==='grade'){
    const priority=oneOf(values.priority,priorities,'优先级'),owner=person('owner');
    const round=priority==='P1'?read('round'):'';
    if(round&&!/^[1-9]\d{0,3}$/.test(round))throw Error('轮次请填写正整数');
    const ddl=day('ddl',priority==='P2'?'阶段日期':'DDL');
    const expect=read('expect',priority==='P0'?'预期结果':'可验证目标');
    if(!meaningful(expect))throw Error('请填写可验证的目标');
    const planId=selectedPlan();
    Object.assign(m,{round,step:'plan'});
    delete m.pending;delete m.proposed;
    p.priority=priority;
    if(!projectAssignees(p).length)p.assignees=[{name:owner}];
    linkPlan(planId,ddl,owner,expect,String(values.reason||'').trim());
    log=[owner,priority,round?'第 '+round+' 轮':'',ddl,expect].filter(Boolean).join(' · ');
  }else if(['plan','amend','retry','next'].includes(action)){
    const track=oneOf(values.track,Object.keys(tracks),'研发路径');
    const owner=person('owner'),priority=oneOf(values.priority,priorities,'优先级');
    if(before.confirmedTrack&&before.confirmedTrack!==track)throw Error('更换研发路径请使用转交操作');
    const start=p.researchCycle?.startDate||day('start');
    setResearchStart(p,start,date);
    if(track==='algorithm'){
      const freshRound=action==='next'||action==='retry';
      const a=freshRound?date:before.algorithmStart||day('algorithmStart');
      if(a<start||a>date)throw Error('算法开始日应在研发开始日至今天之间');
      m.algorithmStart=a;
      if(freshRound)m.hasFinding=false;
      else if(!project.pipeline?.step&&originalFinding(project,a,date))m.hasFinding=true;
    }
    const ddl=day('ddl');
    if(ddl<start)throw Error('交付日不能早于实际研发开始日');
    const round=priority==='P1'?read('round'):'';
    if(round&&!/^[1-9]\d{0,3}$/.test(round))throw Error('轮次请填写正整数');
    if(action==='next'&&round&&m.round&&+round<=+m.round)throw Error('下一轮的轮次应大于上一轮');
    const lim=String(values.limit??m.limit??'').trim();
    const limit=lim===''?null:Number(lim);
    const stopRule=String(values.stopRule??m.stopRule??'').trim();
    if(lim&&!/^\d{1,3}$/.test(lim))throw Error('补验次数填写非负整数');
    const reason=action==='amend'?read('reason'):String(values.reason||'').trim();
    if(action==='retry'&&hasRetryLimit(m)&&m.used>m.limit)throw Error('本轮补验已到上限');
    if(action!=='next'&&m.used&&hasRetryLimit(m)&&limit!==Number(m.limit))throw Error('本轮已开始补验，请遵守原上限');
    if(action!=='next'&&limit!=null&&limit<(m.used||0))throw Error('上限不能低于已补验次数');
    const expect=read('expect',priority==='P0'?'预期结果':priority==='P1'?'本轮改进目标':'下次阶段成果');
    if(!meaningful(expect))throw Error('请填写可验证的目标');
    const dest=oneOf(values.dest,Object.keys(targets),'达标去向');
    if(action==='retry'&&m.standard&&m.standard!==read('standard'))throw Error('补验沿用原验收标准');
    if(String(values.reviewer??'').trim())assignReviewer();
    Object.assign(m,{step:'work',track,round,standard:read('standard'),dest,
      used:action==='next'?0:(m.used||0),finding:'',evidence:'',dispute:false});
    if(limit==null)delete m.limit;else m.limit=limit;
    if(stopRule)m.stopRule=stopRule;else delete m.stopRule;
    if(action==='next'){
      delete m.conversion;
      delete m.replyBy;
      delete m.kit;
    }
    if(action==='next'||action==='retry'){
      delete m.feedback;
      delete m.question;
    }
    if(values.historicalFinding&&track==='algorithm'&&!project.pipeline?.algorithmStart&&action==='plan'){
      m.priorFinding=read('historicalFinding','已有可复核结论');
      if(!hasConclusion(m.priorFinding))throw Error('请填写可复核结论，无结果时请留空');
      m.hasFinding=true;
    }
    p.priority=priority;
    delete m.pending;delete m.proposed;
    const id=selectedPlan();
    linkPlan(id,ddl,owner,expect,reason);
    openResearch(p,track,owner,date,config,before.confirmedTrack);
    if(!projectAssignees(p).length)p.assignees=[{name:owner}];
    log=[priority,tracks[track],round?'第 '+round+' 轮':'',expect,ddl,reviewerOf(m)&&m.reviewer+' 验收',reason].filter(Boolean).join(' · ');
  }else if(action==='pending'){
    if(m.step==='plan')throw Error('已立项，请按原计划修改');
    Object.assign(m,{pending:read('pending'),supplier:person('supplier'),supplyDate:day('supplyDate')});
    log=[m.pending,m.supplier,m.supplyDate].join(' · ');
  }else if(action==='long'||action==='updateLong'){
    const owner=person('trackOwner');
    m.progress=read('note','研究方向或阶段进展');
    if(action==='long'){p.priority='长期';delete m.pending;delete m.proposed}
    m.trackOwner=owner;
    if(!projectAssignees(p).length)p.assignees=[{name:owner}];
    log=owner+' · '+m.progress;
  }else if(action==='record'){
    const result=read('finding'),evidence=read('evidence');
    if(!hasConclusion(result)||!meaningful(evidence))throw Error('请填写可复核结论和证据');
    const priority=oneOf(values.priority,priorities,'优先级');
    p.priority=priority;
    assignReviewer();
    Object.assign(m,{finding:result,evidence});
    enterDelivery(result+' · '+evidence);
    log='核实原结论 · '+result;
  }else if(action==='back'||action==='scene'){
    const owner=person('newOwner',action==='back'?'基模接手人':'算法验证人'),track=action==='back'?'foundation':'algorithm';
    const note=read('note','移交内容和未决问题'),ddl=day('ddl','下一次交付日');
    if(ddl<date)throw Error('下一次交付日不能早于今天');
    // An independent handover contact remains assigned. A sender inherited
    // from the former algorithm lead must not override the next assignee.
    if(action==='back'&&m.algorithmOwner===before.lead)delete m.algorithmOwner;
    m.track=track;m.step='work';m.handover=note;m.finding='';m.evidence='';m.hasFinding=false;
    if(track==='algorithm')m.algorithmStart=date;
    else delete m.algorithmStart;
    if(!p.researchCycle?.startDate)setResearchStart(p,day('start'),date);
    const current=before.plan;
    const link=current&&deliveryState(p,current,{today:date}).kind!=='delivered'?current.id:null;
    linkPlan(link,ddl,owner,before.info.expect||note,note);
    openResearch(p,track,owner,date,config,before.confirmedTrack);
    log=(before.forced?'超月无结果 · ':'')+note+' · '+owner+' · '+ddl;
  }else if(action==='submit'||action==='publish'){
    if(!reviewerOf(m))assignReviewer();
    const finding=read('finding'),evidence=read('evidence');
    if(!hasConclusion(finding)||!meaningful(evidence))throw Error('请填写可复核结论和证据');
    if(m.planId&&!before.info.plans.linked)throw Error('原交付计划已移除，请先重新关联');
    if(m.planId&&before.delivery?.kind!=='delivered')updateDelivery(data,p.id,m.planId,{completedAt:date},{actor,now});
    if(action==='submit'){
      delete m.inheritProjectOwner;
      // Freeze only the accepted submission, never a draft of the same fields.
      m.expect=before.info.expect;delete m.usePlanTitle;m.owner=before.lead;
      if(p.scheduleStage&&!p.scheduleStage.owners.some(o=>o.name===before.lead))p.scheduleStage.owners=ownerList(p,before.lead);
    }
    Object.assign(m,{step:'verify',finding,evidence,submitted:date,hasFinding:true,dispute:false});
    log=m.reviewer+' 验收 · '+finding+' · '+evidence;
  }else if(action==='verify'||action==='resolve'){
    const decision=oneOf(values.decision,['pass','retry','stop','freeze',...(action==='resolve'?[]:['dispute'])],'判定结果');
    const note=read('verdict');m.verdict=note;delete m.question;
    log=m.reviewer+' · '+note;
    if(action==='resolve'){log=person('lead')+' 裁决 · '+log;m.dispute=false}
    if(decision==='dispute'){m.dispute=true;log='分歧待裁决 · '+note}
    else if(decision==='freeze')freeze(note);
    else if(decision==='stop')done(p,m,true,note,date);
    else if(decision==='retry'){
      if(!canRetry(m))throw Error('已达到约定的补验上限');
      m.used=(m.used||0)+1;m.step='retry';log='补验 '+m.used+(hasRetryLimit(m)?'/'+m.limit:'')+' · '+log;
    }else if(m.dest==='finish'){
      done(p,m,false,[m.finding,note,m.evidence].join('\n'),date);
    }else if(m.dest==='transfer'){
      enterDelivery(log);
    }else if(m.dest==='next')m.step='next';
    else if(['paper','product'].includes(m.dest)){
      const writer=person('writer'),writerDate=day('writerDate');
      const after=oneOf(values.after,['finish','transfer'],'成果验收去向');
      m.step='conversion';m.conversion=m.dest;m.dest=after;m.writer=writer;delete m.writerDate;
      linkPlan(null,writerDate,writer,targets[m.conversion]+' · '+p.name);
      log+=' · '+writer+' '+writerDate;
    }else throw Error('请先确认验收去向');
  }else if(action==='review'){
    const note=read('note','复审结果与分工');
    const lead=person('lead','参会管理员');
    const pending=oneOf(values.response,['resolved','pending'],'复审结果')==='pending';
    const reviewOwner=pending?person('newOwner','跟进人'):'',reviewDate=pending?day('when'):'';
    if(pending&&reviewDate<date)throw Error('下次复审日不能早于今天');
    Object.assign(m,{reviewedOn:date,reviewNote:note,reviewPending:pending,reviewOwner,reviewDate,reviewLead:lead});
    log=[lead,pending?'未决':'已确认',note,reviewOwner,reviewDate].filter(Boolean).join(' · ');
  }else if(action==='prepare'){
    const {algorithmOwner,contact}=handoffPeople(true);
    if(!values.code||!values.metrics||!values.repro)throw Error('请确认代码或模型、评测结果、复现说明均已齐备');
    const finding=m.finding||read('finding');
    if(values.finding!==undefined&&read('finding')!==finding)throw Error('验收结论已确认，如有变化请退回验收');
    Object.assign(m,{step:'delivery',algorithmOwner,contact,kit:url('kit'),replyBy:day('replyBy'),finding,feedback:''});
    if(m.replyBy<date)throw Error('答复日不能早于今天');
    log=algorithmOwner+' 交付给 '+contact+' · '+m.finding+' · '+m.kit;
    if(phase==='ready'){p.scheduleStage.note=log;p.scheduleStage.owners=handoffOwners();}
    else move('ready',{owners:handoffOwners(),note:log});
  }else if(action==='missing'){
    log=read('note','缺件清单');
    move('delivery',{owners:p.scheduleStage.owners,note:log});
    m.feedback=log;delete m.kit;
  }else if(action==='retest'){
    log=read('note','复现疑点或退回原因');
    const owner=person('owner');
    if(String(values.reviewer??'').trim()||(m.standard&&m.finding&&m.evidence&&!reviewerOf(m)))assignReviewer();
    move('research',{owners:ownerList(p,owner),note:log});
    const track=m.track||'algorithm';
    if(track==='algorithm'&&m.algorithmOwner===m.owner)delete m.algorithmOwner;
    // The accepted plan is immutable. Assign the new lead to the retry role.
    m.owner=owner;m.ownerSource='role';
    m.track=track;m.verdict=log;m.dispute=false;
    delete m.feedback;
    if(m.standard&&m.finding&&m.evidence){
      m.step='verify';m.submitted=date;m.question=log;
    }else m.step='retry';
    openResearch(p,track,owner,date,config,before.confirmedTrack);
    delete m.kit;
  }else if(action==='receive'){
    const receiver=person('newOwner','工程接手人'),link=url('receipt');
    if(receiver.replace(/\s/g,'')===m.algorithmOwner.replace(/\s/g,''))throw Error('接手人应为工程侧人员');
    if(!values.confirmed)throw Error('工程明确签收后才能计落地');
    const note=read('note','工程接手依据');
    if(!m.finding||!m.kit||!m.contact)throw Error('工程接手前需有结论、交接材料和双方人员');
    m.received=date;m.receiver=receiver;m.receipt=link;
    move('handoff',{owners:ownerList(p,receiver),link,note:m.finding+' · '+note});
    log=note;
  }else if(action==='schedule'||action==='reschedule'){
    const priority=oneOf(values.priority,priorities,'优先级');
    p.priority=priority;
    const reason=String(values.reason||'').trim();
    if(action==='schedule'&&priority!==project.priority&&priorities.includes(project.priority)&&!reason)throw Error('排期时更改优先级需填写原因');
    if(action==='schedule'&&waitingBefore(state.projects,p).length&&!reason)throw Error('存在优先级更高或同级先入队的项目，请填写越级原因');
    const note=action==='reschedule'?read('note','改期原因'):'确认工程排期';
    move('engineering',{owners:ownerList(p,person('newOwner','工程负责人')),link:url('work'),startDate:day('startDate'),reason,note});
    log=note;
  }else if(['cancel','requeue'].includes(action)){
    const note=read('note','原因');
    move('handoff',{owners:p.scheduleStage.owners,link:m.receipt||p.scheduleStage.link,note});
    log=note;
  }else if(action==='ship'||action==='stop'){
    log=read('note',action==='ship'?'交付版本和验收结果':'不开发或停投原因');
    move('ended',{owners:p.scheduleStage.owners,outcome:action==='ship'?'delivered':'notPlanned',note:log});
  }else if(action==='logTest'){
    m.test=read('note','问题、补验人和复验结果');log=m.test;
  }else if(action==='freeze')freeze(read('note','冻结原因'));
  else if(action==='resume'){
    log=read('note','恢复条件和下一步安排');
    setProjectLifecycle(p,'active',{date});delete p.scheduleOutcome;
    if(stagePhase(p)==='research'&&(lane==='ended'||m.step==='verify'&&!m.dispute))m.step='next';
  }else throw Error('不支持的流转');
  if(!moved)logStage(p,from,{config,date,actor,note:log});
  const event=p.scheduleHistory.at(-1),after=inspect(p,config,date);
  if(before.draft&&!after.draft)event.initialDraft=structuredClone(project.scheduleDraft);
  if(project.scheduleStage&&!project.pipeline?.step&&JSON.stringify(project.scheduleStage)!==JSON.stringify(p.scheduleStage))
    event.initialStage=structuredClone(project.scheduleStage);
  event.fromNode=before.node;event.toNode=after.node;
  event.fromName=laneNames[groupOf(before)]+' · '+before.label;
  event.toName=laneNames[groupOf(after)]+' · '+after.label;
  event.pipelineAction=action==='retest'&&after.node==='choose'?'退回核验':
    action==='plan'&&before.main==='grade'?launchLabel:actionNames[action];
  return {project:p,deliveryEvents:data.deliveryEvents};
}
