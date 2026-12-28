// A read-only view of cardFlow. A board position alone never starts a clock,
// assigns a role, confirms receipt or closes the original project.
import {meaningful} from './pipeline-reuse.js';
import {displayDescription} from './presentation.js';
import {projectLifecycle,terminationNote} from './project-lifecycle.js';
import {frozenNote} from './frozen-note.js';
import {transferred} from './schedule-stages.js';
import {isDeliveryDate,todayDate} from './delivery-model.js';

const text=value=>typeof value==='string'?meaningful(value.replace(/\s+/g,' ').trim().slice(0,2000)):'';
const names=people=>[...new Set((people||[]).map(o=>text(o.name)).filter(Boolean))].join('、');

function elapsed(start,today,label,firstDay){
  if(!isDeliveryDate(start)||!isDeliveryDate(today)||start>today)return '';
  const days=(Date.parse(today)-Date.parse(start))/86400000;
  return days?label+' '+days+' 天':firstDay;
}

function engineeringStatus(phase,stage,today){
  if(phase==='handoff')return '待排期';
  if(phase==='engineering')return stage.startDate>today?'已排期':'工程中';
  if(stage.outcome==='notPlanned')return '工程不开发';
  if(stage.outcome==='delivered')return '工程已交付';
  return '已签收';
}

export function scheduleCardContent(row,today=todayDate()){
  const {p,info,plan,lane,node,phase}=row;
  const m=p.pipeline||{},stage=p.scheduleStage||{},kind=projectLifecycle(p);
  const title=text(p.name);
  const signed=transferred(p);
  const actualEngineering=signed?engineeringStatus(phase,stage,today):'';
  const first=(...values)=>values.map(text).find(v=>v&&v!==title&&v!==row.label)||'';
  const problem=first(displayDescription(p.description).replace(/^(需求背景|问题背景|问题陈述)\s*[：:]\s*/,''),p.summary);
  const current=first(info.current?.title,plan?.title,info.expect,plan?.note,row.caption);
  const draftNote=phase==='inbox'&&p.scheduleDraft?.note;
  const progress=first(current,draftNote,stage.note,problem);
  let summary='',supplement='',owner=row.displayNames.join('、'),ownerHint='',duration='';
  let {date,when,warning,label}=row;
  const role=(label,value)=>{
    if(value){owner=value;ownerHint=label+' · '+value}
  };

  if(lane==='inbox'){
    summary=first(m.pending,problem,progress);
    if(m.pending)role('待补齐',m.supplier);
  }else if(lane==='research'){
    summary=first(node==='continue'&&m.verdict,current,m.handover,draftNote,stage.note,problem);
    if(kind==='active')duration=elapsed(p.researchCycle?.startDate,today,'研发','今日开研');
  }else if(lane==='verify'){
    summary=first(m.question,m.dispute&&m.verdict,m.finding,current,m.standard,progress);
    if(m.step==='verify')role('验收人',m.reviewer);
  }else if(lane==='transfer'){
    const ready=node==='accept'&&phase==='ready';
    summary=first(m.finding,current,draftNote,p.result,stage.note,problem);
    if(text(m.feedback))summary='待补件 · '+text(m.feedback);
    const {algorithmOwner,contact}=info;
    if(ready){
      role('待工程确认',contact);
      duration=elapsed(stage.since,today,'已等','今日提交');
    }else if(algorithmOwner&&contact){
      role('算法交付人 → 工程对接人',algorithmOwner+' → '+contact);
    }else if(contact)role('工程对接人',contact);
    else if(algorithmOwner)role('算法交付人',algorithmOwner);
    if(row.manual&&signed)duration='原卡 · '+actualEngineering;
  }else if(lane==='engineering'||lane==='handoff'){
    if(row.manual&&lane==='engineering')label='工程中';
    if(signed&&['handoff','engineering'].includes(phase)){
      const queue=phase==='handoff';
      if(row.manual){
        date=queue?stage.since:stage.startDate;
        when=queue?'入队':'开工';
        label=lane===phase?actualEngineering:'原卡 · '+actualEngineering;
      }
      role(queue?'工程接手人':'工程负责人',names(stage.owners)||m.receiver);
      summary=first(!queue&&m.test,stage.note!=='确认工程排期'&&stage.note,m.finding,p.result,current);
      if(queue)duration=elapsed(stage.since,today,'已等','今日接手');
    }else{
      summary=first(m.finding,progress);
      role('工程对接人',info.contact);
      duration=signed?'原卡 · '+actualEngineering:'待签收';
    }
  }else if(lane==='long'){
    summary=first(m.progress,current,problem);
    role('长期跟进人',m.trackOwner);
  }else if(lane==='frozen'&&kind==='frozen'){
    const reason=frozenNote(p).text;
    const legacy=p.frozenNoteVersion!==1&&text(p.resumeCondition);
    const restart=text(p.stageRestart)||legacy;
    summary=legacy&&!p.stageRestart?first(p.freezeReason,p.impact):text(reason);
    if(restart&&!summary.includes(restart))supplement='重启条件 · '+restart;
  }else if(lane==='ended'&&phase==='ended'){
    const engineering=transferred(p)&&['delivered','notPlanned'].includes(stage.outcome);
    summary=kind==='terminated'?text(terminationNote(p).text):first(engineering&&stage.note,p.result,p.impact);
    if(engineering)role('工程负责人',names(stage.owners)||m.receiver);
  }else if(lane==='ended'||lane==='frozen'){
    summary=current;
    when='移入';
    duration=lane==='ended'?'未结项':'未冻结';
  }
  if(row.manual&&['ended','frozen'].includes(lane)&&lane===phase){
    date=lane==='frozen'?p.frozenAt:transferred(p)?stage.since:p.closedAt;
  }
  const overdue=row.overduePlans?.[0];
  if(warning==='交付延期'&&overdue&&overdue.id!==plan?.id)warning='另有计划逾期 · '+overdue.title;
  if(warning==='复审未决'&&m.reviewNote)warning+=' · '+text(m.reviewNote);
  return {summary,supplement,owner,ownerHint,date:isDeliveryDate(date)?date:'',when,duration,warning,label};
}
