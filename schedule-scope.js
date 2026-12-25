import {groupOf,lanes,pipelinePriority,pipelineSort,researchBranch} from './pipeline-model.js';
import {onDiagram} from './card-flow.js';
import {mapLabels} from './pipeline-map.js';

// Shelves partition the projects. Map nodes (e.g. priority and handoff) may overlap.
export const shelves=[['all','全部'],['active','推进中'],['long','长期'],['frozen','冻结'],['ended','已结束']];
const inactive=new Set(shelves.slice(2).map(([key])=>key));
export const shelf=row=>inactive.has(row.lane)?row.lane:'active';
export const columnKey=row=>groupOf(row)==='research'?researchBranch(row):groupOf(row);
const columns=lanes.flatMap(([key,name,,node])=>key==='research'?
  [['base','基模研发','base'],['algo','算法研发','algo'],['research',name,'unassigned']]:
  [[key,name,['inbox','verify','engineering'].includes(key)?'group-'+key:node]]);
const otherColumns=[['long','长期跟踪','long'],['frozen','冻结','pause'],['ended','已结束','done']];
const allColumns=[...columns,...otherColumns];
export const dropColumns=columns.filter(([id])=>id!=='research')
  .map(([id,title,key])=>({id,title,key,items:[]}));
const titles=new Map(allColumns.map(([,name,node])=>[node,name]));
export const nodeName=node=>titles.get(node)||mapLabels[node]?.replace(/\s+/g,' ')||'全部项目';
export function inScope(row,node){
  // Project lists show current work. Past engineering receipts stay in history.
  if(node==='unassigned')return columnKey(row)==='research';
  if(node==='done')return row.lane==='ended';
  if(node==='handoff'||node==='engineering')return row.lane===node;
  return onDiagram(row,node);
}
export const hasFilter=scope=>!!(scope.query.trim()||scope.owner);

export function searchProjects(rows,{query,owner},calendar=[]){
  const words=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const events=new Map(calendar.map(item=>[item.id,item]));
  return rows.filter(r=>{
    if(owner&&!r.people.includes(owner))return false;
    if(!words.length)return true;
    const extra=events.get(r.p.id);
    const text=[r.p.name,r.label,r.action,r.priority,pipelinePriority(r)||'未定级',r.caption,
      ...r.missing,r.warning,r.date,nodeName(r.node),...r.people,
      ...(r.p.flow?.nodes||[]).map(n=>n.title),...(r.p.planNodes||[]).map(n=>n.title),
      extra?.stage,...(extra?.events||[]).flatMap(item=>[item.title,item.label,item.owner,item.date])
    ].join(' ').toLocaleLowerCase();
    return words.every(word=>text.includes(word));
  });
}

export function boardRows(common,scope){
  const {view,node}=scope;
  const counts={all:common.length,active:0,long:0,frozen:0,ended:0};
  const rows=[];
  const buckets=new Map();
  for(const r of common){
    const kind=shelf(r);
    counts[kind]++;
    if(node?!inScope(r,node):view!=='all'&&kind!==view)continue;
    rows.push(r);
    const key=columnKey(r);
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push(r);
  }
  // Only matching cards use space while searching. Do not hide results behind empty lanes.
  if(hasFilter(scope)||node||!rows.length)return {counts,rows:rows.sort(pipelineSort),columns:null};
  const list=view==='all'?allColumns:view==='active'?columns:otherColumns.filter(([id])=>id===view);
  return {counts,rows,columns:list.filter(([id])=>id!=='research'||buckets.has(id))
    .map(([id,title,key])=>({id,title,key,items:(buckets.get(id)||[]).sort(pipelineSort)}))};
}
