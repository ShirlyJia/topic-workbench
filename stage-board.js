import {projectLifecycle} from './project-lifecycle.js';
import {assigneeListMarkup} from './project-assignee.js';
import {displayPriority} from './presentation.js';
import {boardLane,stagePhase,stageColumns,stageNames,laneProjects,boardOwners,dispositions,stageSince,stageChoices,transferred,initialDraft} from './schedule-stages.js';
import {stageControls} from './stage-controls.js';
import {editColumns,esc} from './stage-settings.js';

const icons={
  board:'M3 4h14v12H3zM8 4v12m4-12v12',
  calendar:'M3 5h14v12H3zM3 9h14M7 3v4m6-4v4',
  adjust:'M3 6h4m3 0h7M3 14h8m3 0h3M7 4h3v4H7zM11 12h3v4h-3z',
  next:'M3 10h13m-5-5 5 5-5 5',
  clock:'M10 6v4l3 2M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0'
};
export const icon=name=>`<svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
const compact=d=>d?.slice(5).replace('-','/');
const getOwner=p=>boardOwners(p).map(o=>o.name).join('、');
const disposition=p=>projectLifecycle(p)==='terminated'?'已终止':dispositions[p.scheduleStage?.outcome||p.scheduleOutcome]||'已完成';
const keyInfo={
  inbox:'首次确认实际阶段',research:'研发、验证与补验',delivery:'整理代码、评测结果和复现说明',ready:'研发已完成，等待工程方确认',handoff:'落地完成，按优先级等候排期',
  engineering:'排期确定后进入工程中，按开工日期排序',ended:'结项与终止',frozen:'保留原阶段，暂停推进'
};
function card(p,today,row,editable){
  const key=stagePhase(p),pending=initialDraft(p);
  const s=p.scheduleStage,since=stageSince(p),priority=displayPriority(p);
  const days=since?Math.floor((Date.parse(today)-Date.parse(since))/86400000):null;
  const duration=days===null||!Number.isFinite(days)||days<0?'':days===0?'今天':days+' 天';
  const node=p.flow?.nodes?.find(n=>n.id===p.flow.currentId);
  const upcoming=row?.events.find(e=>e.kind!=='start');
  const info=pending?pending.note||node?.title||'信息待确认':key==='ended'?disposition(p):key==='frozen'?p.freezeReason||'已暂停':
    key==='ready'||key==='delivery'?s.note||node?.title||'整理交付材料':transferred(p)?'落地完成 · '+(key==='engineering'?'工程跟进':'等待工程排期'):node?.title||'未设置节点';
  let date=upcoming?`<time datetime="${upcoming.date}" title="${upcoming.date}" class="${upcoming.late?'late':''}">${upcoming.kind==='plan'?'预计完成':'节点'} ${compact(upcoming.date)}</time>`:'';
  if(key==='engineering')date=`<time datetime="${s.startDate}" title="${s.startDate}">${s.startDate>today?'计划开工':'开工日'} ${compact(s.startDate)}</time>`;
  if(key==='ended'||key==='frozen')date=since?`<time datetime="${esc(since)}">${esc(since)}</time>`:'';
  const action=pending?'补充':({inbox:'归类',research:'流转',delivery:'提交交接',ready:'确认接手',handoff:'排期',engineering:'更新进度',ended:transferred(p)?'重排':'重启',frozen:'恢复'})[key]||'流转';
  const id=esc(p.id);
  return `<article class="sb-card" data-stage-card="${id}" data-project-highlight="${id}" draggable="${editable}">
    <button class="sb-open" type="button" data-project-open="${id}">
      <span class="sb-title">${esc(p.name||'未命名项目')}</span>
      <span class="sb-node${key==='ended'&&projectLifecycle(p)==='terminated'?' stopped':''}" title="${esc(info)}">${esc(info)}</span>
      <span class="sb-owner">${assigneeListMarkup(boardOwners(p),1)||'<span>待定负责人</span>'}${date}</span>
    </button>
    <div class="sb-foot">${priority?`<span class="sb-priority" data-priority="${esc(priority)}">${esc(priority)}</span>`:''}
    ${pending?'<span class="sb-pending" title="阶段尚未确认，暂不计入工程交接与排期">待补充</span>':duration&&key!=='ended'?`<span class="sb-age" title="${esc(since)} 进入该阶段">${icon('clock')}${duration}</span>`:''}
    ${editable?`<button type="button" data-stage-edit="${id}" aria-label="${esc(p.name)} · ${action}">${action}${icon('next')}</button><button type="button" class="sb-card-menu" aria-label="${esc(p.name)} · 卡片操作" aria-haspopup="true">⋯</button>`:''}</div></article>`;
}
function rules(names,columns){
  const n=Object.fromEntries(Object.entries(names).map(([id,name])=>[id,esc(name)]));
  return `<details class="sb-rules"><summary>流转规则</summary><div>
    <p><strong>先归类</strong>　从待归类拖入目标列，或在表单点「先归类」。待补充的卡片不计工程接手或排期。点「补充」确认后生效。</p>
    ${columns.filter(c=>c.rule||c.phase).map(c=>`<div class="sb-column-rule">
      <strong>${n[c.id]}</strong>${c.phase?' · 对应'+n[c.phase]:''}
      ${c.rule?.enter?`<p>进入　${esc(c.rule.enter)}</p>`:''}
      ${c.rule?.leave?`<p>${c.id==='ended'?'归档':'转出'}　${esc(c.rule.leave)}</p>`:''}
      ${c.rule?.owner!==undefined?`<p>阶段负责人　${c.rule.owner?'必填':'选填'}</p>`:''}
      ${c.rule?.note!==undefined?`<p>进入说明　${c.rule.note?'必填':'选填'}</p>`:''}
      ${c.rule?.exitNote?'<p>转出说明　必填</p>':''}
    </div>`).join('')}
    <p><strong>${n.research} → ${n.delivery} → ${n.ready}</strong>　开发完成后整理代码、评测和复现说明，交给工程确认。</p>
    <p><strong>${n.ready} → ${n.handoff}</strong>　工程确认接手后，登记接手人和交接凭据，落地侧即结项。工程可以继续等排期。</p>
    <p><strong>${n.handoff} → ${n.engineering}</strong>　优先安排 P0，再排 P1、P2。同级按入队日期排序。排定负责人、工作项和开工日后直接进入「${n.engineering}」。若还有更高优先级项目在等，需说明原因。</p>
    <p><strong>${n.engineering} → ${n.ended}</strong>　交付后记结果。撤销排期可退回「${n.handoff}」。确定不开发时记录原因，原落地成果保留。</p>
    <p><strong>自定义阶段</strong>　按对应流程流转，具体条件可在「管理阶段」编写。手动排序仅影响显示。</p>
    <p><strong>研究的其他去向</strong>　无需工程的研究按结论归档。暂停需写重启条件，终止需写原因，两者不计成果。</p>
    </div></details>`;
}
export function createStageBoard(root,api){
  let owner='',drag=null,extra,onlyDrafts=false;
  const controls=stageControls(root,api);
  function paint(query,rows,today){
    controls.close();
    const state=api.getState(),names=stageNames(state.scheduleStages),editable=api.canMaintain();
    const host=root.querySelector('.sb-body'),data=new Map(rows.map(row=>[row.id,row]));
    const all=state.projects,owners=[...new Set(all.flatMap(p=>boardOwners(p).map(o=>o.name)))].sort((a,b)=>a.localeCompare(b,'zh'));
    if(owner&&!owners.includes(owner))owner='';
    const count=all.filter(initialDraft).length;
    if(!count)onlyDrafts=false;
    const q=query.trim().toLowerCase(),visible=all.filter(p=>{
      if(onlyDrafts&&!initialDraft(p))return false;
      if(owner&&!boardOwners(p).some(o=>o.name===owner))return false;
      const row=data.get(p.id),key=boardLane(p);
      return !q||[p.name,getOwner(p),row?.owner,row?.stage,row?.stageOwner,names[key],p.priority,p.scheduleStage?.note,initialDraft(p)?.note,
        key==='ended'?disposition(p):'',...(row?.events||[]).flatMap(e=>[e.title,e.owner,e.date])].join(' ').toLowerCase().includes(q);
    });
    const columns=stageColumns(state.scheduleStages);
    const ids=columns.map(s=>s.id);
    const groups=new Map([...ids,'inbox','frozen'].map(id=>[id,laneProjects(visible,id)]));
    const firstRun=groups.get('inbox').length&&!all.some(p=>!['ended','frozen','inbox'].includes(boardLane(p)));
    if(extra===undefined)extra=firstRun?'inbox':'';
    const aux=['inbox','frozen'].filter(id=>groups.get(id).length);
    const revealed=aux.filter(id=>id===extra||q||owner);
    ids.unshift(...revealed);
    const toggles=aux.map(id=>`<button type="button" data-extra="${id}" aria-pressed="${revealed.includes(id)}"${q||owner?' disabled':''}>${names[id]} <span>${groups.get(id).length}</span></button>`).join('');
    const lanes=ids.map(id=>{
      const items=groups.get(id),column=columns.find(c=>c.id===id);
      const phase=column?.phase||id,manage=editable&&!!column;
      const name=esc(names[id]);
      const hint=esc([column?.phase?'对应「'+names[phase]+'」 · '+keyInfo[phase]:keyInfo[phase],
        column?.rule?.enter&&'进入　'+column.rule.enter,column?.rule?.leave&&'转出　'+column.rule.leave].filter(Boolean).join('\n'));
      return `<section class="sb-lane" data-lane="${id}" data-phase="${phase}" aria-label="${name}">
        <header title="${hint}" draggable="${manage}">
          <h3>${manage?`<button type="button" class="sb-lane-name" title="改名或拖动阶段" aria-label="重命名阶段 ${name}">${name}</button>`:name}</h3><span>${items.length}</span>
          ${manage?`<div class="sb-lane-actions">
            ${phase==='ended'?'':`<button type="button" data-add-card="${id}" aria-label="在${name}新建卡片" title="新建卡片">＋</button>`}
            <button type="button" data-lane-menu aria-label="${name} · 阶段操作" aria-haspopup="true" title="阶段操作">⋯</button>
          </div>`:''}
        </header>
        <div class="sb-stack">${items.map(p=>card(p,today,data.get(p.id),editable)).join('')||'<div class="sb-empty">暂无项目</div>'}</div></section>`;
    }).join('');
    const scroll=host.querySelector('.sb-scroll'),x=scroll?.scrollLeft||0,y=scroll?.scrollTop||0;
    const expanded=host.querySelector('.sb-rules')?.open;
    host.innerHTML=`<div class="sb-controls">
      <select aria-label="筛选阶段负责人" data-owner-filter><option value="">全部负责人</option>${owners.map(name=>`<option${name===owner?' selected':''}>${esc(name)}</option>`).join('')}</select>
      <span class="sb-count" role="status">共 ${visible.length} 项</span>${toggles}
      ${count?`<button type="button" class="sb-drafts" data-drafts aria-pressed="${onlyDrafts}">待补充 ${count}</button>`:''}
      ${firstRun&&editable?'<span class="sb-onboarding">拖到目标列，信息可以稍后补充</span>':''}
      ${rules(names,columns)}
      ${editable?`<button type="button" data-configure>${icon('adjust')}管理阶段</button><button type="button" data-new-card>＋ 新建卡片</button>`:''}</div>
      <div class="sb-scroll" tabindex="0" aria-label="项目阶段看板"><div class="sb-grid" style="--lanes:${ids.length}">${lanes}</div></div>`;
    host.querySelector('.sb-rules').open=!!expanded;
    host.querySelector('.sb-scroll').scrollTo(x,y);
    if((q||owner||onlyDrafts)&&visible.length){
      const first=host.querySelector('.sb-lane:has(.sb-card)');
      const pane=host.querySelector('.sb-scroll');
      if(first)pane.scrollLeft=first.getBoundingClientRect().left-pane.getBoundingClientRect().left+pane.scrollLeft;
    }
    api.showPhotos?.(host,true);
  }
  root.addEventListener('change',e=>{if(e.target.matches('[data-owner-filter]')){owner=e.target.value;api.redraw();}});
  root.addEventListener('click',e=>{
    if(e.target.closest('[data-drafts]')){
      onlyDrafts=!onlyDrafts;api.redraw();return;
    }
    const toggle=e.target.closest('[data-extra]');
    if(toggle){
      extra=toggle.dataset.extra===extra?'':toggle.dataset.extra;
      api.redraw();root.querySelector('.sb-scroll').scrollTo(0,0);return;
    }
    if(!e.target.closest('.sb-rules'))root.querySelector('.sb-rules')?.removeAttribute('open');
    if(!api.canMaintain())return;
    const button=e.target.closest('button');if(!button)return;
    if(button.matches('[data-lane-menu],.sb-card-menu'))return controls.openMenu(button);
    if(button.matches('[data-configure],.sb-lane-name')&&api.flush()){
      editColumns(api,{focus:button.closest('[data-lane]')?.dataset.lane});
    }
    if(button.matches('[data-new-card],[data-add-card]')){
      api.changeStage(null,button.dataset.addCard||'research',id=>{
        owner='';onlyDrafts=false;
        const search=root.querySelector('.sc-search input');
        search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));
        root.querySelector(`[data-stage-card="${id}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
      });
    }
    if(button.matches('[data-stage-edit]'))api.changeStage(button.dataset.stageEdit);
  });
  function clearDrop(){
    for(const el of root.querySelectorAll('.sb-drop,.sb-before,.sb-after,.sb-left,.sb-right'))
      el.classList.remove('sb-drop','sb-before','sb-after','sb-left','sb-right');
  }
  function reset(){
    drag=null;
    clearDrop();
    root.querySelector('.sb-moving')?.classList.remove('sb-moving');
  }
  root.addEventListener('dragstart',e=>{
    const item=e.target.closest('.sb-card[draggable=true],.sb-lane header[draggable=true]');
    if(!item||!api.canMaintain())return;
    controls.close();
    const from=item.closest('[data-lane]').dataset.lane;
    const id=item.dataset.stageCard;
    drag={id,from};
    e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-workbench-stage',id||from);
    item.classList.add('sb-moving');
  });
  root.addEventListener('dragend',reset);
  function destination(e){
    const lane=e.target.closest('[data-lane]'),target=lane?.dataset.lane;
    if(!lane)return;
    const state=api.getState(),{id,from}=drag;
    if(!id){
      if(target===from||!lane.querySelector('header[draggable=true]'))return;
      const rect=lane.getBoundingClientRect(),after=e.clientX>rect.left+rect.width/2;
      return {target,after,element:lane,mark:after?'sb-right':'sb-left'};
    }
    const p=state.projects.find(item=>item.id===id);
    if(!p||boardLane(p)!==from)return;
    if(target!==from){
      const allowed=target==='inbox'&&initialDraft(p)||stageChoices(p,state.scheduleStages).includes(target)||
        ['research','delivery','ready','inbox'].includes(stagePhase(p))&&['ended','frozen'].includes(target);
      return allowed?{target,element:lane,mark:'sb-drop'}:null;
    }
    const cards=[...lane.querySelectorAll('.sb-card')].filter(el=>el.dataset.stageCard!==id);
    if(!cards.length)return;
    const before=cards.find(el=>{
      const r=el.getBoundingClientRect();return e.clientY<r.top+r.height/2;
    });
    return {target,before:before?.dataset.stageCard??null,element:before||cards.at(-1),mark:before?'sb-before':'sb-after'};
  }
  root.addEventListener('dragover',e=>{
    if(!drag)return;
    const pane=root.querySelector('.sb-scroll'),rect=pane.getBoundingClientRect();
    if(e.clientX>rect.right-45)pane.scrollLeft+=35;
    else if(e.clientX<rect.left+45)pane.scrollLeft-=35;
    if(e.clientY>rect.bottom-35)pane.scrollTop+=20;
    else if(e.clientY<rect.top+35)pane.scrollTop-=20;
    const dest=destination(e);
    clearDrop();e.preventDefault();
    e.dataTransfer.dropEffect=dest?'move':'none';
    if(dest)dest.element.classList.add(dest.mark);
  });
  root.addEventListener('drop',e=>{
    if(!drag)return;
    e.preventDefault();
    const dest=destination(e),{id,from}=drag;reset();
    if(!dest||!api.canMaintain())return;
    if(!id)return controls.moveLane(from,dest.target,dest.after);
    if(dest.target===from)return controls.reorder(from,id,dest.before);
    const p=api.getState().projects.find(item=>item.id===id);
    if(!p||boardLane(p)!==from)return api.notify('卡片已更新，请重试');
    if(!p.scheduleStage&&stagePhase(p)==='inbox'&&!['ended','frozen'].includes(dest.target)){
      return controls.place(id,dest.target,from);
    }
    api.changeStage(id,dest.target);
  });
  return {paint};
}
