import {projectLifecycle,lifecycleLabels} from './project-lifecycle.js';
import {projectAssignees} from './project-assignee.js';

const esc = text => String(text ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fold = text => text.normalize('NFKC').toLocaleLowerCase().replace(/[\s_-]+/g,'');

// key is the role of the open project. Only the opposite branch would create a cycle.
function unavailable(relations,pid,key) {
  const other=key==='main'?'child':'main';
  const blocked=new Map([[pid,'当前项目']]), edges=new Map();
  for(const r of relations){
    if(r[key]===pid)blocked.set(r[other],'已关联');
    if(!edges.has(r[other]))edges.set(r[other],[]);
    edges.get(r[other]).push(r[key]);
  }
  const pending=[pid];
  for(const id of pending){
    for(const next of edges.get(id)||[]){
      if(blocked.has(next))continue;
      blocked.set(next,key==='main'?'已是上级项目':'已是下级项目');
      pending.push(next);
    }
  }
  return blocked;
}

export function relationChoices(data,pid,key) {
  const blocked=unavailable(data.relations,pid,key);
  const placements=new Map((data.instances||[]).map(i=>[i.id,i.pid]));
  const groups=new Map(),children=new Map();
  for(const {main,child} of data.relations){
    if(!children.has(main))children.set(main,new Set());
    children.get(main).add(child);
  }
  for(const frame of data.frames||[]){
    for(const id of frame.members||[]){
      const project=placements.get(id);
      if(!project||!frame.name)continue;
      if(!groups.has(project))groups.set(project,new Set());
      groups.get(project).add(frame.name);
    }
  }
  const duplicates=new Map();
  const choices=data.projects.filter(p=>p.id!==pid).map(p=>{
    const names=projectAssignees(p).map(person=>person.name).join('、');
    const frames=[...(groups.get(p.id)||[])];
    const name=fold(p.name),status=projectLifecycle(p);
    const count=children.get(p.id)?.size||0;
    const meta=[names,...frames].filter(Boolean).join(' · ');
    const identity=JSON.stringify([name,meta,status]);
    duplicates.set(identity,(duplicates.get(identity)||0)+1);
    const shared=frames.some(group=>groups.get(pid)?.has(group));
    // Within active and historical records, prioritize likely parents and the same group.
    const main=key==='child' && (count>0||p.kind==='direction');
    const rank=(status==='active'?0:4)+(main?0:2)+(shared?0:1);
    const hint=status!=='active'?lifecycleLabels[status]:key==='child'&&count?count+' 个小项目':'';
    return {id:p.id,title:p.name,name,meta,identity,hint,rank,blocked:blocked.get(p.id)};
  });
  for(const row of choices){
    if(duplicates.get(row.identity)>1)row.meta=[row.meta,'#'+row.id.slice(-6)].filter(Boolean).join(' · ');
    row.context=fold(row.meta);
  }
  return choices;
}

export function matchRelations(choices,query) {
  const words=query.trim().split(/\s+/).map(fold).filter(Boolean);
  const full=fold(query);
  const score=row=>!full?0:row.name===full?0:row.name.startsWith(full)?1:words.every(word=>row.name.includes(word))?2:3;
  const matching=choices.filter(row=>words.every(word=>row.name.includes(word)||row.context.includes(word)));
  const rows=matching.filter(row=>!row.blocked).sort((a,b)=>score(a)-score(b)||a.rank-b.rank);
  const reason=matching.find(row=>row.name===full)?.blocked;
  const empty=reason ? '该项目'+reason : full?'没有匹配的项目，试试其他关键词':'暂无可关联的项目';
  return {rows,empty};
}

const searchIcon='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.8"/><path d="m13 13 4 4"/></svg>';
const tick='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3 3 7-7"/></svg>';

export function relationPickerMarkup(project,key) {
  const parent=key==='child';
  return `<div class="relation-picker">
    <div class="relation-origin"><span>${parent?'小项目':'主项目'}</span><strong title="${esc(project.name)}">${esc(project.name)}</strong></div>
    <div class="relation-search">${searchIcon}
      <input type="text" role="combobox" aria-label="${parent?'搜索主项目':'搜索小项目'}" aria-controls="relationChoices" aria-expanded="true" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="搜索项目名、负责人或分组">
      <span class="relation-count" role="status"></span>
      <button type="button" data-clear-query aria-label="清空搜索" hidden>×</button>
    </div>
    <div id="relationChoices" role="listbox" aria-label="${parent?'可选主项目':'可选小项目'}"></div>
    <input type="hidden" name="other">
  </div>`;
}

function optionMarkup(row,index) {
  const state=row.hint?'<small class="relation-state">'+esc(row.hint)+'</small>':'';
  return `<div class="relation-option" role="option" aria-selected="false" id="relationOption${index}" data-index="${index}">
    <span class="relation-check">${tick}</span>
    <span class="relation-text"><strong title="${esc(row.title)}">${esc(row.title)}</strong>${row.meta?'<small title="'+esc(row.meta)+'">'+esc(row.meta)+'</small>':''}</span>
    ${state}</div>`;
}

export function mountRelationPicker(dialog,getData,pid,key) {
  const root=dialog.querySelector('.relation-picker');
  const search=root.querySelector('[role="combobox"]'),list=root.querySelector('[role="listbox"]');
  const value=root.querySelector('[name="other"]'),count=root.querySelector('.relation-count');
  const clear=root.querySelector('[data-clear-query]'),submit=dialog.querySelector('#editorSubmit');
  const error=dialog.querySelector('.form-error');
  let choices=relationChoices(getData(),pid,key),rows,active=-1,selected=-1;

  function render(){
    const matches=matchRelations(choices,search.value);
    rows=matches.rows;
    selected=active=-1;
    value.value='';
    submit.disabled=true;
    submit.removeAttribute('title');
    clear.hidden=!search.value;
    error.hidden=true;
    count.textContent=rows.length+' 项';
    search.removeAttribute('aria-activedescendant');
    list.innerHTML=rows.length ? rows.map(optionMarkup).join('') : '<p class="relation-empty" role="status">'+matches.empty+'</p>';
    list.scrollTop=0;
  }
  function point(index){
    if(!rows[index])return;
    list.children[active]?.classList.remove('is-current');
    active=index;
    const option=list.children[index];
    option.classList.add('is-current');
    search.setAttribute('aria-activedescendant',option.id);
    option.scrollIntoView({block:'nearest'});
  }
  function choose(index){
    if(!rows[index])return;
    list.children[selected]?.setAttribute('aria-selected','false');
    selected=index;
    value.value=rows[index].id;
    list.children[index].setAttribute('aria-selected','true');
    submit.disabled=false;
    submit.title='确认关联「'+rows[index].title+'」';
    error.hidden=true;
    point(index);
  }
  function reset(){
    search.value='';
    render();
    search.focus();
  }
  search.addEventListener('input',render);
  clear.addEventListener('click',reset);
  list.addEventListener('click',event=>{
    const option=event.target.closest('[role="option"]');
    if(option)choose(Number(option.dataset.index));
  });
  search.addEventListener('keydown',event=>{
    if(event.isComposing||event.keyCode===229)return;
    if(event.key==='Escape'&&search.value){
      event.preventDefault();
      reset();
    }else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();
      point(event.key==='ArrowDown'?Math.min(active+1,rows.length-1):Math.max(active-1,0));
    }else if(event.key==='Enter'){
      event.preventDefault();
      if(!rows.length||event.repeat)return;
      choose(Math.max(active,0));
      submit.focus();
    }
  });
  render();
  if(!window.matchMedia('(pointer:coarse)').matches)search.focus({preventScroll:true});

  // Refresh stale candidates in place without discarding the optional explanation.
  return function validateSelection(id){
    const current=relationChoices(getData(),pid,key);
    const target=current.find(row=>row.id===id);
    if(!target || target.blocked || target.title!==rows[selected]?.title){
      choices=current;
      render();
      search.focus();
      throw Error('项目或关联已更新，请重新选择。');
    }
    return target.id;
  };
}
