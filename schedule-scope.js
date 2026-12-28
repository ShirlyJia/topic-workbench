import {groupOf,lanes,pipelinePriority,pipelineSort,researchBranch} from './pipeline-model.js';
import {onDiagram} from './card-flow.js';
import {mapLabels,stepLabels} from './pipeline-map.js';
import {scheduleCardContent} from './schedule-card-content.js';

// Shelves partition the projects. Map nodes (e.g. priority and handoff) may overlap.
export const boardShelves=[['all','全部'],['active','推进中'],['long','长期'],['frozen','冻结']];
export const shelves=[...boardShelves,['ended','已结束']];
// A completed research project can still be waiting for engineering or in development.
export const onBoard=row=>row.lane!=='ended';
const inactive=new Set(shelves.slice(2).map(([key])=>key));
export const shelf=row=>inactive.has(row.lane)?row.lane:'active';
export const columnKey=row=>groupOf(row)==='research'?researchBranch(row):groupOf(row);
// The overview keeps one engineering node. On the board and in the handover
// detail, waiting for a slot and doing the work are distinct drop targets.
export const engineeringSteps=['accept','handoff','engineering'];
const boardColumnKey=row=>row.lane==='handoff'?'handoff':columnKey(row);
const columns=lanes.flatMap(([key,name,,node])=>{
  if(key==='research')return [['base','基模研发','base'],['algo','算法研发','algo'],['research',name,'unassigned']];
  if(key==='engineering')return ['handoff','engineering'].map(id=>[id,stepLabels[id],id]);
  return [[key,name,['inbox','verify'].includes(key)?'group-'+key:node]];
});
const otherColumns=[['long','长期跟踪','long'],['frozen','冻结','pause']];
const allColumns=[...columns,...otherColumns];
export const dropColumns=columns.filter(([id])=>id!=='research')
  .map(([id,title,key])=>({id,title,key,items:[]}));
const titles=new Map(allColumns.map(([,name,node])=>[node,name]));
titles.set('group-engineering',mapLabels.engineering);
export const nodeName=node=>titles.get(node)||mapLabels[node]?.replace(/\s+/g,' ')||'全部项目';
export function inScope(row,node){
  // Project lists show current work. Past engineering receipts stay in history.
  if(node==='unassigned')return columnKey(row)==='research';
  if(node==='done')return row.lane==='ended';
  if(node==='handoff'||node==='engineering')return row.lane===node;
  return onDiagram(row,node);
}
export const hasFilter=scope=>!!(scope.query.trim()||scope.owner);

// Include the two sides of a handover even on older records that only saved
// the receipt, or on drafts where the contact was selected on the source card.
export function schedulePeople(row){
  const names=[...row.people,row.p.pipeline?.receiver];
  if(row.lane==='transfer')names.push(row.info.algorithmOwner);
  if(['transfer','engineering','handoff'].includes(row.lane))names.push(row.info.contact);
  if(row.lane==='long')names.push(row.p.pipeline?.trackOwner);
  return [...new Set(names.map(name=>name?.trim()).filter(Boolean))];
}

export function searchProjects(rows,{query,owner},calendar=[],today){
  const words=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if(!owner&&!words.length)return rows.slice();
  const events=new Map(calendar.map(item=>[item.id,item]));
  return rows.filter(r=>{
    const names=schedulePeople(r);
    if(owner&&!names.includes(owner))return false;
    if(!words.length)return true;
    const extra=events.get(r.p.id);
    const card=scheduleCardContent(r,today);
    const text=[r.p.name,r.label,r.action,r.priority,pipelinePriority(r)||'未定级',r.caption,
      card.label,card.summary,card.supplement,card.owner,card.ownerHint,card.when,card.date,card.duration,card.warning,
      ...r.missing,r.warning,r.date,nodeName(r.node),...names,
      ...(r.p.flow?.nodes||[]).map(n=>n.title),...(r.p.planNodes||[]).map(n=>n.title),
      extra?.stage,...(extra?.events||[]).flatMap(item=>[item.title,item.label,item.owner,item.date])
    ].join(' ').toLocaleLowerCase();
    return words.every(word=>text.includes(word));
  });
}

export function boardRows(common,scope){
  const {view,node}=scope;
  const counts={all:0,active:0,long:0,frozen:0};
  const rows=[];
  const buckets=new Map();
  for(const r of common){
    if(!onBoard(r))continue;
    const kind=shelf(r);
    counts.all++;
    counts[kind]++;
    if(node?!inScope(r,node):view!=='all'&&kind!==view)continue;
    rows.push(r);
    const key=boardColumnKey(r);
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push(r);
  }
  // Only matching cards use space while searching. Do not hide results behind empty lanes.
  if(hasFilter(scope)||node||(!rows.length&&view!=='active'&&view!=='all'))return {counts,rows:rows.sort(pipelineSort),columns:null};
  const list=view==='all'?allColumns:view==='active'?columns:otherColumns.filter(([id])=>id===view);
  return {counts,rows,columns:list.filter(([id])=>id!=='research'||buckets.has(id))
    .map(([id,title,key])=>({id,title,key,items:(buckets.get(id)||[]).sort(pipelineSort)}))};
}
