// Stable IDs, never array offsets, identify an edited entity. An absent field
// is distinct from null. Operations carry the post-edit value as a precondition.
const names={projects:'项目',instances:'卡片位置',frames:'分组',relations:'项目关系',customSections:'栏目',materials:'材料',tags:'标签',planNodes:'计划',canvasItems:'画板元素',quickBoards:'看板',comments:'记录',description:'问题陈述',priority:'优先级',name:'名称',lifecycle:'项目状态',result:'成果',tagIds:'标签',detailLayout:'栏目布局',flow:'项目流程',x:'位置',y:'位置',status:'状态'};
const recoverable=new Set(['projects','instances','frames','relations','customSections','materials','tags','planNodes','canvasItems','quickBoards','comments']);
const lists=new Set(['members','projectIds','tagIds','order','hidden','instanceIds']);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const id=v=>object(v)?v.id:v;
const unsafe=k=>['__proto__','prototype','constructor'].includes(k);
const same=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b);
const keyed=a=>a.every(v=>typeof id(v)==='string'&&id(v))&&new Set(a.map(id)).size===a.length;
const has=(o,k)=>Object.hasOwn(o,k)?o[k]:undefined;
export function boardChanges(before,after){
  const ops=[];
  function walk(a,b,path){
    const key=path.at(-1);
    if(a===b||key==='lifecycleHistory'||key==='deliveryEvents'||(path.length===1&&key==='view'))return;
    if(object(a)&&object(b)){
      for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
        if(!unsafe(k))walk(has(a,k),has(b,k),[...path,k]);
      }
      return;
    }
    if(Array.isArray(a)&&Array.isArray(b)&&keyed(a)&&keyed(b)&&(lists.has(key)||[...a,...b].every(object))){
      const left=new Map(a.map(v=>[id(v),v])),right=new Map(b.map(v=>[id(v),v]));
      const oldOrder=a.map(id).filter(k=>right.has(k)),newOrder=b.map(id).filter(k=>left.has(k));
      if(!same(oldOrder,newOrder))ops.push({path,type:'order',before:oldOrder,after:newOrder});
      for(const [k,item] of left){
        if(right.has(k))walk(item,right.get(k),[...path,{id:k}]);
        else ops.push({path,type:'remove',item,position:a.map(id).indexOf(k),collection:key});
      }
      for(const [k,item] of right)if(!left.has(k))ops.push({path,type:'insert',item,collection:key});
      return;
    }
    if(!same(a,b))ops.push({path,type:'field',before:a,after:b});
  }
  walk(before,after,[]);
  return ops;
}
export function recycleChanges(ops){
  // Restore deleted entities, associated links and layout membership only.
  // Never rewind text, priorities or other edits coalesced into this save.
  const removed=ops.filter(x=>x.type==='remove'&&recoverable.has(x.collection));
  const ids=new Set(removed.map(x=>id(x.item)));
  return ops.filter(op=>removed.includes(op)||(op.type==='remove'&&lists.has(op.collection)&&
    (ids.has(op.item)||ids.has(String(op.item).replace(/^custom:/,'')))));
}
export function changeLabel(ops,data){
  const op=ops.find(x=>x.type==='remove'&&recoverable.has(x.collection))||ops[0];
  if(!op)return '';
  const project=op.path[0]==='projects'&&op.path[1]?.id;
  const title=data.projects?.find(p=>p.id===project)?.name;
  const field=op.path.toReversed?op.path.toReversed().find(k=>typeof k==='string'&&Object.hasOwn(names,k)):[...op.path].reverse().find(k=>typeof k==='string'&&Object.hasOwn(names,k));
  const label=names[field]||'画板内容';
  const item=op.item?.name||op.item?.title;
  return [title,({remove:'删除',insert:'新增',order:'调整',field:'修改'})[op.type]+label,item].filter(v=>typeof v==='string'&&v).join(' · ').slice(0,96);
}
function conflict(path){
  const field=[...path].reverse().find(k=>typeof k==='string'&&Object.hasOwn(names,k));
  throw Error((names[field]||'这项内容')+'已有后续修改，未覆盖当前内容。请核对后手动调整。');
}
function get(root,path){
  let value=root;
  for(const key of path){
    if(typeof key==='string'&&!unsafe(key)&&object(value))value=has(value,key);
    else if(object(key)&&Array.isArray(value))value=value.find(v=>id(v)===key.id);
    else conflict(path);
    if(value===undefined)conflict(path);
  }
  return value;
}
export function reverseChanges(current,ops) {
  const result=structuredClone(current);
  for(const op of ops){
    const {path}=op;
    if(op.type==='field'){
      const key=path.at(-1),scope=get(result,path.slice(0,-1));
      if(!object(scope)||typeof key!=='string'||unsafe(key)||!same(has(scope,key),op.after))conflict(path);
      if(op.before===undefined)delete scope[key];else scope[key]=structuredClone(op.before);
      continue;
    }
    const list=get(result,path);
    if(!Array.isArray(list))conflict(path);
    if(op.type==='order'){
      const common=new Set(op.after),newOrder=list.map(id).filter(k=>common.has(k));
      if(!same(newOrder,op.after))conflict(path);
      const items=new Map(list.map(v=>[id(v),v]));
      let pos=0;
      list.forEach((v,i)=>{if(common.has(id(v)))list[i]=items.get(op.before[pos++]);});
    }else if(op.type==='insert'){
      const pos=list.findIndex(v=>id(v)===id(op.item));
      if(pos<0||!same(list[pos],op.item))conflict(path);
      list.splice(pos,1);
    }else if(op.type==='remove'){
      if(list.some(v=>id(v)===id(op.item)))conflict(path);
      list.splice(Math.min(list.length,op.position),0,structuredClone(op.item));
    }else conflict(path);
  }
  return result;
}
