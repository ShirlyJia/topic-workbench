import {projectListAreas,projectListGroups,projectListSections,reorderProjectList,listPreferences,matchesListFilters,priorityRank,NO_PRIORITY} from './project-list-model.js';
import {displayPriority} from './presentation.js';
import {isClosedProject} from './workbench-model.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const gripIcon='<svg viewBox="0 0 16 20" aria-hidden="true"><circle cx="5" cy="4" r="1"/><circle cx="11" cy="4" r="1"/><circle cx="5" cy="10" r="1"/><circle cx="11" cy="10" r="1"/><circle cx="5" cy="16" r="1"/><circle cx="11" cy="16" r="1"/></svg>';
const grip=({id,name})=>'<button type="button" class="list-sort-grip" data-list-grip="project" data-list-id="'+esc(id)+'" aria-label="拖动排序：'+esc(name)+'" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" title="拖动调整顺序；Alt + ↑ / ↓">'+gripIcon+'</button>';
const areaOf=element=>element.closest('[data-list-area]')?.dataset.listArea||'';

export function createProjectList({root,getData,cardElement,openProject,matches,beforeChange,onFilterChange,key,notify}){
  let prefs;try{prefs=listPreferences(JSON.parse(localStorage.getItem(key)||'{}'));}catch{prefs=listPreferences();}
  const groupsRoot=root.querySelector('#projectListGroups'),areaFilter=root.querySelector('#listAreaFilters'),groupFilter=root.querySelector('#listGroupFilter'),priorityFilter=root.querySelector('#listPriorityFilter'),sort=root.querySelector('#listSort'),reverse=root.querySelector('#listSortDirection');
  let drag=null,scrollFrame=0;
  function update(change,{refresh=true}={}){
    if(beforeChange?.()===false)return false;
    const next=listPreferences({...prefs,...change});
    try{localStorage.setItem(key,JSON.stringify(next));}catch{notify('列表设置未保存，请重试');return false;}
    prefs=next;if(refresh)onFilterChange();return true;
  }
  function render(){
    const data=getData(),allGroups=projectListGroups(data,prefs),areas=projectListAreas(data,prefs,allGroups);
    const selected=areas.find(area=>area.id===prefs.areaId);
    if(prefs.areaId&&!selected)prefs.areaId='';
    const groups=selected?.id?[...selected.frameChoices]:allGroups;
    if(prefs.groupId&&!groups.some(g=>g.id===prefs.groupId)){
      // Keep a valid group filter visible even when this area has no matches.
      const currentGroup=allGroups.find(g=>g.id===prefs.groupId);
      if(currentGroup)groups.push({...currentGroup,rows:[]});
      else prefs.groupId='';
    }
    const {sections,visible,count}=projectListSections(areas,prefs,matches);
    areaFilter.hidden=!areas[0]?.id;
    if(!areaFilter.hidden){
      const activeTab=areaFilter.contains(document.activeElement)?document.activeElement.dataset.areaFilter:null;
      const tabs=sections.map(area=>{
        const pressed=area.id===prefs.areaId;
        return '<button type="button" data-area-filter="'+esc(area.id)+'" aria-pressed="'+pressed+
          '" aria-label="'+esc(area.name)+'，'+area.rows.length+' 个项目"'+
          (pressed?' title="再次点击取消筛选"':'')+'>'+esc(area.name)+'<span>'+area.rows.length+'</span></button>';
      }).join('');
      if(areaFilter.innerHTML!==tabs){
        areaFilter.innerHTML=tabs;
        [...areaFilter.children].find(button=>button.dataset.areaFilter===activeTab)?.focus({preventScroll:true});
      }
    }
    const active=(data.projects||[]).filter(p=>!isClosedProject(p));
    const options='<option value="">全部分组</option>'+groups.map(g=>'<option value="'+esc(g.id)+'">'+esc(g.name)+' · '+g.rows.length+'</option>').join('');
    if(groupFilter.innerHTML!==options)groupFilter.innerHTML=options;groupFilter.value=prefs.groupId;
    const priorities=[...new Set(active.map(displayPriority).filter(Boolean))].sort((a,b)=>(priorityRank(a)??Infinity)-(priorityRank(b)??Infinity)||a.localeCompare(b));
    if(prefs.priority&&prefs.priority!==NO_PRIORITY&&!priorities.includes(prefs.priority))priorities.push(prefs.priority);
    const priorityOptions='<option value="">全部优先级</option>'+priorities.map(p=>'<option value="'+esc(p)+'">'+esc(p)+'</option>').join('')+'<option value="'+NO_PRIORITY+'">未设置优先级</option>';
    if(priorityFilter.innerHTML!==priorityOptions)priorityFilter.innerHTML=priorityOptions;priorityFilter.value=prefs.priority;
    sort.value=prefs.sort;reverse.hidden=!['priority','delivery','name'].includes(prefs.sort);reverse.textContent=prefs.descending?'↓':'↑';reverse.setAttribute('aria-label',prefs.descending?'降序，点击改为升序':'升序，点击改为降序');reverse.title=prefs.descending?'降序':'升序';
    const focused=groupsRoot.contains(document.activeElement)&&document.activeElement.closest('[data-list-grip]');
    const focusKey=focused&&sourceFor(focused);
    const content=document.createDocumentFragment();
    for(const area of visible){
      const body=document.createElement(area.id?'section':'div');
      body.dataset.listArea=area.id;
      body.className='project-list-area';
      if(area.id){
        body.setAttribute('aria-label',area.name);
        if(visible.length>1)body.innerHTML='<h2 class="list-area-heading">'+esc(area.name)+'</h2>';
      }
      for(const {project,instance} of area.rows){
        const row=document.createElement('div');
        row.className='list-project-row';row.dataset.listProject=project.id;row.innerHTML=grip(project);
        const card=cardElement(project);
        if(instance)card.dataset.instance=instance.id;
        card.addEventListener('click',e=>{if(!e.target.closest('button,select,input,a'))openProject(project.id,instance?.id);});
        row.append(card);body.append(row);
      }
      content.append(body);
    }
    groupsRoot.replaceChildren(content);
    const total=root.querySelector('#listProjectCount');
    total.textContent=count+' 个项目';
    total.classList.toggle('sr-only',!!prefs.areaId);
    root.querySelector('#listEmpty').hidden=count>0;
    if(focusKey)restoreFocus(focusKey);
  }
  function reorder(source,target,side){
    const manual=reorderProjectList(getData(),prefs,source.area,source.id,target,side);
    if(update(manual))root.querySelector('#listOrderStatus').textContent='顺序已保存';
  }
  const sourceFor=handle=>({id:handle.dataset.listId,area:areaOf(handle)});
  const rowsFor=source=>[...groupsRoot.querySelectorAll('[data-list-project]')].filter(el=>areaOf(el)===source.area);
  const restoreFocus=source=>rowsFor(source).find(row=>row.dataset.listProject===source.id)
    ?.querySelector('[data-list-grip]')?.focus({preventScroll:true});
  const clearDrop=()=>groupsRoot.querySelectorAll('.list-drop-before,.list-drop-after').forEach(el=>el.classList.remove('list-drop-before','list-drop-after'));
  const finishDrag=()=>{
    const current=drag;drag=null;cancelAnimationFrame(scrollFrame);scrollFrame=0;clearDrop();
    root.querySelectorAll('.list-is-dragging').forEach(el=>el.classList.remove('list-is-dragging'));current?.ghost?.remove();
    if(current&&root.hasPointerCapture?.(current.pointerId))root.releasePointerCapture(current.pointerId);
  };
  function locateDrop(){
    if(!drag?.active)return;clearDrop();drag.target=null;
    const bounds=root.getBoundingClientRect();
    drag.ghost.style.left=Math.max(bounds.left+10,Math.min(drag.x+14,bounds.right-drag.ghost.offsetWidth-10))+'px';drag.ghost.style.top=Math.max(8,Math.min(drag.y+12,innerHeight-44))+'px';
    const rows=rowsFor(drag).filter(row=>row.dataset.listProject!==drag.id);
    if(!rows.length||drag.x<bounds.left||drag.x>bounds.right)return;
    const container=rows[0].closest('[data-list-area]');
    const containerBounds=container.getBoundingClientRect();
    if(drag.y<containerBounds.top||drag.y>containerBounds.bottom)return;
    const target=rows.find(row=>drag.y<row.getBoundingClientRect().top+row.offsetHeight/2)||rows.at(-1),box=target.getBoundingClientRect(),side=drag.y<box.top+box.height/2?'before':'after';
    target.classList.add('list-drop-'+side);drag.target={id:target.dataset.listProject,side};
  }
  function scrollDuringDrag(){
    if(!drag?.active)return;const bounds=root.getBoundingClientRect();
    const speed=drag.y<bounds.top+64?-Math.min(14,(bounds.top+64-drag.y)/4):drag.y>bounds.bottom-48?Math.min(14,(drag.y-bounds.bottom+48)/4):0;
    if(speed&&drag.x>=bounds.left&&drag.x<=bounds.right){root.scrollTop+=speed;locateDrop();}
    scrollFrame=requestAnimationFrame(scrollDuringDrag);
  }
  root.addEventListener('pointerdown',event=>{
    const handle=event.target.closest('[data-list-grip]');if(!handle||event.button!==0||drag||beforeChange?.()===false||!handle.isConnected)return;
    event.preventDefault();event.stopPropagation();handle.focus({preventScroll:true});
    drag={...sourceFor(handle),pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY};
    root.setPointerCapture?.(event.pointerId);
  });
  document.addEventListener('pointermove',event=>{
    if(!drag||event.pointerId!==drag.pointerId)return;drag.x=event.clientX;drag.y=event.clientY;
    if(!drag.active&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)<6)return;
    event.preventDefault();
    if(!drag.active){
      drag.active=true;const row=rowsFor(drag).find(row=>row.dataset.listProject===drag.id);row?.classList.add('list-is-dragging');
      drag.ghost=document.createElement('div');drag.ghost.className='list-drag-preview';drag.ghost.setAttribute('aria-hidden','true');drag.ghost.textContent=row?.querySelector('.card-title')?.textContent||'调整顺序';document.body.append(drag.ghost);scrollFrame=requestAnimationFrame(scrollDuringDrag);
    }
    locateDrop();
  },{passive:false});
  document.addEventListener('pointerup',event=>{
    if(!drag||event.pointerId!==drag.pointerId)return;const source=drag,target=drag.target;finishDrag();if(source.active&&target)reorder(source,target.id,target.side);
    restoreFocus(source);
  });
  document.addEventListener('pointercancel',finishDrag);root.addEventListener('lostpointercapture',()=>{if(drag)finishDrag();});window.addEventListener('blur',finishDrag);
  root.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&drag){event.preventDefault();event.stopPropagation();finishDrag();return;}
    const handle=event.target.closest('[data-list-grip]');if(!handle||!event.altKey||!['ArrowUp','ArrowDown'].includes(event.key))return;
    event.preventDefault();event.stopPropagation();const source=sourceFor(handle),rows=rowsFor(source),index=rows.findIndex(row=>row.dataset.listProject===source.id),target=rows[index+(event.key==='ArrowUp'?-1:1)];
    if(target)reorder(source,target.dataset.listProject,event.key==='ArrowUp'?'before':'after');
  });
  areaFilter.addEventListener('click',event=>{
    const button=event.target.closest('[data-area-filter]');
    if(!button)return;
    const id=button.dataset.areaFilter;
    if(update({areaId:id===prefs.areaId?'':id}))root.scrollTop=0;
  });
  groupFilter.addEventListener('change',()=>{if(!update({groupId:groupFilter.value}))groupFilter.value=prefs.groupId;});
  priorityFilter.addEventListener('change',()=>{if(!update({priority:priorityFilter.value}))priorityFilter.value=prefs.priority;});
  sort.addEventListener('change',()=>{if(!update({sort:sort.value,descending:false}))sort.value=prefs.sort;});
  reverse.addEventListener('click',()=>update({descending:!prefs.descending}));
  return {render,matches:project=>matchesListFilters(project,getData(),prefs),hasFilters:()=>!!(prefs.areaId||prefs.groupId||prefs.priority),clearFilters:()=>update({areaId:'',groupId:'',priority:''},{refresh:false}),setGroup:id=>update({areaId:'',groupId:id},{refresh:false})};
}
