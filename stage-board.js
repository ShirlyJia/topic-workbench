import {mountStageDrag} from './pipeline-drag.js';
import {esc} from './stage-settings.js';
import {cardFlow as inspect,onDiagram as inNode} from './card-flow.js';
import {lanes,groupOf,pipelineSort,actionNames,priorities} from './pipeline-model.js';
import {mapLabels,mapMarkup,mapRoutes} from './pipeline-map.js';

const icons={
  board:'M3 4h14v12H3zM8 4v12m4-12v12',
  map:'M2 2h6v5H2zM12 13h6v5h-6zM5 7v8.5h7M8 4.5h7V13M12 10l3 3 3-3',
  calendar:'M3 5h14v12H3zM3 9h14M7 3v4m6-4v4',
  next:'M3 10h13m-5-5 5 5-5 5',
  more:'M4 9.7a.5.5 0 1 0 .01 0M10 9.7a.5.5 0 1 0 .01 0M16 9.7a.5.5 0 1 0 .01 0',
  person:'M6.6 6.5a3.4 3.4 0 1 0 6.8 0 3.4 3.4 0 1 0-6.8 0M3 17c0-7 14-7 14 0',
  add:'M10 3v14M3 10h14', close:'M5 5l10 10M5 15 15 5',
  minus:'M4 10h12', up:'M5 15 15 5M5 5h10v10',
  alert:'M10 6v5M10 14v.3M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  fit:'M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5',
  link:'M5 7v6m0 0 10-6M3 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M3 15a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0'
};
export const icon=(name,size=15)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
const views=[['active','推进中'],['long','长期'],['frozen','冻结'],['ended','已结束']];
const shelf=r=>['long','frozen','ended'].includes(r.lane)?r.lane:'active';
const groups={inbox:['entry','source','pending','plan-rd'],research:['base','algo','continue','plan-rd'],verify:['choose','exception','explore'],engineering:['handoff','engineering']};
const nodeSet=id=>id.startsWith('group-')?groups[id.slice(6)]:[id];
const label=id=>mapLabels[id]?.replace(/\s+/g,' ')||lanes.find(([key])=>id==='group-'+key)?.[1]||'全部节点';
const time=(date,today)=>!date?'':date.slice(0,4)===today.slice(0,4)?date.slice(5).replace('-','/') :date.slice(2).replaceAll('-','/');
const actionable=r=>r.algorithmCheck||r.forced||r.late||r.review||r.p.pipeline?.dispute||r.warning==='待追问';
const filters=[
  ['attention','需跟进',actionable],['draft','暂存',r=>r.draft],['owner','缺负责人',r=>r.missing.includes('负责人')],['date','缺日期',r=>r.missing.includes('日期')],
  ['base','基模',r=>r.node==='base'],['algo','算法',r=>r.node==='algo']
];
const emptyText=['登记科学问题','约定验收后开研','提交结论后验收','验收通过后交付','资料齐备后签收','工程接手后排期'];
const nodeHint={
  source:'待定级的科学问题',entry:'原卡暂未确定研发阶段',pending:'到补齐日由补充人跟进',long:'按进展更新，可拆子课题',
  p0:'负责人 · DDL · 预期结果',p1:'负责人 · 轮次 · 每轮 DDL',p2:'负责人 · 阶段日期规划',
  'plan-rd':'待明确路径或暂存中的研发项目',watch:'追交、超月复审和逾期答复',base:'训练与评测，或交算法验证',algo:'超过 1 个月无结果须转回基模',
  choose:'凭证据核验，按约定分流',continue:'复核优先级和下一轮日期',pause:'满足重启条件后恢复',exception:'管理者与双方负责人共同裁决',
  explore:'交稿或试用后带结果复验',done:'完成留结论，终止留原因',package:'算法交付人和工程对接人到位',accept:'工程确认前由算法方跟进',
  handoff:'接手须有明确记录，暂存不计签收',engineering:'含待排期、工程中和工程结束'
};
const nameOf=r=>r.p.name||'未命名项目';
function card(r,today,edit,selected=false,focus=''){
  const {p,priority,warning,date,when,main,action,draft,node,caption,round}=r,m=p.pipeline||{},id=esc(p.id);
  const level=priorities.includes(priority)?priority.toLowerCase():'';
  const rank=level?`<span class="pl-rank ${level}">${esc(priority)}${level==='p1'&&round?' · 第'+esc(round)+'轮':''}</span>`:'';
  const status=r.label||mapLabels[node];
  const receipt=focus==='handoff'&&!draft;
  const pair=node==='accept'&&m.algorithmOwner&&m.contact;
  const owners=pair?m.algorithmOwner+' → '+m.contact:receipt&&m.receiver?m.receiver:r.displayNames.join('、');
  const shown=receipt?m.received||p.scheduleHistory?.find(e=>e.outcome==='handedOff')?.date||date:date;
  const tag=receipt?'接手':when;
  const stamp=shown?`<time class="pl-date" datetime="${esc(shown)}" title="${esc(tag)} · ${esc(shown)}">${esc(tag)} ${time(shown,today)}</time>`:'';
  const archived=['frozen','ended'].includes(r.lane);
  const title=esc(nameOf(r)),danger=r.forced||r.late||node==='exception';
  const canAct=edit;
  const primary=main==='archive'?r.more.find(a=>a==='resume'||a==='requeue'):main;
  const extras=r.more.filter(a=>a!==primary);
  const captionAction=main==='archive'?actionNames[primary]:r.forced?'转回基模':main==='plan'?'确认开研':action;
  const back=extras.find(a=>['back','withdraw','missing','retest','cancel'].includes(a));
  const retry=['verify','resolve'].includes(main)&&m.used<m.limit;
  const remaining=extras.filter(a=>a!==back);
  const handle=canAct?'<span class="pl-grip" aria-hidden="true" title="拖动卡片流转"><svg height="16" width="12" viewBox="0 0 12 16" fill="currentColor"><path d="M1 1h3v3H1zM7 1h3v3H7zM1 6h3v3H1zM7 6h3v3H7zM1 11h3v3H1zM7 11h3v3H7z"/></svg></span>':'';
  return `<article class="pl-card${selected?' pl-selected':''}${danger?' pl-urgent':''}${draft?' pl-draft':''}" data-stage-card="${id}" ${canAct?'draggable="true"':''} data-project-highlight="${id}" data-node-key="${node}">
    <button type="button" data-project-open="${id}" class="pl-open" aria-label="打开原卡 · ${title}">
      <span class="pl-meta">${rank}<span class="pl-status">${draft?'拟 · ':''}${esc(status)}</span>${icon('up',13)}</span>
      <span class="pl-title" title="${title}">${title}</span>
      ${caption?`<span class="pl-caption" title="${esc(caption)}">${esc(caption)}</span>`:''}
      ${archived&&!owners&&!shown?'':`<span class="pl-people">${owners||!archived?icon('person',14):''}<span class="${owners?'':'pl-unknown'}" title="${esc(owners)}">${esc(owners||(!archived?'待定负责人':''))}</span>${stamp}</span>`}
      ${warning?`<span class="pl-warning">${icon('alert',13)}<span>${esc(warning)}</span></span>`:''}
    </button>
    ${canAct?`<div class="pl-foot">
      ${handle}
      ${back||retry?`<button type="button" data-pl-act="${back||main}" ${retry?'data-decision="retry"':''} data-pid="${id}" class="pl-back" title="${back?actionNames[back]:'退回研发补验'}">${back==='withdraw'?'撤回':back==='back'?'回基模':back==='missing'?'补件':back==='cancel'?'撤排期':'退回'}</button>`:''}
      ${primary?`<button type="button" data-pl-act="${primary}" data-pid="${id}">${esc(captionAction)} ${icon('next',14)}</button>`:''}
      ${remaining.length?`<button type="button" class="pl-more" data-pl-more="${id}" aria-label="更多操作 · ${title}" aria-haspopup="true">${icon('more',18)}</button>`:''}
    </div>`:''}
  </article>`;
}

function panelTitle(name,n,extra=''){
  return `<div class="pl-panel-title"><strong>${esc(name)}</strong><span>${n}</span>${extra}</div>`;
}
export function createStageBoard(root,api){
  let restore=null,lastCriteria='',view='active',filter='',owner='',node='',focusPid='',zoom=1,fit=false,all=[],mode='board',position=[0,0],pendingFocus=false;
  let route='all';
  function locateRoute(paper){
    const svg=paper.firstElementChild, vb=svg.viewBox.baseVal;
    const [x,y,w,h]=mapRoutes[route].frame;
    const scale=svg.clientWidth/vb.width;
    const startAtHandoff=route==='engine'&&paper.clientWidth<svg.clientWidth*.65;
    paper.scrollTo({left:startAtHandoff?0:(x+w/2-vb.x)*scale-paper.clientWidth/2,
      top:route==='all'?0:(y+h/2-vb.y)*scale-paper.clientHeight/2});
  }
  function centerNode(paper){
    const el=paper.querySelector('[data-pl-node="'+nodeSet(node)[0]+'"]');
    if(!el)return locateRoute(paper);
    const a=paper.getBoundingClientRect(),b=el.getBoundingClientRect();
    paper.scrollBy({left:b.x+b.width/2-a.x-a.width/2,top:b.y+b.height/2-a.y-a.height/2});
  }
  const resize=typeof ResizeObserver==='undefined'?null:new ResizeObserver(entries=>{
    for(const {target} of entries)if(target.isConnected&&target.clientWidth&&target.clientHeight)
      node?centerNode(target):locateRoute(target);
  });
  function useRoute(key){
    if(!Object.hasOwn(mapRoutes,key))return;
    resetNode();route=key;zoom=1;fit=false;
    api.redraw();
    root.querySelector('.pl-map-side .pl-results')?.scrollTo(0,0);
    const paper=root.querySelector('.pl-paper');
    if(paper)locateRoute(paper);
  }
  const closeMenu=()=>{const menu=root.querySelector('.pl-menu');if(menu?.matches(':popover-open'))menu.hidePopover()};
  const resetNode=()=>{node='';focusPid='';filter='';pendingFocus=false};
  const button=(attr,key,name,n,on)=>`<button type="button" data-pl-${attr}="${key}" aria-pressed="${on}">${name}<span>${n}</span></button>`;
  const showList=()=>{
    if(!node)return;
    filter='';focusPid='';view='active';position=[0,0];api.showMode('board');
  };
  const jump=(key,pid='')=>{
    const primary={'group-inbox':'rank','group-research':'foundation','group-verify':'routes','group-engineering':'engine'};
    const routeKey=primary[key]||Object.keys(mapRoutes).find(k=>mapRoutes[k].nodes?.includes(key));
    if(routeKey&&key!==node){route=routeKey;zoom=1;fit=false}
    node=key;focusPid=pid;pendingFocus=true;
    if(mode==='map')api.redraw();else api.showMode('map');
  };
  const selectNode=k=>{
    if(k&&route!=='all'&&root.querySelector('[data-pl-node="'+k+'"]')?.classList.contains('pl-muted-route')){
      route=Object.keys(mapRoutes).find(key=>mapRoutes[key].nodes?.includes(k))||'all';
    }
    node=k;focusPid='';pendingFocus=false;
    api.redraw();
    root.querySelector('.pl-map-side .pl-results')?.scrollTo(0,0);
  };
  function paint(query,projects,today,nextMode='board'){
    cancelDrag();
    const state=api.getState(),edit=api.canMaintain(),body=root.querySelector('.sb-body');
    if(!body)return;
    mode=nextMode;
    all=projects;
    const names=[...new Set(all.flatMap(r=>r.people))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
    if(!names.includes(owner))owner='';
    const search=query.trim().toLocaleLowerCase().split(/\s+/);
    const common=all.filter(r=>{
      if(owner&&!r.people.includes(owner))return false;
      const text=[nameOf(r),r.label,r.action,r.priority,r.caption, ...r.missing,r.warning,label(r.node),...r.people,...(r.p.flow?.nodes||[]).map(n=>n.title),...(r.p.planNodes||[]).map(n=>n.title)].join(' ').toLocaleLowerCase();
      return search.every(k=>text.includes(k));
    });
    const toolbar=root.querySelector('.pl-tools');
    toolbar.innerHTML=`<select data-pl-owner aria-label="筛选负责人"><option value="">全部负责人</option>${names.map(n=>`<option value="${esc(n)}" ${owner===n?'selected':''}>${esc(n)}</option>`).join('')}</select>${edit?`<button type="button" data-pl-new>${icon('add')}新建卡片</button>`:''}`;
    const menu='<div class="sb-popup pl-menu" popover="auto"></div>';
    const cards=rows=>rows.map(r=>card(r,today,edit,focusPid===r.p.id,node)).join('');
    const noMatch=`<div class="pl-none">${query||owner||filter?'没有匹配的项目':'暂无项目'}${query||owner||filter?'<button type="button" data-pl-clear>清除筛选</button>':''}</div>`;
    if(mode==='map'){
      const activeRoute=mapRoutes[route];
      const sorted=common.filter(r=>node?inNode(r,node):!activeRoute.nodes||activeRoute.nodes.some(k=>inNode(r,k)));
      sorted.sort((a,b)=>Number(b.p.id===focusPid)-Number(a.p.id===focusPid)||Number(b.forced)-Number(a.forced)||Number(b.late)-Number(a.late));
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
      if(!paper.dataset.route)resize?.observe(paper);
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
      const draftCount=sorted.filter(r=>r.draft).length;
      const side=body.querySelector('.pl-map-side'),oldTop=side.querySelector('.pl-results')?.scrollTop||0;
      side.innerHTML=`<div class="pl-panel-head">${panelTitle(node?label(node):route==='all'?'全部项目':activeRoute.title,sorted.length,node?`<button type="button" data-pl-reset aria-label="取消节点选择">${icon('close')}</button>`:'')}
        <div class="pl-context">${draftCount?'含 '+draftCount+' 项暂存 · ':''}${node?nodeHint[node]||lanes.find(([id])=>'group-'+id===node)?.[2]:'点节点筛选，点卡片查看原项目'}</div>
        ${node&&sorted.length?`<button type="button" class="pl-listlink" data-pl-list>在看板查看 ${icon('next')}</button>`:''}</div>
        <div class="pl-results">${cards(sorted)||noMatch}</div>`;
      side.querySelector('.pl-results').scrollTop=pendingFocus?0:oldTop;
      if(changedRoute&&!pendingFocus)locateRoute(paper);
      if(pendingFocus&&node)centerNode(paper);
      pendingFocus=false;
      return;
    }
    resize?.disconnect();
    const old=body.querySelector('.sb-scroll');
    if(old)position=[old.scrollLeft,old.scrollTop];
    if(restore&&!state.detail){position=restore;restore=null;}
    const criteria=JSON.stringify([query,owner]);
    if(criteria!==lastCriteria){
      lastCriteria=criteria;
      if((query||owner)&&common.length&&!common.some(r=>shelf(r)===view))view=shelf(common[0]);
      if(!query&&!owner)view='active';
    }
    const current=common.filter(r=>shelf(r)===view);
    const predicate=filters.find(f=>f[0]===filter)?.[2];
    const rows=node?common.filter(r=>inNode(r,node)):current.filter(r=>!predicate||predicate(r));
    const tabs=views.map(([id,title])=>button('view',id,title,common.filter(r=>shelf(r)===id).length,!node&&id===view)).join('');
    const options=filters.map(([k,t,f])=>button('filter',k,t,current.filter(f).length,filter===k)).join('');
    const extra=node?`<div class="pl-crumb"><button type="button" data-pl-jump="${node}">${icon('map')}${label(node)} · ${rows.length}</button><button type="button" data-pl-reset aria-label="取消节点筛选">${icon('close')}</button></div>`:view==='active'?`<div class="pl-focus">${options}</div>`:'';
    const single=!!node||view!=='active'||!rows.length;
    const columns=single?'':lanes.map(([id,title,sub,key],i)=>{
      const lane=rows.filter(r=>groupOf(r)===id).sort(pipelineSort);
      const proposed=lane.filter(r=>r.draft).length;
      const branches=[['base','基模研发'],['algo','算法研发']];
      const both=id==='research'&&(edit||branches.every(([k])=>lane.some(r=>r.node===k)));
      const caption=proposed?'暂存 '+proposed+' 项':sub;
      const split=both?'<div class="pl-branches">'+branches.map(([k,t])=>{
        const subset=lane.filter(r=>r.node===k);
        return '<div class="pl-branch" data-pl-drop="'+k+'"><button class="pl-branch-name" data-pl-jump="'+k+'">'+t+' <b>'+subset.length+'</b></button>'+cards(subset)+'</div>';
      }).join('')+'</div>'+cards(lane.filter(r=>!['base','algo'].includes(r.node))):'';
      return `<section data-pl-drop="${id}" class="pl-lane pl-${id}${both?' has-branches':''}${lane.length?'':' is-empty'}" aria-label="${title}">
        <header><button type="button" data-pl-jump="${groups[id]?'group-'+id:key}" title="定位流程图 · ${title}">
          <em>0${i+1}</em><strong>${title}</strong><span>${lane.length}</span>${i<5?icon('next',16):''}
        </button>${!both&&lane.length?'<div>'+caption+'</div>':''}</header>
        ${split||cards(lane)||(query||filter||owner?'<div class="pl-blank">无匹配</div>':`<div class="pl-blank">${emptyText[i]}</div>`)}
      </section>`;
    }).join('');
    body.innerHTML=`<div class="pl-nav"><div class="pl-views">${tabs}</div>${extra}</div>
      <div class="sb-scroll pl-scroll">${single?rows.length?'<div class="pl-shelf">'+cards(rows.sort(pipelineSort))+'</div>':noMatch:'<div class="pl-grid">'+columns+'</div>'}</div>${menu}`;
    const pane=body.querySelector('.pl-scroll');
    pane.scrollTo(...position);
    pane.addEventListener('scroll',closeMenu,{passive:true});
  }
  function repaint(){
    restore=null;position=[0,0];
    root.querySelector('.pl-scroll')?.scrollTo(0,0);
    api.redraw();
  }
  root.addEventListener('change',e=>{
    if(e.target.matches('[data-pl-owner]')){owner=e.target.value;repaint()}
  });
  root.addEventListener('keydown',e=>{
    const target=e.target.closest('[data-pl-node]');
    if(target&&['Enter',' '].includes(e.key)){e.preventDefault();selectNode(node===target.dataset.plNode?'':target.dataset.plNode)}
  });
  root.addEventListener('click',e=>{
    const target=e.target.closest('[data-pl-node],button');
    if(target?.matches('[data-project-open]')){
      const pane=root.querySelector('.pl-scroll');
      if(pane&&!api.getState().detail)restore=[pane.scrollLeft,pane.scrollTop];
      return;
    }
    if(!target||!target.closest('.is-stages'))return;
    const d=target.dataset;
    if(d.plRoute)return useRoute(d.plRoute);
    if(d.plNode)return selectNode(node===d.plNode?'':d.plNode);
    if(d.plView){resetNode();view=d.plView;return repaint()}
    if(d.plFilter){filter=filter===d.plFilter?'':d.plFilter;return repaint()}
    if(d.plJump)return jump(d.plJump,target.closest('[data-stage-card]')?.dataset.stageCard);
    if('plList' in d)return showList();
    if('plReset' in d){resetNode();return repaint()}
    if('plClear' in d){filter='';owner='';const input=root.querySelector('.sc-search input');input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));return}
    if(d.plZoom){
      if(d.plZoom==='fit'){fit=true;zoom=1}
      else zoom=Math.max(.5,Math.min(3,(Math.round(zoom*10)+(d.plZoom==='in'?2:-2))/10));
      pendingFocus=!!node;api.redraw();
      if(!node)locateRoute(root.querySelector('.pl-paper'));
      return;
    }
    if('plNew' in d)return api.newCard();
    if(d.plMore){
      const r=all.find(row=>row.p.id===d.plMore),menu=root.querySelector('.pl-menu');
      if(!r||!menu)return;
      const shortcut=r.main==='archive'?r.more.find(a=>['resume','requeue'].includes(a)):r.more.find(a=>['back','withdraw','missing','retest','cancel'].includes(a));
      menu.innerHTML=r.more.filter(k=>k!==shortcut).map(key=>`<button type="button" data-pl-act="${key}" data-pid="${esc(r.p.id)}">${actionNames[key]}</button>`).join('');
      menu.showPopover();
      const rect=target.getBoundingClientRect();
      menu.style.left=Math.max(6,Math.min(innerWidth-menu.offsetWidth-6,rect.right-menu.offsetWidth))+'px';
      menu.style.top=Math.max(6,rect.bottom+menu.offsetHeight+12>innerHeight?rect.top-menu.offsetHeight-4:rect.bottom+4)+'px';
      menu.querySelector('button')?.focus({preventScroll:true});
      return;
    }
    if(d.plAct)requestMove(d.pid,{action:d.plAct,...(d.decision?{decision:d.decision}:{})});
  });
  function requestMove(pid,intent){
    closeMenu();
    if(!api.canMaintain())return;
    api.changeStage(pid,intent.action,(p,created)=>{
      const next=inspect(p,api.getState().scheduleStages);
      if(mode==='map'){
        owner='';
        const search=root.querySelector('.sc-search input');
        if(search?.value){search.value='';search.dispatchEvent(new Event('input',{bubbles:true}))}
        return jump(next.node,p.id);
      }
      const query=root.querySelector('.sc-search input');
      if(created||!root.querySelector('[data-stage-card="'+CSS.escape(p.id)+'"]')){
        owner='';resetNode();view=shelf(next);lastCriteria=JSON.stringify(['','']);
        if(query?.value){query.value='';query.dispatchEvent(new Event('input',{bubbles:true}))}
        else api.redraw();
      }
      const moved=root.querySelector('[data-stage-card="'+CSS.escape(p.id)+'"]');
      if(!moved)return;
      moved.scrollIntoView({block:'nearest',inline:'nearest'});
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)moved.animate([{boxShadow:'inset 0 0 0 2px #35826a',background:'#e4f4ef'},{background:'#fff'}],{duration:1450});
    },'',intent);
  }
  const cancelDrag=mountStageDrag(root,api,requestMove);
  return {paint,resetNode};
}
