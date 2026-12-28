import {stageKey,initialDraft} from './schedule-stages.js';
import {todayDate} from './delivery-model.js';
import {priorityForZone} from './pipeline-model.js';

// A board move is a stage record. Only explicit business actions can create
// a receipt, change a delivery, close the original project or start a timer.
// The legacy history keys are kept for readers of the previous board schema.
const positions={
  entry:['inbox','立项定级','inbox'],source:['inbox','科学问题','inbox'],
  pending:['inbox','待定','inbox'],'plan-rd':['inbox','确认研发计划','inbox'],
  base:['research','基模研发','research'],algo:['research','算法研发','research'],
  continue:['research','继续研发','research'],
  choose:['verify','验收分流','research'],exception:['verify','争议裁决','research'],
  explore:['verify','论文或产品验证','research'],
  package:['transfer','算法交付','delivery'],accept:['transfer','待工程接手','ready'],
  handoff:['handoff','待排期','handoff'],engineering:['engineering','工程跟踪','engineering'],
  long:['long','长期','inbox'],pause:['frozen','冻结','frozen'],done:['ended','已结束','ended']
};
const aliases={inbox:'entry',verify:'choose',frozen:'pause',ended:'done'};
const shelves=['long','frozen','ended'];
const valid=node=>Object.hasOwn(positions,node);
// Keep the legacy engineering label in the saved history and calendar.
const boardTitle=node=>node==='engineering'?'工程中':positions[node][1];
export const boardDestinations=['entry','base','algo','choose','package','accept','handoff','engineering','long','pause','done']
  .map(node=>[node,boardTitle(node)]);

// A later formal stage event or explicit change to the original workflow wins.
// Ordinary edits to the card do not reset a manual move.
function lastPlacement(p){
  const e=p.scheduleHistory?.at(-1),origin=e?.placement;
  if(!origin||origin.stage!==stageKey(p)||origin.draft!==initialDraft(p)?.id||
     origin.current!==p.flow?.currentId)return;
  return e;
}
// Unlike a placement, an explicit follow survives later business actions.
// Older cancel events omitted the flag and used only their action label.
function manualWatch(p){
  const event=p.scheduleHistory?.findLast(e=>typeof e.placement?.watch==='boolean'||
    e.pipelineAction==='已加入跟踪'||e.pipelineAction==='已取消跟踪');
  return event?.placement?.watch??(event?.pipelineAction==='已加入跟踪');
}
function destination(row,zone){
  if(zone==='active'){
    if(!shelves.includes(row.lane))return;
    const back=lastPlacement(row.p)?.placement.resume;
    return valid(back)&&!shelves.includes(positions[back][0])?back:'entry';
  }
  if(Object.hasOwn(aliases,zone))return aliases[zone];
  return zone;
}

// Called on an isolated project copy by the normal save/undo transaction.
export function moveOnBoard(row,zone,actor='',today=todayDate()){
  const {p}=row,previous=lastPlacement(p);
  const rank=priorityForZone(zone),watch=zone==='watch'||zone==='unwatch';
  const node=rank||watch?row.node:destination(row,zone);
  if(!valid(node))return;
  if(rank){
    if(row.priority===rank)return;
    p.priority=rank;
  }else if(watch){
    if(manualWatch(p)===(zone==='watch'))return;
  }else if(zone===row.lane||node===row.node&&positions[node][0]===row.lane)return;

  const placement={stage:stageKey(p)};
  // A priority edit must not turn an existing card into a direction. Keep
  // this distinction through subsequent moves and follows until a new rank.
  if(rank==='长期'&&row.lane!=='long'||!rank&&p.priority==='长期'&&previous?.placement.rankOnly)placement.rankOnly=true;
  if(initialDraft(p))placement.draft=initialDraft(p).id;
  if(p.flow?.currentId!==undefined)placement.current=p.flow.currentId;
  if(watch)placement.watch=zone==='watch';
  else if(previous?.placement.watch)placement.watch=true;
  if(rank||watch){
    // Priority and supervision are independent of the current column.
    if(previous?.placement.since)placement.since=previous.placement.since;
    // Legacy cards may derive their lane from priority alone. Changing the
    // priority on the diagram must not start or redirect that project.
    else if(previous?.placement.keepLane)placement.keepLane=previous.placement.keepLane;
    else if(rank&&!row.draft&&(rank==='长期'||row.lane==='long'||!row.formal&&row.lane==='inbox'))placement.keepLane=row.lane;
    if(previous?.placement.resume)placement.resume=previous.placement.resume;
    if(previous?.placement.native)placement.native=true;
  }else if(zone==='active'&&previous?.placement.native){
    // Restore an unconfirmed, possibly custom, source column without turning
    // the original draft into a new stage or changing its date.
    if(previous.placement.keepLane)placement.keepLane=previous.placement.keepLane;
  }else{
    placement.since=today;
    const resume=shelves.includes(row.lane)?previous?.placement.resume:row.node;
    if(shelves.includes(positions[node][0])&&resume){
      placement.resume=resume;
      if(shelves.includes(row.lane)?previous?.placement.native:!row.manual)placement.native=true;
    }
  }
  const title=rank?p.priority:watch?(placement.watch?'已加入跟踪':'已取消跟踪'):positions[node][1];
  const from=row.lane==='ended'?'ended':positions[row.node]?.[2]||stageKey(p);
  (p.scheduleHistory||=[]).push({
    from,to:positions[node][2],fromNode:row.node,toNode:node,fromName:row.label,
    toName:rank||watch?row.label:title,date:today,actor,note:'',placement,
    pipelineAction:rank?'调整为 '+title:watch?title:'移动卡片'
  });
  return rank||watch?title:boardTitle(node);
}

export function placedRow(row){
  row={...row,watched:manualWatch(row.p)};
  const e=lastPlacement(row.p);
  if(!e)return row;
  const {placement,toNode:node}=e;
  if(!valid(node))return row;
  if(!placement.since){
    if(placement.keepLane&&(row.lane!==placement.keepLane||row.node!==node)){
      return {...row,node,lane:placement.keepLane,label:e.toName,manual:true};
    }
    return row;
  }
  const [lane,label]=positions[node];
  const inactive=shelves.includes(lane),archived=lane==='frozen'||lane==='ended';
  const historical=['结束','冻结','接手','已交','提交','入队'].includes(row.when);
  const date=archived?placement.since:inactive||historical?'':row.date;
  const when=archived?(lane==='frozen'?'冻结':'结束'):date?row.when:'';
  // A visible move is not a confirmed start, review, or handover. Keep
  // supervision signals even when the destination column is already 基模.
  return {...row,node,lane,label,manual:true,draft:false,date,when,
    caption:row.caption===label?'':row.caption,
    warning:node==='base'&&row.forced?'':row.warning};
}
