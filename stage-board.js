import {projectLifecycle} from './project-lifecycle.js';
import {assigneeListMarkup} from './project-assignee.js';
import {displayPriority} from './presentation.js';
import {stageKey,stages,stageNames,compareStage,stageOwners,dispositions,stageSince,nextStages,transferred} from './schedule-stages.js';
import {editColumns,esc} from './stage-editor.js';

const icons={
  board:'M3 4h14v12H3zM8 4v12m4-12v12',
  calendar:'M3 5h14v12H3zM3 9h14M7 3v4m6-4v4',
  adjust:'M3 6h4m3 0h7M3 14h8m3 0h3M7 4h3v4H7zM11 12h3v4h-3z',
  next:'M3 10h13m-5-5 5 5-5 5',
  clock:'M10 6v4l3 2M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0'
};
export const icon=name=>`<svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
const compact=d=>d?.slice(5).replace('-','/');
const getOwner=p=>stageOwners(p).map(o=>o.name).join('、');
const disposition=p=>projectLifecycle(p)==='terminated'?'已终止':dispositions[p.scheduleStage?.outcome||p.scheduleOutcome]||'已完成';
const keyInfo={
  inbox:'首次确认实际阶段',research:'研发、验证与补验',ready:'研发已完成，等待工程方确认',handoff:'落地完成，按优先级等候排期',
  scheduled:'按计划开工日排序',engineering:'已实际开工，跟踪工程交付',ended:'结项与终止',frozen:'保留原阶段，暂停推进'
};
function card(p,key,today,row,editable){
  const s=p.scheduleStage,since=stageSince(p),priority=displayPriority(p);
  const days=since?Math.floor((Date.parse(today)-Date.parse(since))/86400000):null;
  const duration=days===null||!Number.isFinite(days)||days<0?'':days===0?'今天':days+' 天';
  const node=p.flow?.nodes?.find(n=>n.id===p.flow.currentId);
  const upcoming=row?.events.find(e=>e.kind!=='start');
  const info=key==='ended'?disposition(p):key==='frozen'?p.freezeReason||'已暂停':
    key==='ready'?s.note:transferred(p)?'落地完成 · '+(key==='engineering'?'已开工':key==='scheduled'?'已定开工日':'等待工程排期'):node?.title||'未设置节点';
  let date=upcoming?`<time datetime="${upcoming.date}" title="${upcoming.date}" class="${upcoming.late?'late':''}">${upcoming.kind==='plan'?'预计完成':'节点'} ${compact(upcoming.date)}</time>`:'';
  if(key==='scheduled')date=`<time datetime="${s.startDate}" title="${s.startDate}">${s.startDate<today?'待确认开工':'计划开工'} ${compact(s.startDate)}</time>`;
  if(key==='engineering')date=`<time datetime="${s.startDate}">开工 ${compact(s.startDate)}</time>`;
  if(key==='ended'||key==='frozen')date=since?`<time datetime="${esc(since)}">${esc(since)}</time>`:'';
  const action=({inbox:'归类',ready:'确认接手',handoff:'排期',scheduled:'开工',engineering:'记录去向',ended:transferred(p)?'重排':'重启',frozen:'恢复'})[key]||'流转';
  const id=esc(p.id);
  return `<article class="sb-card" data-stage-card="${id}" data-project-highlight="${id}" draggable="${editable&&!['ended','frozen'].includes(key)}">
    <button class="sb-open" type="button" data-project-open="${id}">
      <span class="sb-title">${esc(p.name||'未命名项目')}</span>
      <span class="sb-node${key==='ended'&&projectLifecycle(p)==='terminated'?' stopped':''}" title="${esc(info)}">${esc(info)}</span>
      <span class="sb-owner">${assigneeListMarkup(stageOwners(p),1)||'<span>待定负责人</span>'}${date}</span>
    </button>
    <div class="sb-foot">${priority?`<span class="sb-priority" data-priority="${esc(priority)}">${esc(priority)}</span>`:''}
    ${duration&&key!=='ended'?`<span class="sb-age" title="${esc(since)} 进入该阶段">${icon('clock')}${duration}</span>`:''}
    ${editable?`<button type="button" data-stage-edit="${id}" aria-label="${esc(p.name)} · ${action}">${action}${icon('next')}</button>`:''}</div></article>`;
}
function rules(names){
  const n=Object.fromEntries(Object.entries(names).map(([id,name])=>[id,esc(name)]));
  return `<details class="sb-rules"><summary>流转规则</summary><div>
    <p><strong>${n.research} → ${n.ready}</strong>　算法开发完成后，写清结论、交接材料和负责人。材料不全可退回补验。</p>
    <p><strong>${n.ready} → ${n.handoff}</strong>　工程确认接手后，登记接手人和交接凭据，落地侧即结项。工程可以继续等排期。</p>
    <p><strong>${n.handoff} → ${n.scheduled}</strong>　优先安排 P0，再排 P1、P2。同级按入队日期排序。定下工程负责人、工作项和开工日。若还有更高优先级项目在等，需说明原因。</p>
    <p><strong>${n.scheduled} → ${n.engineering} → ${n.ended}</strong>　实际开工后确认，交付后记结果。撤销排期可退回「${n.handoff}」。确定不开发时记录原因，原落地成果保留。</p>
    <p><strong>研究的其他去向</strong>　无需工程的研究按结论归档。暂停需写重启条件，终止需写原因，两者不计成果。</p>
    </div></details>`;
}
export function createStageBoard(root,api){
  let owner='',drag=null,extra;
  function paint(query,rows,today){
    const state=api.getState(),names=stageNames(state.scheduleStages),editable=api.canMaintain();
    const host=root.querySelector('.sb-body'),data=new Map(rows.map(row=>[row.id,row]));
    const all=state.projects,owners=[...new Set(all.flatMap(p=>stageOwners(p).map(o=>o.name)))].sort((a,b)=>a.localeCompare(b,'zh'));
    if(owner&&!owners.includes(owner))owner='';
    const q=query.trim().toLowerCase(),visible=all.filter(p=>{
      if(owner&&!stageOwners(p).some(o=>o.name===owner))return false;
      const row=data.get(p.id),key=stageKey(p);
      return !q||[p.name,getOwner(p),row?.owner,row?.stage,row?.stageOwner,names[key],p.priority,p.scheduleStage?.note,
        key==='ended'?disposition(p):'',...(row?.events||[]).flatMap(e=>[e.title,e.owner,e.date])].join(' ').toLowerCase().includes(q);
    });
    const ids=(state.scheduleStages||stages).map(s=>s.id);
    const groups=new Map([...ids,'inbox','frozen'].map(id=>[id,[]]));
    for(const p of visible)groups.get(stageKey(p)).push(p);
    const firstRun=groups.get('inbox').length&&!all.some(p=>!['ended','frozen','inbox'].includes(stageKey(p)));
    if(extra===undefined)extra=firstRun?'inbox':'';
    const aux=['inbox','frozen'].filter(id=>groups.get(id).length);
    const revealed=aux.filter(id=>id===extra||q||owner);
    ids.unshift(...revealed);
    const controls=aux.map(id=>`<button type="button" data-extra="${id}" aria-pressed="${revealed.includes(id)}"${q||owner?' disabled':''}>${names[id]} <span>${groups.get(id).length}</span></button>`).join('');
    const lanes=ids.map(id=>{
      const items=groups.get(id).sort(compareStage);
      return `<section class="sb-lane" data-lane="${id}" aria-label="${esc(names[id])}">
        <header title="${keyInfo[id]}"><h3>${esc(names[id])}</h3><span>${items.length}</span></header>
        <div class="sb-stack">${items.map(p=>card(p,id,today,data.get(p.id),editable)).join('')||'<div class="sb-empty">暂无项目</div>'}</div></section>`;
    }).join('');
    const scroll=host.querySelector('.sb-scroll'),x=scroll?.scrollLeft||0,y=scroll?.scrollTop||0;
    const expanded=host.querySelector('.sb-rules')?.open;
    host.innerHTML=`<div class="sb-controls">
      <select aria-label="筛选阶段负责人" data-owner-filter><option value="">全部负责人</option>${owners.map(name=>`<option${name===owner?' selected':''}>${esc(name)}</option>`).join('')}</select>
      <span class="sb-count" role="status">共 ${visible.length} 项</span>${controls}
      ${firstRun&&editable?'<span class="sb-onboarding">从「待归类」开始，按项目实际进度选择阶段</span>':''}
      ${rules(names)}
      ${editable?`<button type="button" data-configure>${icon('adjust')}管理阶段</button>`:''}</div>
      <div class="sb-scroll" tabindex="0" aria-label="项目阶段看板"><div class="sb-grid" style="--lanes:${ids.length}">${lanes}</div></div>`;
    host.querySelector('.sb-rules').open=!!expanded;
    host.querySelector('.sb-scroll').scrollTo(x,y);
    if((q||owner)&&visible.length){
      const first=host.querySelector('.sb-lane:has(.sb-card)');
      const pane=host.querySelector('.sb-scroll');
      if(first)pane.scrollLeft=first.getBoundingClientRect().left-pane.getBoundingClientRect().left+pane.scrollLeft;
    }
    api.showPhotos?.(host,true);
  }
  root.addEventListener('change',e=>{if(e.target.matches('[data-owner-filter]')){owner=e.target.value;api.redraw();}});
  root.addEventListener('click',e=>{
    const toggle=e.target.closest('[data-extra]');
    if(toggle){
      extra=toggle.dataset.extra===extra?'':toggle.dataset.extra;
      api.redraw();root.querySelector('.sb-scroll').scrollTo(0,0);return;
    }
    if(e.target.closest('[data-configure]')&&api.canMaintain()&&api.flush())editColumns(api);
    const edit=e.target.closest('[data-stage-edit]');
    if(edit)api.changeStage(edit.dataset.stageEdit,edit.closest('[data-lane]').dataset.lane==='engineering'?'ended':'');
    if(!e.target.closest('.sb-rules'))root.querySelector('.sb-rules')?.removeAttribute('open');
  });
  function reset(){
    drag=null;
    root.querySelectorAll('.sb-drop,.sb-moving').forEach(el=>el.classList.remove('sb-drop','sb-moving'));
  }
  root.addEventListener('dragstart',e=>{
    const item=e.target.closest('.sb-card[draggable=true]');if(!item||!api.canMaintain())return;
    const from=item.closest('[data-lane]').dataset.lane;
    drag={id:item.dataset.stageCard,from};
    e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-workbench-stage',drag.id);
    item.classList.add('sb-moving');
  });
  root.addEventListener('dragend',reset);
  root.addEventListener('dragover',e=>{
    if(!drag)return;
    const pane=root.querySelector('.sb-scroll'),rect=pane.getBoundingClientRect();
    if(e.clientX>rect.right-45)pane.scrollLeft+=35;
    else if(e.clientX<rect.left+45)pane.scrollLeft-=35;
    const lane=e.target.closest('[data-lane]'),target=lane?.dataset.lane;
    root.querySelector('.sb-drop')?.classList.remove('sb-drop');
    if(!lane||target===drag.from)return;
    e.preventDefault();
    const allowed=nextStages[drag.from].includes(target)||['research','ready','inbox'].includes(drag.from)&&['ended','frozen'].includes(target);
    e.dataTransfer.dropEffect=allowed?'move':'none';
    if(allowed)lane.classList.add('sb-drop');
  });
  root.addEventListener('drop',e=>{
    if(!drag)return;
    e.preventDefault();
    const target=e.target.closest('[data-lane]')?.dataset.lane,{id,from}=drag;reset();
    if(!target||target===from)return;
    const p=api.getState().projects.find(item=>item.id===id);
    if(!p||stageKey(p)!==from)return api.notify('阶段已变化，请重新确认');
    api.changeStage(id,target);
  });
  return {paint};
}
