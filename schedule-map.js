import {icon} from './schedule-icons.js';
import {esc} from './stage-settings.js';
import {mapMarkup,mapRoutes} from './pipeline-map.js';
import {nodeName as label,inScope as inNode} from './schedule-scope.js';
import {pipelineSort} from './pipeline-model.js';

const groups={inbox:['entry'],verify:['choose','exception','explore'],engineering:['handoff','engineering']};
const nodeSet=id=>id==='unassigned'?['plan-rd']:groups[id.slice(6)]||[id];
function panelTitle(name,n,extra=''){
  return `<div class="pl-panel-title"><strong>${esc(name)}</strong><span>${n}</span>${extra}</div>`;
}

export function createScheduleMap(root,scope,redraw){
  let zoom=1,fit=false,route='all',pendingFocus=false;
  let saved=null;
  function locateRoute(paper){
    const svg=paper.firstElementChild, vb=svg.viewBox.baseVal;
    const [x,y,w,h]=mapRoutes[route].frame;
    const scale=svg.clientWidth/vb.width;
    const startAtHandoff=route==='engine'&&paper.clientWidth<svg.clientWidth*.65;
    paper.scrollTo({left:startAtHandoff?0:(x+w/2-vb.x)*scale-paper.clientWidth/2,
      top:route==='all'?0:(y+h/2-vb.y)*scale-paper.clientHeight/2});
  }
  function centerNode(paper){
    const el=paper.querySelector('[data-pl-node="'+nodeSet(scope.node)[0]+'"]');
    if(!el)return locateRoute(paper);
    const a=paper.getBoundingClientRect(),b=el.getBoundingClientRect();
    paper.scrollBy({left:b.x+b.width/2-a.x-a.width/2,top:b.y+b.height/2-a.y-a.height/2});
  }
  const resize=typeof ResizeObserver==='undefined'?null:new ResizeObserver(entries=>{
    for(const {target} of entries){
      if(!target.isConnected||!target.clientWidth||!target.clientHeight)continue;
      if(target.dataset.restoring)delete target.dataset.restoring;
      else if(scope.node)centerNode(target);
      else locateRoute(target);
    }
  });

  function useRoute(key){
    if(!Object.hasOwn(mapRoutes,key))return;
    scope.node='';route=key;zoom=1;fit=false;saved=null;
    pendingFocus=true;
  }
  function select(key){
    const primary={'group-inbox':'rank','unassigned':'foundation','group-verify':'routes','group-engineering':'engine'};
    const name=primary[key]||Object.keys(mapRoutes).find(k=>mapRoutes[k].nodes?.includes(key));
    if(name&&route!=='all'&&route!==name){route=name;zoom=1;fit=false}
    scope.node=key;pendingFocus=true;saved=null;
  }
  function leave(){
    const paper=root.querySelector('.pl-paper'),list=root.querySelector('.pl-results');
    if(paper&&list)saved={x:paper.scrollLeft,y:paper.scrollTop,left:list.scrollLeft,top:list.scrollTop};
    resize?.disconnect();
  }
  function handle(d){
    if(d.plRoute)useRoute(d.plRoute);
    else if(d.plZoom){
      if(d.plZoom==='fit'){fit=true;zoom=1}
      else zoom=Math.max(.5,Math.min(3,(Math.round(zoom*10)+(d.plZoom==='in'?2:-2))/10));
      redraw();
      const paper=root.querySelector('.pl-paper');
      if(scope.node)centerNode(paper);else locateRoute(paper);
      return true;
    }else return false;
    redraw();
    return true;
  }
  function paint(body,common,cards,menu,noMatch){
    const {node}=scope;
    const activeRoute=mapRoutes[route];
    const sorted=common.filter(r=>node?inNode(r,node):!activeRoute.nodes||activeRoute.nodes.some(k=>inNode(r,k)));
    sorted.sort(pipelineSort);
    if(!body.querySelector('.pl-map')){
      resize?.disconnect();
      body.innerHTML=`<div class="pl-map">
        <div class="pl-diagram">
          <div class="pl-map-bar">
           <div class="pl-route-switch" role="group" aria-label="突出显示路线">${Object.entries(mapRoutes).map(([key,part])=>
             `<button type="button" data-pl-route="${key}" aria-pressed="${route===key}">${part.title}</button>`).join('')}</div>
           <div class="pl-map-zoom">
           <button type="button" aria-label="缩小" data-pl-zoom="out">${icon('minus')}</button>
           <button type="button" aria-label="适合宽度" title="适合宽度" data-pl-zoom="fit">${icon('fit')}</button>
           <button type="button" aria-label="放大" data-pl-zoom="in">${icon('add')}</button></div></div>
          <div class="pl-paper">${mapMarkup}</div>
        </div><aside class="pl-map-side"></aside></div>${menu}`;
    }
    const paper=body.querySelector('.pl-paper');
    if(!paper.dataset.route){
      resize?.observe(paper);
      if(saved)paper.dataset.restoring='1';
    }
    const changedRoute=paper.dataset.route!==route;
    if(changedRoute){
      body.querySelectorAll('[data-pl-route]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.plRoute===route)));
      paper.dataset.route=route;
      paper.style.setProperty('--route-width',(100*paper.firstElementChild.viewBox.baseVal.width/activeRoute.frame[3])+'cqh');
      paper.querySelectorAll('.item').forEach(item=>item.classList.toggle('pl-muted-route',route!=='all'&&!item.classList.contains(route)));
    }
    paper.firstElementChild.classList.toggle('pl-fit',fit);
    paper.style.setProperty('--diagram-zoom',zoom);
    paper.querySelectorAll('[data-pl-node]').forEach(el=>{
      const key=el.dataset.plNode,n=common.filter(r=>inNode(r,key)).length;
      el.setAttribute('aria-pressed',String(nodeSet(node).includes(key)));
      el.setAttribute('aria-label',label(key)+' · '+n+' 项');
      el.querySelector('.pl-count text').textContent=n>99?'99+':n;
      el.classList.toggle('pl-zero',n===0);
    });

    const side=body.querySelector('.pl-map-side'),list=side.querySelector('.pl-results');
    const oldTop=list?.scrollTop||0,oldLeft=list?.scrollLeft||0;
    side.innerHTML=`<div class="pl-panel-head">${panelTitle(node?label(node):route==='all'?'全部项目':activeRoute.title,sorted.length,node?`<button type="button" data-pl-reset aria-label="取消节点选择">${icon('close')}</button>`:'')}</div>
      <div class="pl-results">${cards(sorted)||noMatch}</div>`;
    const results=side.querySelector('.pl-results');
    if(saved){
      paper.scrollTo(saved.x,saved.y);
      results.scrollTo(saved.left,saved.top);
      saved=null;
    }else{
      results.scrollTo(pendingFocus?0:oldLeft,pendingFocus?0:oldTop);
      if(pendingFocus&&node)centerNode(paper);
      else if(changedRoute||pendingFocus)locateRoute(paper);
    }
    pendingFocus=false;
  }
  return {paint,leave,handle,select,reset:()=>useRoute('all')};
}
