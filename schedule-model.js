import {deliveryState,isDeliveryDate,todayDate} from './delivery-model.js';
import {projectLifecycle} from './project-lifecycle.js';
import {cardFlow as inspect} from './card-flow.js';
import {laneNames,groupOf,pipelinePriority,pipelineSort} from './pipeline-model.js';
import {stageNames,stageKey,transferred,validWorkLink} from './schedule-stages.js';
import {displayPriority} from './presentation.js';
import {scheduleCardContent} from './schedule-card-content.js';

export function addDays(day,amount) {
  const date=new Date(day+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+amount);
  return date.toISOString().slice(0,10);
}
export function monthCells(month) {
  const first=month+'-01', offset=(new Date(first+'T00:00:00Z').getUTCDay()+6)%7;
  const days=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate();
  return Array.from({length:Math.ceil((days+offset)/7)*7},(_,i)=>addDays(first,i-offset));
}
const people=list=>(list||[]).map(person=>person?.name?.trim()).filter(Boolean).join('、');
const byDate=(a,b)=>a.date.localeCompare(b.date);
// Compare only events visible in the selected period. Events on one project
// always remain chronological, independent of its position in the list.
const sortKey=row=>({priority:row.priority,date:row.events[0]?.date});
const byProject=(a,b)=>pipelineSort(sortKey(a),sortKey(b));

// The board can have many placements for one project. Read project records only.
// Dates never move a project forward. Only the delivery model can mark a plan late.
export function projectSchedule(projects,today=todayDate(),config) {
  return calendarForRows(projects.map(p=>inspect(p,config,today)),today,config);
}

export function calendarForRows(cards,today,config) {
  const rows=[],names=stageNames(config);
  for(const r of cards) {
    const project=r.p;
    const active=projectLifecycle(project)==='active';
    if((r.manual&&['frozen','ended'].includes(r.lane))||(!active&&!transferred(project)))continue;
    const stage=project.scheduleStage;
    const engineering=['scheduled','engineering'].includes(stage?.id);
    const engineeringOwner=people(stage?.owners)||project.pipeline?.receiver?.trim()||'';
    const start=engineering&&isDeliveryDate(stage.startDate)
      ?{kind:'start',label:'工程开工',date:stage.startDate,owner:engineeringOwner}:null;
    const base={id:project.id,name:project.name||'未命名项目',priority:pipelinePriority(r)||displayPriority(project),
      owner:people(project.assignees)||project.assignee?.name||''};
    // A signed project stays in the undated queue until engineering sets a start.
    // Moving the card to another column cannot reopen completed research dates.
    if(!active){
      if(start)rows.push({...base,stage:names[stageKey(project)]||names.engineering,stageOwner:project.pipeline?.received?start.owner:'',events:[start]});
      else if(stage?.id==='handoff'&&validWorkLink(stage.link))
        rows.push({...base,stage:names.handoff,stageOwner:engineeringOwner,events:[]});
      continue;
    }
    const nodes=project.flow?.nodes||[];
    const at=nodes.findIndex(n=>n.id===project.flow?.currentId);
    const current=nodes[at];
    const events=[];
    nodes.forEach((node,index)=>{
      if(index<at||!isDeliveryDate(node.estimatedDate))return;
      if(project.pipeline?.sourceNodeId===node.id&&r.info.plans.linked&&
        node.title.trim()===r.plan.title?.trim()&&node.estimatedDate===r.delivery.date) return;
      events.push({kind:'node',label:at<0?'流程节点':index===at?'当前节点':'后续节点',date:node.estimatedDate,
        title:node.title,owner:people(node.assignees),current:index===at});
    });
    if(start)events.push(start);
    for(const plan of project.planNodes||[]){
      const state=deliveryState(project,plan,{today});
      if(!state.date||!['draft','scheduled','due','overdue'].includes(state.kind))continue;
      const late=state.kind==='overdue'&&state.calendarComplete;
      events.push({kind:'plan',title:plan.title||'',owner:plan.owner||people(plan.followUps),
        date:state.date,confirmed:state.kind!=='draft',late,
        label:state.kind==='draft'?'预计完成 · 待确认':late?'预计完成 · 已延期':'预计完成'});
    }
    if(r.review&&project.pipeline?.reviewPending&&isDeliveryDate(project.pipeline.reviewDate))events.push({kind:'node',label:'复审',date:project.pipeline.reviewDate,owner:project.pipeline.reviewOwner,title:'补证据后复审'});
    if(r.date&&['补齐','答复'].includes(r.when))events.push({kind:'node',label:'待'+r.when,date:r.date,owner:r.lead,title:r.label});
    events.sort(byDate);
    // Old active projects may have an engineering date without a receipt.
    // Such an owner applies only to that event, not the research project.
    const owner=engineering?people(current?.assignees):scheduleCardContent(r,today).owner;
    rows.push({...base,stage:r.manual?r.label:project.pipeline?laneNames[groupOf(r)]+' · '+r.label:current?.title??(project.flow===undefined?'进行中':'未指定节点'),
      stageOwner:owner===base.owner?'':owner,events});
  }
  return rows.sort(byProject);
}

export function matchProjects(rows,query) {
  const text=query.trim().toLocaleLowerCase();
  return text?rows.filter(row=>[row.name,row.stage,row.owner,row.stageOwner,row.priority,
    ...row.events.flatMap(item=>[item.kind==='start'?item.label:item.title,item.owner,item.date])].join(' ').toLocaleLowerCase().includes(text)):rows;
}

export function selectPeriod(rows,period,today) {
  if(period==='all')return rows;
  if(period==='undated')return rows.filter(row=>!row.events.length);
  const end=addDays(today,6);
  const match=period==='week'?event=>event.date>=today&&event.date<=end:event=>event.date.startsWith(period);
  return rows.map(row=>({...row,events:row.events.filter(match)})).filter(row=>row.events.length)
    .sort(byProject);
}
