import {icon} from './schedule-icons.js';
import {esc} from './stage-settings.js';
import {diagramMarkup,mapRoutes,nodeDetail,queueKeys} from './pipeline-map.js';
import {nodeName as label,inScope as inNode,columnKey,shelf,shelves} from './schedule-scope.js';
import {pipelineSort} from './pipeline-model.js';

const overviewKeys={entry:'group-inbox',choose:'group-verify',engineering:'group-engineering'};
const displayKey=key=>key==='unassigned'?'plan-rd':Object.keys(overviewKeys).find(k=>overviewKeys[k]===key)||key;
export function diagramKey(route,key){
  return route==='all'&&Object.hasOwn(overviewKeys,key)?overviewKeys[key]:key;
}
export function inRoute(row,route){
  const columns=mapRoutes[route].columns;
  return !columns||columns.includes(columnKey(row));
}
function projectBreakdown(rows){
  const counts={};
  for(const row of rows){
    const key=shelf(row);
    counts[key]=(counts[key]||0)+1;
  }
  return `<div class="pl-breakdown">${shelves.slice(1).map(([key,name])=>
    `<span>${name} <strong>${counts[key]||0}</strong></span>`).join('')}</div>`;
}
function panelTitle(name,n,extra=''){
  return `<div class="pl-panel-title"><strong>${esc(name)}</strong><span>${n}</span>${extra}</div>`;
}

export function createScheduleMap(root,scope,redraw){
  let zoom=null,fit=false,route='all',pendingFocus=false;
  const currentZoom=paper=>zoom??(paper.dataset.compact==='true' ? .95 : .9);
  let saved=null;
  function locateRoute(paper){
    paper.scrollTo({left:0,top:0});
  }
  function centerNode(paper){
    const el=paper.querySelector('[data-pl-node="'+displayKey(scope.node)+'"]');
    if(!el)return locateRoute(paper);
    const a=paper.getBoundingClientRect(),b=el.getBoundingClientRect();
    paper.scrollBy({left:b.x+b.width/2-a.x-a.width/2,top:b.y+b.height/2-a.y-a.height/2});
  }
  const resize=typeof ResizeObserver==='undefined'?null:new ResizeObserver(entries=>{
    for(const {target} of entries){
      if(!target.isConnected||!target.clientWidth||!target.clientHeight)continue;
      if(target.dataset.compact!==String(target.clientWidth<654)){
        redraw();
        continue;
      }
      if(target.dataset.restoring)delete target.dataset.restoring;
      else if(scope.node)centerNode(target);
      else locateRoute(target);
    }
  });

  function useRoute(key,node=''){
    if(!Object.hasOwn(mapRoutes,key))return;
    scope.node=node;route=key;zoom=null;fit=false;saved=null;
    pendingFocus=true;
  }
  function select(key){
    const target=displayKey(key);
    if(key&&!mapRoutes[route].nodes.includes(target)){
      const match=Object.keys(mapRoutes).find(k=>mapRoutes[k].nodes.includes(target));
      if(match){route=match;zoom=null;fit=false}
    }
    scope.node=key;pendingFocus=true;saved=null;
  }
  function leave(){
    const paper=root.querySelector('.pl-paper'),list=root.querySelector('.pl-results');
    if(paper&&list)saved={x:paper.scrollLeft,y:paper.scrollTop,left:list.scrollLeft,top:list.scrollTop};
    resize?.disconnect();
  }
  function handle(d){
    if(d.plJump){
      if(mapRoutes[route].links?.[d.plAnchor]!==d.plJump)return false;
      useRoute(d.plJump,d.plAnchor);
      redraw();
      root.querySelector('.pl-map').scrollTop=0;
      root.querySelector('.pl-paper [data-pl-node][aria-pressed=true]')?.focus({preventScroll:true});
      return true;
    }
    if(d.plRoute)useRoute(d.plRoute);
    else if(d.plZoom){
      const paper=root.querySelector('.pl-paper');
      if(d.plZoom==='fit'){fit=true;zoom=1}
      else zoom=Math.max(.5,Math.min(3,(Math.round(currentZoom(paper)*100)+(d.plZoom==='in'?20:-20))/100));
      redraw();
      if(scope.node)centerNode(paper);else locateRoute(paper);
      return true;
    }else return false;
    redraw();
    return true;
  }
  function paint(body,common,cards,menu,noMatch){
    const {node}=scope;
    const activeRoute=mapRoutes[route];
    const sorted=common.filter(r=>node?inNode(r,node):inRoute(r,route));
    sorted.sort(pipelineSort);
    if(!body.querySelector('.pl-map')){
      resize?.disconnect();
      body.innerHTML=`<div class="pl-map">
        <div class="pl-diagram">
          <div class="pl-map-bar">
           <div class="pl-route-switch" role="group" aria-label="流程分图">${Object.entries(mapRoutes).map(([key,part])=>
             `<button type="button" data-pl-route="${key}" aria-pressed="${route===key}">${part.title}</button>`).join('')}</div>
           <div class="pl-map-zoom">
           <button type="button" aria-label="缩小" data-pl-zoom="out">${icon('minus')}</button>
           <button type="button" aria-label="适合窗口" title="适合窗口" data-pl-zoom="fit">${icon('fit')}</button>
           <button type="button" aria-label="放大" data-pl-zoom="in">${icon('add')}</button></div></div>
          <div class="pl-paper"></div>
        </div><aside class="pl-map-side"></aside></div>${menu}`;
    }
    const paper=body.querySelector('.pl-paper');
    if(!paper.dataset.route){
      resize?.observe(paper);
      if(saved)paper.dataset.restoring='1';
    }
    const compact=paper.clientWidth<654;
    const changedRoute=paper.dataset.route!==route||paper.dataset.compact!==String(compact);
    if(changedRoute){
      body.querySelectorAll('[data-pl-route]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.plRoute===route)));
      paper.dataset.route=route;
      paper.dataset.compact=String(compact);
      paper.innerHTML=diagramMarkup(route,compact);
      const vb=paper.firstElementChild.viewBox.baseVal;
      paper.style.setProperty('--fit-height',100*vb.width/vb.height+'cqh');
    }
    paper.firstElementChild.classList.toggle('pl-fit',fit);
    paper.style.setProperty('--diagram-zoom',currentZoom(paper));
    paper.querySelectorAll('[data-pl-node]').forEach(el=>{
      const key=diagramKey(route,el.dataset.plNode),n=common.filter(r=>inNode(r,key)).length;
      el.dataset.focusKey=key;
      el.setAttribute('aria-pressed',String(!!node&&node!=='unassigned'&&displayKey(node)===displayKey(key)));
      el.setAttribute('aria-label',label(key)+' · '+(key==='plan-rd'?'待确认 ':'')+n+' 项');
      el.querySelector('.pl-count text').textContent=n>99?'99+':n;
      el.classList.toggle('pl-zero',n===0);
    });

    const selected=displayKey(node);
    paper.querySelectorAll('.pm-links [data-from],.pm-links [data-when]').forEach(path=>{
      const {from,to,when}=path.dataset;
      path.classList.toggle('pm-active',!!selected&&(from===selected||to===selected||!!when?.split(' ').includes(selected)));
    });
    const side=body.querySelector('.pl-map-side'),list=side.querySelector('.pl-results');
    const oldTop=list?.scrollTop||0,oldLeft=list?.scrollLeft||0;
    const detail=node==='unassigned'?'确认原卡的研发方向与计划。':nodeDetail(displayKey(node));
    const secondary=queueKeys.includes(node);
    const help=node==='watch'?(menu?'拖入卡片即可跟踪，原阶段不变。':'需要跟进的项目会显示在这里。'):
      node==='plan-rd'?'沿用原卡信息，确认后从待办移出。':'';
    const empty=secondary&&!(scope.owner||scope.query)?
      `<div class="pm-empty">${icon(node==='watch'?'watch':'plan',26)}
        <strong>${node==='watch'?'暂无待跟踪项目':'没有待确认的计划'}</strong>
        <span>${help}</span></div>`:noMatch;
    const split=node==='plan-rd'?['base','algo','research','inbox'].map((k,i)=>{
      const n=sorted.filter(r=>columnKey(r)===k).length;
      return n?['基模','算法','待定方向','立项'][i]+' '+n:'';
    }).filter(Boolean):[];
    const subtitle=route==='all'&&!node?projectBreakdown(sorted):split.length?`<div class="pm-queue-note">${split.join(' · ')}</div>`:'';
    side.dataset.focus=node;
    side.innerHTML=`<div class="pl-panel-head">${panelTitle(node?label(node):route==='all'?'全部项目':activeRoute.title,sorted.length,node?`<button type="button" data-pl-reset aria-label="取消节点选择">${icon('close')}</button>`:'')}${detail?`<p>${esc(detail)}</p>`:''}${subtitle}</div>
      <div class="pl-results">${cards(sorted,node?label(node):'')||empty}</div>`;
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
  function follow(row,zone){
    // Finish the current queue without a jump to another stage after each decision.
    if(!zone&&queueKeys.includes(scope.node))return;
    if(['p0','p1','p2','watch','plan-rd'].includes(zone))return select(zone);
    if(zone==='unwatch'&&scope.node==='watch')return;
    if(row.node==='plan-rd')return select('plan-rd');
    // A finished engineering project belongs with completed work, even if it has a receipt.
    const target=row.lane==='ended'?'done':row.node;
    if(route==='all'){
      const id=columnKey(row);
      const key={inbox:'entry',verify:'choose',frozen:'pause',ended:'done',research:'plan-rd'}[id]||id;
      select(diagramKey(route,key));
    }else select(target);
  }
  return {paint,leave,handle,select,follow,reset:()=>useRoute('all')};
}
