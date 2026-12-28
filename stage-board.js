import {quickTransfer} from './pipeline-quick.js';
import {planIntent} from './pipeline-editor.js';
import {boardDestinations} from './board-move.js';
import {mountStageDrag} from './pipeline-drag.js';
import {esc} from './stage-settings.js';
import {cardFlow as inspect,primaryAction,watchReason} from './card-flow.js';
import {pipelinePriority,priorityKey,actionNames,cardPriorities,canRetry,inspect as workflow} from './pipeline-model.js';
import {mapLabels} from './pipeline-map.js';
import {priorityLabel,priorityHint} from './project-priorities.js';
import {icon} from './schedule-icons.js';
import {createScheduleMap} from './schedule-map.js';
import {scheduleCardContent} from './schedule-card-content.js';
import {transferred} from './schedule-stages.js';
import {scheduleFields,openScheduleField} from './schedule-fields.js';
import {boardShelves,shelf,onBoard,boardRows,hasFilter,dropColumns,engineeringSteps} from './schedule-scope.js';

const time=(date,today)=>!date?'':date.slice(0,4)===today.slice(0,4)?date.slice(5).replace('-','/') :date.slice(2).replaceAll('-','/');
const nameOf=r=>r.p.name||'未命名项目';
// The two management queues reuse the original record and transition editor.
export function confirmationFields(row,state,today){
  const r=workflow(row.p,state.scheduleStages,today),{key}=primaryAction(row);
  if(!['plan','next','retry'].includes(key))return [];
  const intent=key==='plan'?planIntent(r,state.scheduleStages,{action:key},row):{action:key};
  const {fields,values}=quickTransfer(state,r,intent,{},today);
  const names={owner:'负责人',track:'研发方向',algorithmStart:'算法开始日',start:'研发开始日',ddl:'预计完成日期',round:'轮次',planId:'本轮计划'};
  return fields.filter(f=>!values[f.key]).map(f=>names[f.key]||f.label);
}
function managementTask(row,focus,state,today){
  if(focus!=='plan-rd'&&focus!=='watch')return '';
  const id=esc(row.p.id);
  let reason='',button='',full='';
  if(focus==='watch'){
    reason=watchReason(row);
    const overdue=row.overduePlans?.[0];
    if(overdue?.id)button=`<button type="button" data-delivery-open="${id}" data-node-id="${esc(overdue.id)}">查看计划${icon('next',13)}</button>`;
  }else{
    const fields=confirmationFields(row,state,today);
    full=fields.join('、');
    reason=fields.length>2?fields.slice(0,2).join('、')+'等 '+fields.length+' 项':full;
  }
  return reason||button?`<div class="pm-task"><span title="${esc(full||reason)}">${esc(reason)}</span>${button}</div>`:'';
}
function card(r,today,edit,focus,column,state){
  const {p,draft,node,round}=r,m=p.pipeline||{},id=esc(p.id);
  const {summary,supplement,owner:person,ownerHint,date,when,duration,warning,label}=scheduleCardContent(r,today);
  const title=esc(nameOf(r)),priority=pipelinePriority(r),value=priority||'未定级';
  const picker=edit?`<select data-pl-priority="${id}" aria-label="调整优先级 · ${title}">
    ${priority?'':'<option value="" selected disabled>未定级</option>'}
    ${cardPriorities.map(q=>`<option value="${q}" ${q===priority?'selected':''}>${priorityLabel(q)}</option>`).join('')}
  </select>`:'';
  const rank=`<span class="pl-rank ${priorityKey(priority)||'unset'}" title="${priorityHint(priority)}">${value}${picker}</span>`;
  const status=label||mapLabels[node]||'';
  const same=column&&(column===status||column==='立项定级'&&node==='source'||column==='冻结'&&node==='pause'||
    column==='长期跟踪'&&node==='long'||column==='待工程接手'&&status==='待签收');
  const receipt=focus==='handoff'&&transferred(p);
  const owners=receipt?m.receiver||person:person;
  const shown=receipt?m.received||p.scheduleHistory?.findLast(e=>e.outcome==='handedOff')?.date:date;
  const tag=receipt?'接手':when;
  const fields=edit&&!receipt?scheduleFields(r):{};
  // Historical and role-specific values must never open an unrelated field.
  if(ownerHint)fields.owner=null;
  if(date!==r.date||when!==r.when)fields.date=null;
  const field=(key,html,tip)=>{
    const label=fields[key]?.label,cls='pl-'+key;
    return label?`<button type="button" data-pl-field="${key}" class="${cls}" title="${esc(label+' · '+tip)}" aria-label="${esc(label+' · '+tip+' · '+nameOf(r))}">${html}</button>`:
      `<span class="${cls}" title="${esc(tip)}">${html}</span>`;
  };
  const stamp=shown?field('date',`<time datetime="${esc(shown)}">${tag?`<span>${esc(tag)}</span>`:''}${esc(time(shown,today))}</time>`,[tag,shown].filter(Boolean).join(' ')):'';
  const archived=['frozen','ended'].includes(r.lane);
  const owner=owners||!archived?field('owner',icon('person',13)+'<span>'+esc(owners||'待定负责人')+'</span>',
    receipt?'签收人 · '+owners:ownerHint||owners||'待定负责人'):'';
  const timing=duration==='待签收'?'原卡未签收':duration;
  const detail=[round&&!archived?'第'+round+'轮':'',!same?status:'',timing].filter(Boolean).join(' · ');
  const caption=[summary,supplement].filter(Boolean).join(' · ');
  const preview=caption?`<span class="pl-caption" title="${esc(caption)}">${esc(summary)}${supplement?`<span>${esc(supplement)}</span>`:''}</span>`:'';
  const reasonFirst=r.lane==='frozen'&&r.phase==='frozen';
  const heading=`<span class="pl-title" title="${title}">${title}</span>`;
  const cardLabel=name=>esc((reasonFirst?[caption,name]:[name,caption]).filter(Boolean).join(' · '));
  const identity=[nameOf(r),value,status,draft?'暂存':''].filter(Boolean).join(' · ');
  const danger=r.forced||r.late||node==='exception';
  const handle=edit?'<span class="pl-grip" aria-hidden="true" title="拖动调整位置"><svg height="16" width="12" viewBox="0 0 12 16" fill="currentColor"><path d="M1 1h3v3H1zM7 1h3v3H7zM1 6h3v3H1zM7 6h3v3H7zM1 11h3v3H1zM7 11h3v3H7z"/></svg></span>':'';
  return `<article class="pl-card${danger?' pl-urgent':''}${draft?' pl-draft':''}" data-stage-card="${id}" ${edit?'draggable="true"':''} data-project-highlight="${id}" data-node-key="${node}">
    <button type="button" data-project-open="${id}" class="pl-open" title="${cardLabel(nameOf(r))}" aria-label="打开原卡 · ${cardLabel(identity)}">
      ${reasonFirst?preview+heading:heading+preview}
    </button>
    <div class="pl-meta">${handle}${rank}${stamp}
      ${edit?`<button type="button" class="pl-more" data-pl-more="${id}" aria-label="推进或移动 · ${title}" title="推进、退回或移动" popovertarget="pl-actions">${icon('more',18)}</button>`:''}
    </div>
    ${owner||detail?`<div class="pl-people">${owner}${detail?`<span class="pl-status" title="${esc(detail)}">${esc(detail)}</span>`:''}</div>`:''}
    ${managementTask(r,focus,state,today)}
    ${warning&&focus!=='watch'?`<span class="pl-warning" title="${esc(warning)}">${icon('alert',13)}<span>${esc(warning)}</span></span>`:''}
  </article>`;
}

// The menu also serves as the keyboard alternative to dragging the card.
export function actionsFor(row){
  const {main,more,p}=row,actions=[],m=p.pipeline||{};
  const first=primaryAction(row);
  const names={grade:main==='grade'?'仅定级':'调整定级',plan:'开始研发',
    retest:m.standard&&m.finding&&m.evidence?'退回核验':'退回补验'};
  for(const key of new Set([first.key,main,...more])){
    if(!key||key==='archive')continue;
    const title=key===first.key?first.title:names[key]||actionNames[key];
    actions.push({key,title});
    if(['verify','resolve'].includes(key)&&canRetry(p.pipeline))
      actions.push({key,title:actionNames.retest,decision:'retry'});
  }
  return actions;
}

function column({id,title,key,items},cards,expanded=false){
  const dest=id==='research'?'continue':id;
  const content=cards(items,title);
  return `<section data-pl-drop="${dest}" class="pl-lane pl-${id}${['base','algo'].includes(id)?' pl-branch':''}${items.length?'':' is-empty'}" aria-label="${title}">
    <header><button type="button" ${!items.length?'disabled':`data-pl-focus="${key}" aria-pressed="${expanded}" title="${expanded?'返回多列看板':'只看'+title}"`}>
      ${icon(expanded?'prev':id,17)}<strong>${title}</strong><span>${items.length}</span>
    </button></header>
    ${expanded?`<div class="pl-shelf">${content}</div>`:content}
  </section>`;
}

// A single track keeps the three destinations reachable without allocating
// a full-width, empty board column for each of them.
function boardGrid(columns,cards,expanded){
  if(expanded)return column(columns[0],cards,true);
  const steps=columns.filter(c=>engineeringSteps.includes(c.id));
  return columns.map(c=>{
    if(!steps.includes(c))return column(c,cards);
    if(c!==steps[0])return '';
    const count=steps.reduce((n,step)=>n+step.items.length,0);
    // Once there are cards, later steps may be several screens away. The
    // same drop handler accepts the sticky shortcuts and the full sections.
    const shortcuts=steps.map(({id,title,items})=>`<button type="button" data-pl-drop="${id}"
      data-pl-step="${id}" title="定位到${title}" aria-label="${title} ${items.length}">${id==='accept'?'待接手':title} <span>${items.length}</span></button>`).join('');
    return `<section class="pl-lane pl-engine-group" aria-label="工程进度">
      <div class="pl-engine-bar">
        <div class="pl-engine-title">${icon('engineering',17)}<strong>工程进度</strong><span title="待工程接手、待排期和工程中合计">${count}</span></div>
        ${count?`<div class="pl-engine-shortcuts">${shortcuts}</div>`:''}
      </div>
      ${steps.map(step=>column(step,cards)).join('')}
    </section>`;
  }).join('');
}

function showMenu(trigger,r,config,mode){
  const menu=document.getElementById('pl-actions');
  if(!menu||menu.matches(':popover-open')&&menu.dataset.pid===r.p.id)return;
  if(menu.matches(':popover-open'))menu.hidePopover();
  menu.dataset.pid=r.p.id;
  const next=actionsFor(r);
  const actionButton=({key,title,decision})=>`<button type="button" data-pl-act="${key}"${decision?` data-decision="${decision}"`:''}>${esc(title)}</button>`;
  // Dragging changes placement only. When the two differ, name the actual workflow
  // state before offering a decision, especially for already signed deliveries.
  const actual=r.manual?workflow(r.p,config):r;
  const state=actual.draft?'暂存 · '+actual.label:actual.label;
  const current=r.lane==='ended'?'done':r.node;
  const destinations=mode==='board'?boardDestinations.filter(([key])=>key!=='done'):boardDestinations;
  const follow=r.watched?'<button type="button" data-pl-move="unwatch">取消跟踪</button>':
    '<button type="button" data-pl-move="watch">加入跟踪</button>';
  menu.innerHTML=`<div class="pl-menu-label">${r.manual?'原卡 · ':''}${esc(state)}</div>
    ${next.length?actionButton(next[0]):''}
    <div class="pl-other">${next.slice(1).map(actionButton).join('')}${follow}</div>
    <details class="pl-move"><summary class="pl-menu-label pl-move-label">移动卡片<span>仅调整位置</span></summary>
    <div class="pl-destinations">${destinations.map(([key,title])=>
      `<button type="button" data-pl-move="${key}" ${key===current?'aria-current="step" disabled':''}>${title}</button>`).join('')}</div></details>`;
  const place=()=>{
    if(!menu.matches(':popover-open'))return;
    const rect=trigger.getBoundingClientRect();
    menu.style.left=Math.max(6,Math.min(innerWidth-menu.offsetWidth-6,rect.right-menu.offsetWidth))+'px';
    menu.style.top=Math.max(6,Math.min(innerHeight-menu.offsetHeight-6,rect.bottom+menu.offsetHeight+12>innerHeight?rect.top-menu.offsetHeight-4:rect.bottom+4))+'px';
  };
  menu.querySelector('.pl-move').addEventListener('toggle',place);
  requestAnimationFrame(()=>{
    if(!menu.matches(':popover-open'))return;
    place();
    menu.scrollTop=0;
    menu.querySelector('button:enabled')?.focus({preventScroll:true});
  });
}

export function createStageBoard(root,api,scope){
  const diagram=createScheduleMap(root,scope,api.redraw);
  const closeMenu=()=>{const el=root.querySelector('.pl-menu:popover-open');if(el)el.hidePopover()};
  const scroll=()=>root.querySelector('.pl-scroll');
  const positionOf=el=>[el.scrollLeft,el.scrollTop];
  let syncPager=()=>{};
  let mode='board',rows=[],position=[0,0],restore=null,expanded=null,reset=false;
  const leave=()=>{
    closeMenu();
    observer?.disconnect();
    if(mode==='map')diagram.leave();
    else if(expanded){position=expanded.position;expanded=null}
    else if(scroll())position=positionOf(scroll());
  };
  function scrollToStart(){
    expanded=null;restore=null;position=[0,0];reset=true;
    root.querySelector('.pl-results')?.scrollTo(0,0);
  }
  function resetFilters(){
    scope.view='all';
    scrollToStart();
    diagram.reset();
  }
  function toggleColumn(key){
    if(expanded){position=expanded.position;expanded=null}
    else{expanded={key,position:positionOf(scroll())};position=[0,0]}
    restore=null;reset=true;
    api.redraw();
    root.querySelector('[data-pl-focus="'+CSS.escape(key)+'"]')?.focus({preventScroll:true});
  }
  function paint(common,today,nextMode,total){
    cancelDrag();
    const body=root.querySelector('.sb-body');
    if(!body)return;
    rows=common;mode=nextMode;
    const edit=api.canMaintain(),{view,query,owner}=scope;
    const node=mode==='map'?scope.node:'';
    const menu=edit?'<div id="pl-actions" class="sb-popup pl-menu" popover="auto"></div>':'';
    const state=api.getState();
    const cards=(items,name='')=>items.map(r=>card(r,today,edit,node,name,state)).join('');
    const noMatch=`<div class="pl-none">${hasFilter(scope)?'没有匹配的项目 <button type="button" data-pl-clear>清除筛选</button>':'暂无项目'}</div>`;
    if(mode==='map'){
      diagram.paint(body,common,cards,menu,noMatch);
      return;
    }
    const old=scroll();
    if(old&&!reset)position=positionOf(old);
    if(restore&&!api.getState().detail){position=restore;restore=null}
    reset=false;
    // A diagram selection belongs to its side panel, never to the board.
    const result=boardRows(common,{view,query,owner});
    const tabs=boardShelves.map(([id,title])=>{
      const count=result.counts[id];
      return `<button type="button" data-pl-view="${id}" aria-pressed="${id===view}">${title}<span>${id==='all'&&count!==total?count+' / '+total:count}</span></button>`;
    }).join('');
    // Keep engineering visible even before the first handover.
    const columns=result.columns?.filter(c=>c.items.length||engineeringSteps.includes(c.id))||[];
    const selected=expanded&&columns.find(c=>c.key===expanded.key&&c.items.length);
    if(expanded&&!selected){position=expanded.position;expanded=null}
    const full=selected?[selected]:columns;
    const missing=edit&&result.rows.length?dropColumns.filter(c=>!full.some(v=>v.id===c.id)):[];
    // During a drag the unused search toolbar can hold destinations with no visible lane.
    const spare=missing.length?`<div class="pl-spare" aria-hidden="true">${missing.map(c=>column(c,cards)).join('')}</div>`:'';
    const content=full.length?`<div class="pl-grid">${boardGrid(full,cards,selected)}</div>`:
      result.rows.length?`<div class="pl-shelf">${cards(result.rows)}</div>`:noMatch;
    body.innerHTML=`${spare}<div class="pl-nav"><div class="pl-views" role="group" aria-label="项目范围">${tabs}</div>
      ${result.columns?`<div class="pl-pager" hidden><button type="button" data-shift-lane="-1" aria-label="向左浏览阶段">${icon('prev')}</button><button type="button" data-shift-lane="1" aria-label="向右浏览阶段">${icon('next')}</button></div>`:''}</div>
      <div class="sb-scroll pl-scroll">${content}</div>${menu}`;
    const pane=scroll();
    pane.scrollTo(...position);
    const pager=body.querySelector('.pl-pager');
    syncPager=()=>{
      if(!pager||!pane.isConnected)return;
      const max=pane.scrollWidth-pane.clientWidth;
      pager.hidden=max<=1;
      pager.firstElementChild.disabled=pane.scrollLeft<=1;
      pager.lastElementChild.disabled=pane.scrollLeft>=max-1;
    };
    observer?.disconnect();
    if(pager){observer?.observe(pane);syncPager()}
    pane.addEventListener('scroll',()=>{closeMenu();syncPager()},{passive:true});
  }
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(()=>syncPager());
  root.addEventListener('change',e=>{
    if(!e.target.matches('[data-pl-priority]'))return;
    const {plPriority:pid}=e.target.dataset,priority=e.target.value;
    const row=rows.find(r=>r.p.id===pid);
    if(!row)return;
    e.target.value=pipelinePriority(row);
    if(cardPriorities.includes(priority)&&priority!==e.target.value)
      requestMove(pid,{zone:priorityKey(priority),inline:true});
  });
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&e.target.closest('.is-stages')&&!e.target.closest('input,select,.pl-menu')&&!root.querySelector('.pl-menu:popover-open')){
      if(mode==='board'&&expanded){e.preventDefault();toggleColumn(expanded.key);return}
      if(mode==='map'&&scope.node){e.preventDefault();diagram.select('');api.redraw();return}
    }
    const target=e.target.closest('[data-pl-node],[data-pl-jump]');
    if(target&&['Enter',' '].includes(e.key)){e.preventDefault();target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}
  });
  root.addEventListener('click',e=>{
    const target=e.target.closest('[data-pl-node],[data-pl-jump],button');
    if(!target?.closest('.is-stages'))return;
    const d=target.dataset;
    if(d.projectOpen||d.plField){
      const pane=scroll();
      if(pane&&!api.getState().detail)restore=positionOf(pane);
      if(d.plField){
        const id=target.closest('[data-stage-card]').dataset.stageCard;
        const row=rows.find(r=>r.p.id===id);
        if(row)openScheduleField(row,d.plField,api);
      }
      return;
    }
    if(diagram.handle(d))return;
    if(d.plStep){
      const step=scroll().querySelector('section[data-pl-drop="'+CSS.escape(d.plStep)+'"]');
      step?.scrollIntoView({block:'start',inline:'nearest'});
      step?.querySelector('button:enabled')?.focus({preventScroll:true});
      return;
    }
    if(d.plFocus)return toggleColumn(d.plFocus);
    if(d.plNode||'plReset' in d){
      const key=d.focusKey||d.plNode||'';
      diagram.select(scope.node===key?'':key);
      api.redraw();return;
    }
    if(d.plView){
      const tabScroll=target.parentElement.scrollLeft;
      scope.view=d.plView;scrollToStart();api.redraw();
      const active=root.querySelector('[data-pl-view][aria-pressed=true]');
      if(active){
        active.parentElement.scrollLeft=tabScroll;
        if(e.detail===0)active.focus({preventScroll:true});
      }
      return;
    }
    if(d.shiftLane){
      const pane=scroll();
      const width=pane.querySelector('.pl-lane')?.offsetWidth||pane.clientWidth;
      pane.scrollBy({left:Number(d.shiftLane)*(width+8),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      return;
    }
    if(d.plMore){
      const r=rows.find(row=>row.p.id===d.plMore);
      if(r&&api.canMaintain())showMenu(target,r,api.getState().scheduleStages,mode);else e.preventDefault();
      return;
    }
    const pid=target.closest('.pl-menu')?.dataset.pid;
    if(pid&&d.plMove)return requestMove(pid,{zone:d.plMove});
    if(pid&&d.plAct)requestMove(pid,{action:d.plAct,...(d.decision?{decision:d.decision,label:target.textContent}:{})});
  });
  function requestMove(pid,intent){
    closeMenu();
    if(!api.canMaintain())return;
    api.changeStage(pid,intent.action,p=>{
      const selector='[data-stage-card="'+CSS.escape(p.id)+'"]';
      let moved=root.querySelector(selector);
      if(!intent.inline){
        const next=inspect(p,api.getState().scheduleStages);
        if(mode==='map'){
          diagram.follow(next,intent.zone);
          api.redraw();
        }else if(onBoard(next)&&!moved&&!hasFilter(scope)){
          if(scope.view!=='all')scope.view=shelf(next);
          scrollToStart();api.redraw();
        }
        moved=root.querySelector(selector);
      }
      if(!moved)return;
      if(intent.inline)moved.querySelector('[data-pl-priority]')?.focus({preventScroll:true});
      moved.scrollIntoView({block:'nearest',inline:'nearest'});
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)moved.animate([{boxShadow:'inset 0 0 0 2px #35826a',background:'#e4f4ef'},{background:'#fff'}],{duration:1200});
    },'',intent);
  }
  const cancelDrag=mountStageDrag(root,api,requestMove);
  return {paint,leave,resetFilters,scrollToStart};
}
