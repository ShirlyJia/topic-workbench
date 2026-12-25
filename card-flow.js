// One read-only projection for the board, map, detail header and calendar.
// No inferred owners, dates or stages are written back to the source card.
import {placedRow} from './board-move.js';
import {inspect as inspectTransition,groupOf,inNode,priorities,cardPriorities,researchBranch,actionNames,launchLabel} from './pipeline-model.js';
import {columnPhase,boardLane,stageNames,stageColumns,initialDraft,transferred} from './schedule-stages.js';
import {deliveryState,isDeliveryDate,todayDate} from './delivery-model.js';
import {planPeople} from './plan-follow-up.js';
import {projectAssignees} from './project-assignee.js';
import {meaningful} from './pipeline-reuse.js';

const compact=value=>String(value||'').replace(/\s+/g,' ').trim();
const unique=xs=>[...new Set(xs.map(compact).filter(Boolean))];
const people=xs=>unique((xs||[]).map(x=>x?.name));
const nodeAliases=new Map([
  ['基模研发','base'],['基础模型研发','base'],['算法研发','algo'],
  ['提交验收','choose'],['待验收','choose'],['验收分流','choose'],['验收中','choose'],
  ['继续研发','continue'],['补验','continue'],['争议裁决会','exception'],
  ['论文或产品验证','explore'],['产品验证','explore'],['撰写论文','explore']
]);
const inResearch=new Set(['base','algo','continue']);
const hasCycle=p=>!!(p.pipeline?.step||p.pipeline?.pending||p.pipeline?.trackOwner||p.pipeline?.received);
const roundOf=text=>String(text||'').match(/第\s*([1-9]\d{0,3}|[一二三四五六七八九十百两]+)\s*轮/)?.[1]||'';
const dateOf=d=>isDeliveryDate(d)?d:'';
export function cardFlow(p,config,today=todayDate()){
  const r=inspectTransition(p,config,today),m=p.pipeline||{},d=initialDraft(p);
  const {current,plans}=r.info;
  const plan=r.plan,st=p.scheduleStage,own=boardLane(p),names=stageNames(config);
  const formal=hasCycle(p),closed=r.lane==='ended'||r.lane==='frozen';
  const active=!closed&&!transferred(p);
  const actual=meaningful(current?.title);
  const projectPeople=people(projectAssignees(p)),flowPeople=people(current?.assignees);
  const stagePeople=people(d?.owners?.length?d.owners:st?.owners);
  const planNames=plan?people(planPeople(plan)):[];
  const relevant=unique([...stagePeople,...flowPeople,...planNames,...projectPeople]);
  const allPlans=plans.open||[];
  const allNames=unique([...r.people,...relevant,...allPlans.flatMap(n=>people(planPeople(n))),...people(d?.otherOwners)]);
  const present=stagePeople.length?stagePeople:flowPeople.length?flowPeople:planNames.length?planNames:projectPeople;
  const schedule=stageColumns(config).find(c=>c.id===own);
  let {lane,node,label,when,date,late}=r;
  const {review}=r,overduePlans=[];
  let caption='',statusOnly=false;
  // Terminal state, receipts and saved transitions outrank the current node title.
  // A workflow node can identify work, never a receipt, a close or a sign-off.
  if(!formal&&active){
    const alias=nodeAliases.get(compact(actual));
    if(d&&(!schedule&&own!=='scheduled'||own==='ended')){
      lane='inbox';node='pending';label='待归类';
    }else if(!d&&r.phase==='inbox'&&lane==='long'&&r.priority==='长期'){
      lane='long';node='long';label='长期跟踪';
    }else if(!d&&r.phase==='inbox'&&p.kind==='direction'&&!priorities.includes(r.priority)&&!alias){
      lane='long';node='long';label='长期跟踪';
    }else if(lane==='research'||(!d&&r.phase==='inbox'&&
             (alias||dateOf(p.researchCycle?.startDate)||priorities.includes(r.priority)))){
      let known;
      if(lane==='research'){
        const col=names[own]||'';
        known=nodeAliases.get(col)||(/基模|基础模型/.test(col)?'base':/算法/.test(col)||own==='research'?'algo':'');
        if(!d&&alias&&(!inResearch.has(alias)||alias==='continue'))known=alias;
      }else known=alias;
      if(known){
        lane=inResearch.has(known)?'research':'verify';
        node=known;label=known==='base'?'基模研发':known==='algo'?'算法研发':(nodeAliases.has(names[own])&&nodeAliases.get(names[own])===known?names[own]:actual);
        statusOnly=r.phase==='inbox'&&!d;
      }else if(lane==='research'||dateOf(p.researchCycle?.startDate)){
        // Arbitrary research lanes do not imply algorithm ownership.
        lane='research';node='plan-rd';label=names[own]&&schedule?names[own]:'研发中';statusOnly=r.phase==='inbox'&&!d;
      }else {lane='inbox';node='entry';label='立项定级'}
    }else if(lane==='long')label='长期跟踪';
    else if(lane==='inbox'){node=present.length?'entry':'source';label=node==='source'?'科学问题':'立项定级'}
    else if(d)label=names[own]||r.label.replace(/^拟/,'');
    else if(node==='package'||node==='accept')label=names[own]||r.label;
    if(d&&(schedule?.phase==='handoff'||own==='handoff'))node='engineering';
  }
  // The calendar retains ALL dates. Show the one selected plan on the card.
  // A separate overdue plan still raises an alert but is never silently rebound.
  if(active&&lane!=='long'){
    for(const n of allPlans){
      const v=deliveryState(p,n,{today});
      if(v.kind==='overdue'&&v.calendarComplete)
        overduePlans.push({id:n.id,title:compact(n.title)||'未命名计划',date:v.date,daysLate:v.daysLate});
    }
    overduePlans.sort((a,b)=>a.date.localeCompare(b.date));
    late=late||overduePlans.length>0;
    if(!formal){
      date=dateOf(plan?.estimatedDate);when=plan?.dateConfirmed?'交付':'预计';
      if(!date&&dateOf(current?.estimatedDate)){date=current.estimatedDate;when='节点'}
      if(!date&&dateOf(plan?.targetDate)){date=plan.targetDate;when='期望'}
      if(!date&&dateOf(d?.startDate)){date=d.startDate;when='拟开工'}
      if(!date&&current){
        const next=p.flow.nodes.slice(p.flow.nodes.indexOf(current)+1).find(n=>!n.closesProject&&dateOf(n.estimatedDate));
        if(next){date=next.estimatedDate;when='后续'}
      }
    }
    if(actual&&actual!==label)caption=actual;
    else if(meaningful(plan?.title)&&plan.title!==p.name)caption=meaningful(plan.title);
    else if(plans.choose)caption=allPlans.length+' 条进行中的计划';
  }else if(lane==='long'){date='';when=''}
  const visible=unique([...(formal&&r.lead?[r.lead]:[]),...present]);
  const round=m.round||roundOf(plan?.title)||roundOf(plan?.note)||roundOf(actual)||roundOf(d?.note)||roundOf(st?.note);
  const missing=[];
  if(active){
    if(!visible.length)missing.push('负责人');
    if(lane!=='long'){
      if(!cardPriorities.includes(r.priority))missing.push('优先级');
      if(priorities.includes(r.priority)&&!date&&!allPlans.some(n=>dateOf(n.estimatedDate)))missing.push('日期');
      if(r.priority==='P1'&&!round)missing.push('轮次');
      if(r.priority==='P0'&&!meaningful(plan?.title)&&!meaningful(m.expect)&&!meaningful(p.description)&&!actual)missing.push('预期结果');
    }
  }
  // Only the formal model knows the actual start, evidence and reviewed week.
  // A manual move never starts an algorithm clock or clears a pending review.
  const algorithmCheck=r.forced;
  const warning=r.forced?'超月无结果 · 须转回基模':late?'交付延期':review?(m.reviewPending?'复审未决':'本周复审'):
    r.warning==='待追问'||r.warning==='需裁决'?r.warning:'';
  return placedRow({...r,lane,node,label,formal,caption,statusOnly,round,late,overduePlans,algorithmCheck,warning,missing,
    when,date,people:allNames,displayNames:visible,detailName:stagePeople.join('、')});
}

// Keep the reason and membership in the same projection. Resolving one item
// leaves any other overdue work, pending review or manual follow visible.
export function watchReason(row){
  const m=row.p.pipeline||{};
  if(row.forced||row.algorithmCheck)return '算法超月无结果 · 须转回基模';
  const overdue=row.overduePlans||[];
  if(overdue.length){
    const {date,title}=overdue[0];
    const short=title.length>22?title.slice(0,21)+'…':title;
    return '逾期 '+date+' · '+short+(overdue.length>1?' 等 '+overdue.length+' 项':'');
  }
  if(row.late)return '交付延期';
  if(row.review)return m.reviewPending?['复审未决',m.reviewOwner,m.reviewDate].filter(Boolean).join(' · '):'本周复审';
  if(row.warning==='待追问')return m.pending?'待补齐 · '+m.supplyDate:'工程待答复 · '+m.replyBy;
  return row.watched?'手动跟踪':'';
}
// One next action across the stage menu and the original project drawer.
// Explicitly signed-off work keeps its formal state after a position change.
export function primaryAction({main,more,manual,node,p,action}){
  if(main==='grade'&&more.includes('plan'))return {key:'plan',title:launchLabel};
  const transfer=manual&&({base:'back',algo:'scene'})[node];
  if(transfer&&more.includes(transfer))return {key:transfer,title:actionNames[transfer]};
  const names={plan:p.pipeline?.step==='work'?'补计划':'开始研发',prepare:'提交交接',receive:'工程签收',verify:'验收分流'};
  return {key:main,title:names[main]||action||actionNames[main]};
}
export function onDiagram(r,key){
  if(!key)return true;
  if(key==='watch')return !!watchReason(r);
  if(key==='plan-rd')return r.node===key||groupOf(r)==='research'&&
    (researchBranch(r)==='research'||r.draft||['plan','next','retry'].includes(r.main)||
      r.main==='grade'&&r.more.includes('plan'));
  if(['p0','p1','p2'].includes(key)&&['frozen','ended'].includes(r.lane)&&!r.p.scheduleHistory?.at(-1)?.placement)return false;
  if(r.manual){
    if(key==='handoff')return r.node==='handoff';
    if(key==='engineering')return groupOf(r)==='engineering';
  }
  if(key==='handoff')return transferred(r.p);
  return inNode(r,key);
}


// Called only on an explicit transition. These checks reuse the source fields,
// without importing snapshot-only metadata or copying a plan into a second form.
export function checkNativeMove(p,input,priority,config,today=todayDate()){
  if(transferred(p))return;
  const dest=columnPhase(input.id,config),row=cardFlow(p,config,today);
  const names=people(input.owners);
  const returning=dest==='research'&&/基模|基础模型/.test(stageNames(config)[input.id]);
  if(row.algorithmCheck&&!returning&&['research','delivery','ready','handoff','engineering'].includes(dest)&&
     (!meaningful(input.note)||/无结果|没有结果|未出结果|没有结论/.test(input.note)))throw Error('算法已超月。无结果请转回基模，有结果请沿用原卡结论或在阶段说明中注明依据。');
  if(returning&&row.phase!=='inbox'&&names.length)return;
  if(!['research','delivery','ready','handoff','engineering'].includes(dest))return;
  const rank=priority||row.priority;
  if(!priorities.includes(rank))throw Error('请在原卡定级，尚未确定时可先暂存');
  if(!names.length)throw Error('请选择阶段负责人');
  if(['delivery','ready'].includes(dest)&&names.length<2)throw Error('请在阶段负责人中同时选择算法交付人和工程对接人');
  if(['handoff','engineering'].includes(dest)&&row.phase!=='ready')throw Error('请先确认算法交付与工程对接双方，再由工程确认接手');
  if(['handoff','engineering'].includes(dest)&&people(p.scheduleStage?.owners).length<2)throw Error('缺少交接双方，请先回到算法交付核实人员');
  if(['delivery','ready','research'].includes(dest)){
    const chosen=row.plan;
    const candidates=row.info.plans.choose?[...row.info.plans.open]:[chosen].filter(Boolean);
    // Once the selected plan is delivered it drops out of the open queue.
    // Never require an extra plan just to hand over the finished work.
    if(!candidates.length&&dest!=='research'){
      const delivered=(p.planNodes||[]).filter(n=>deliveryState(p,n,{today}).kind==='delivered');
      if(delivered.length===1)candidates.push(delivered[0]);
    }
    const committed=candidates.length===1&&candidates[0].dateConfirmed&&dateOf(candidates[0].estimatedDate);
    if(rank!=='P2'&&candidates.length>1)throw Error('请在原卡勾选本轮关注的计划');
    if(rank==='P1'&&!row.round&&!roundOf(input.note)&&!roundOf(candidates[0]?.title)&&!roundOf(candidates[0]?.note))throw Error('请在原计划、当前节点或说明中标明第几轮');
    if(rank==='P2'&&!row.date&&!candidates.some(n=>dateOf(n.estimatedDate)))throw Error('请在原卡的计划或流程节点上安排日期');
    if(rank!=='P2'&&!committed)throw Error('请在原卡的本轮计划中确认交付日期');
    if(rank==='P0'&&!candidates.some(n=>meaningful(n.title))&&!meaningful(row.info.current?.title)&&!meaningful(input.note)&&!meaningful(p.scheduleStage?.note))
      throw Error('请在原计划、当前节点或说明中写明预期结果');
  }
}
