import {isClosedProject} from './workbench-model.js';
import {displayPriority} from './presentation.js';
import {deliveryState} from './delivery-model.js';
import {attentionAreaNames,canvasAttentionAreas} from './canvas-attention-areas.js';
import {enclosedFrameIds} from './canvas-gesture.js';

export const UNGROUPED = '__ungrouped__';
export const NO_PRIORITY = '__no_priority__';
const ids = value => Array.isArray(value) ? [...new Set(value.filter(id=>typeof id==='string'))] : [];
const orders = value => Object.fromEntries(Object.entries(value||{}).map(([id,order])=>[id,ids(order)]));
const position = (a,b) => (a.y||0)-(b.y||0)||(a.x||0)-(b.x||0);
const rankBy = order => new Map(order.map((id,index)=>[id,index]));
export function listPreferences(value={}) {
  const input=value&&typeof value==='object'?value:{};
  return {areaId:typeof input.areaId==='string'?input.areaId:'',groupId:typeof input.groupId==='string'?input.groupId:'',priority:typeof input.priority==='string'?input.priority:'',
    sort:['canvas','manual','priority','delivery','name'].includes(input.sort)?input.sort:'canvas',descending:input.descending===true,
    groupOrder:ids(input.groupOrder),projectOrder:orders(input.projectOrder),areaOrder:orders(input.areaOrder)};
}
export function priorityRank(value) {
  const priority=displayPriority({priority:value});
  return !priority?null:/^P\d+$/i.test(priority)?Number(priority.slice(1)):priority==='长期'?1000:2000;
}
export function committedDate(project) {
  return (project.planNodes||[]).map(node=>deliveryState(project,node)).filter(state=>['overdue','due','scheduled'].includes(state.kind)&&state.date).map(state=>state.date).sort()[0]||null;
}
function compareOptional(a,b,descending) {
  if(a===null)return b===null?0:1;
  if(b===null)return -1;
  const result=typeof a==='number'?a-b:a.localeCompare(b,'zh-CN',{numeric:true});
  return descending?-result:result;
}
/** Frame membership stays live. Repeated placements collapse only within a group. */
export function projectListGroups(data,options={}) {
  const prefs=listPreferences(options),projects=(data.projects||[]).filter(p=>!isClosedProject(p)),byId=new Map(projects.map(p=>[p.id,p]));
  const placements=new Map((data.instances||[]).map(i=>[i.id,i])),assigned=new Set();
  const groups=[...(data.frames||[])].sort(position).map(frame=>{
    const members=(frame.members||[]).map(id=>placements.get(id)).filter(i=>i&&byId.has(i.pid)).sort(position),seen=new Set();
    const rows=members.filter(i=>{if(seen.has(i.pid))return false;seen.add(i.pid);assigned.add(i.pid);return true;}).map(i=>({project:byId.get(i.pid),instance:i}));
    return {id:frame.id,name:frame.name,color:frame.color||'#8c8981',frame,rows};
  });
  const loose=projects.filter(p=>!assigned.has(p.id)).map(project=>({project,instance:(data.instances||[]).filter(i=>i.pid===project.id).sort(position)[0]||null}));
  if(loose.length)groups.push({id:UNGROUPED,name:'未分组',color:'#a6a39a',rows:loose});
  if(prefs.sort==='manual'){
    const ranks=rankBy(prefs.groupOrder);
    groups.sort((a,b)=>a.id===UNGROUPED?1:b.id===UNGROUPED?-1:(ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity));
    // Preserve saved group and project ordering as the initial flat order.
    for(const group of groups){
      const order=rankBy(prefs.projectOrder[group.id]||[]);
      group.rows.sort((a,b)=>(order.get(a.project.id)??Infinity)-(order.get(b.project.id)??Infinity));
    }
  }
  return groups;
}
function listFramesWithDirectMembers(frames) {
  return frames.map(frame=>{
    const enclosed=new Set(enclosedFrameIds(frames,frame));
    const nested=frames.filter(child=>enclosed.has(child.id)&&(child.w<frame.w||child.h<frame.h));
    if(!nested.length)return frame;
    const members=new Set(nested.flatMap(child=>child.members||[]));
    return {...frame,members:(frame.members||[]).filter(member=>!members.has(member))};
  });
}

export function projectListAreas(data,options,groups=projectListGroups(data,options)) {
  const attention=canvasAttentionAreas(data);
  if(!attention.ids.length)return [{id:'',groups}];
  const placements=data.instances||[];
  const assigned=new Set(placements.map(instance=>instance.pid));
  const areaPlacements=new Map([...attention.ids,'other'].map(id=>[id,[]]));
  for(const placement of placements)areaPlacements.get(attention.locate(placement)).push(placement);
  const sections=[...attention.ids,'other'].map(id=>{
    const instances=areaPlacements.get(id),instanceIds=new Set(instances.map(instance=>instance.id));
    const projectIds=new Set(instances.map(instance=>instance.pid));
    const projects=(data.projects||[]).filter(project=>projectIds.has(project.id)||(id==='other'&&!assigned.has(project.id)));
    const frames=(data.frames||[]).filter(frame=>(frame.members||[]).some(member=>instanceIds.has(member)));
    const scope={projects,instances,frames};
    const frameChoices=projectListGroups(scope,options).filter(group=>group.rows.length);
    const areaGroups=options?.groupId?frameChoices:projectListGroups({...scope,frames:listFramesWithDirectMembers(frames)},options).filter(group=>group.rows.length);
    return {id,name:attentionAreaNames[id],groups:areaGroups,frameChoices};
  });
  return sections.filter(area=>area.id!=='other'||area.groups.length);
}

// Frames remain filter choices. Each project has one visible row per area,
// linked to the placement inside the selected frame when one is specified.
export function projectListRows(area,prefs){
  const byId=new Map();
  for(const group of area.groups){
    if(prefs.groupId&&group.id!==prefs.groupId)continue;
    for(const row of group.rows)if(!byId.has(row.project.id))byId.set(row.project.id,row);
  }
  const rows=[...byId.values()];
  if(prefs.sort==='manual'){
    const order=rankBy(prefs.areaOrder?.[area.id]||[]);
    rows.sort((a,b)=>(order.get(a.project.id)??Infinity)-(order.get(b.project.id)??Infinity));
  }else if(['priority','delivery','name'].includes(prefs.sort)){
    const value=p=>prefs.sort==='priority'?priorityRank(p.priority):prefs.sort==='delivery'?committedDate(p):p.name||null;
    const values=new Map(rows.map(({project})=>[project.id,value(project)]));
    rows.sort((a,b)=>compareOptional(values.get(a.project.id),values.get(b.project.id),prefs.descending));
  }
  return rows;
}

export function reorderProjectList(data,prefs,areaId,id,target,side){
  // Include filtered-out projects when switching from the current sort to manual.
  const all={...prefs,groupId:''},areaOrder={...prefs.areaOrder};
  for(const area of projectListAreas(data,all)){
    const order=projectListRows(area,all).map(row=>row.project.id);
    areaOrder[area.id]=area.id===areaId?moveListId(order,id,target,side):order;
  }
  return {sort:'manual',descending:false,areaOrder};
}

function matchesPriority(project,prefs) {
  if(!prefs.priority)return true;
  const priority=displayPriority(project);
  return prefs.priority===NO_PRIORITY?!priority:priority===prefs.priority;
}

// Count each area before narrowing the view to the selected one. A project can
// have a separate placement in several areas but contributes once to the total.
export function projectListSections(areas,prefs,matchesContent){
  const sections=areas.map(area=>{
    const rows=projectListRows(area,prefs).filter(({project})=>matchesPriority(project,prefs)&&matchesContent(project));
    return {id:area.id,name:area.name,rows};
  });
  const visible=sections.filter(area=>area.rows.length&&(!prefs.areaId||prefs.areaId===area.id));
  const count=new Set(visible.flatMap(area=>area.rows.map(row=>row.project.id))).size;
  return {sections,visible,count};
}

export function matchesListFilters(project,data,prefs) {
  if(!matchesPriority(project,prefs))return false;
  if(!prefs.groupId&&!prefs.areaId)return true;
  let instances=(data.instances||[]).filter(i=>i.pid===project.id);
  if(prefs.areaId){
    const areas=canvasAttentionAreas(data);
    if(areas.ids.includes(prefs.areaId)||(areas.ids.length&&prefs.areaId==='other')){
      if(instances.length){
        instances=instances.filter(instance=>areas.locate(instance)===prefs.areaId);
        if(!instances.length)return false;
      }else if(prefs.areaId!=='other')return false;
    }
  }
  if(!prefs.groupId)return true;
  const placements=new Set(instances.map(instance=>instance.id));
  if(prefs.groupId===UNGROUPED)return !(data.frames||[]).some(f=>(f.members||[]).some(id=>placements.has(id)));
  const frame=(data.frames||[]).find(f=>f.id===prefs.groupId);
  return !frame||(frame.members||[]).some(id=>placements.has(id));
}
/** Reorder the full sequence so filtered-out projects are never lost. */
export function moveListId(order,id,target,side='before') {
  if(id===target||!order.includes(id)||!order.includes(target))return [...order];
  const next=order.filter(value=>value!==id);next.splice(next.indexOf(target)+(side==='after'?1:0),0,id);return next;
}
