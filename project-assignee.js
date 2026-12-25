const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const assigneeNameLimit = 80;
const refPattern = /^[a-f0-9]{32}$/;
export const isFlowMemberRef = value => typeof value==='string'&&/^[A-Za-z0-9_-]{43}$/.test(value);
export const canRemind = person => isFlowMemberRef(person.ref)&&!person.directoryOnly;

// Existing clients strictly validate keys on each person. Keep the extra
// restriction on the containing node, and retain the stable ID for namesakes.
export function assignmentPeople(node,people=node.assignees||[]) {
  const refs=node.directoryOnlyRefs;
  if(!refs)return people;
  return people.map(person=>refs.includes(person.ref)?{...person,directoryOnly:true}:person);
}
export function saveDirectoryRefs(node,people) {
  const refs=[...new Set(people.filter(p=>p.directoryOnly&&isFlowMemberRef(p.ref)).map(p=>p.ref))];
  if(refs.length)node.directoryOnlyRefs=refs;
  else delete node.directoryOnlyRefs;
}
export function validateDirectoryRefs(node,path) {
  const refs=node.directoryOnlyRefs;
  if(refs!==undefined&&(!Array.isArray(refs)||refs.length>8||!refs.every(isFlowMemberRef)||new Set(refs).size!==refs.length))
    throw Error(path+' 的通讯录成员标识无效');
}

const recentLimit = 8;
const nameKey = name => name.trim().normalize('NFKC').toLocaleLowerCase();
const named = person => typeof person?.name === 'string' && person.name.trim() && person.name.length <= assigneeNameLimit;

export function isAssigneeAvatar(value) {
  return typeof value === 'string' && value.length <= 32800 &&
    /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

export function projectAssignees(project) {
  return Array.isArray(project?.assignees) ? project.assignees.filter(named) : named(project?.assignee) ? [project.assignee] : [];
}

export function assigneeMarkup(person) {
  if (!named(person)) return '';
  const initial = [...person.name.trim()][0].toLocaleUpperCase();
  const photo=isFlowMemberRef(person.ref)?' data-feishu-photo="'+person.ref+'"':'';
  return '<span class="project-assignee" title="'+esc(person.name)+'"><span class="assignee-avatar" aria-hidden="true"'+photo+'>'+esc(initial)+
    (isAssigneeAvatar(person.avatar) ? '<img src="'+person.avatar+'" alt="" loading="lazy" width="24" height="24">' : '')+
    '</span><span class="assignee-name">'+esc(person.name)+'</span></span>';
}

export function assigneeListMarkup(people, limit=2) {
  if (!people.length) return '';
  const rest = people.length-limit;
  return '<span class="assignee-list" title="'+esc(people.map(person=>person.name).join('、'))+'">'+
    people.slice(0,limit).map(assigneeMarkup).join('')+
    (rest>0?'<span class="assignee-more" aria-label="另有 '+rest+' 人">+'+rest+'</span>':'')+'</span>';
}

export function assigneeFieldMarkup(people, editable) {
  if (!editable && !people.length) return '';
  const label = people.length ? '编辑负责人 · '+people.map(person=>person.name).join('、') : '选择负责人';
  const badges = assigneeListMarkup(people,editable?2:Infinity);
  const value = editable ? '<button type="button" data-assignee-trigger aria-haspopup="dialog" aria-label="'+esc(label)+'">'+
    (badges || '<span class="assignee-empty">＋ 选择</span>')+'</button>' : badges;
  return '<div class="detail-assignee-field"><span>项目负责人</span>'+value+'</div>';
}

async function directoryRequest(origin, connection, url, signal, timeout) {
  if (!connection) throw Error('连接这台 Mac 后可搜索飞书同事。');
  const timer = AbortSignal.timeout(timeout);
  let response;
  try {
    response = await fetch(new URL(url,origin), {cache:'no-store',headers:{Authorization:'Bearer '+connection},
      signal:signal?AbortSignal.any([signal,timer]):timer});
  } catch (error) {
    if (signal?.aborted) throw error;
    throw Error('暂时连不上本机飞书通讯录。');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw Error(result?.error || '暂时无法搜索飞书同事。');
  return result;
}

export function lookupFeishuAssignees(origin, connection, query, signal) {
  return directoryRequest(origin,connection,'/assignees?'+new URLSearchParams({query}),signal,18000);
}

export async function lookupFeishuAvatars(origin, connection, refs) {
  const query = new URLSearchParams(refs.map(ref=>['ref',ref]));
  const {avatars} = await directoryRequest(origin,connection,'/assignees/avatars?'+query,null,11500);
  return avatars || {};
}

function matchingPerson(rows, person) {
  const exact = person.ref && rows.find(row=>row.ref===person.ref);
  if (exact) return exact;
  const sameName = rows.filter(row=>nameKey(row.name)===nameKey(person.name) && !(row.ref && person.ref));
  const sameAvatar = person.avatar && sameName.find(row=>row.avatar===person.avatar);
  if (sameAvatar) return sameAvatar;
  return sameName.length===1 && (!person.avatar || !sameName[0].avatar) ? sameName[0] : undefined;
}

export function mountAssigneePicker({root, getProject, knownPeople, recentStorageKey, beforeOpen, lookup, lookupAvatars, assign, updateAvatars, stageOwners=false, flowNodes=false, planNodes=false, showPhotos, authorizeSearch}) {
  const linked=stageOwners||flowNodes||planNodes;
  const title=stageOwners?'阶段负责人':planNodes?'计划跟进人':flowNodes?'节点负责人':'负责人';
  const triggerSelector=stageOwners?'[data-stage-owner]':planNodes?'[data-plan-assignee]':flowNodes?'[data-flow-assignee]':'[data-assignee-trigger]';
  const titleId=stageOwners?'stage-owner-dialog-title':planNodes?'plan-assignee-dialog-title':flowNodes?'flow-assignee-dialog-title':'assignee-dialog-title';
  const dialog = document.createElement('dialog');
  dialog.className = 'assignee-dialog';
  dialog.setAttribute('aria-labelledby',titleId);
  dialog.innerHTML = '<header><h2 id="'+titleId+'">'+title+'</h2><span class="assignee-count"></span><button type="button" data-assignee-close aria-label="取消选人">×</button></header>'+
    '<div class="assignee-search"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5"/><path d="m12 12 4 4"/></svg><input type="search" aria-label="搜索飞书姓名" placeholder="搜索姓名，或手动添加" autocomplete="off" spellcheck="false" maxlength="'+assigneeNameLimit+'"></div>'+
    '<div class="assignee-picked" aria-label="已选'+title+'"  hidden></div>'+
    (linked?'<button type="button" class="assignee-connect" data-assignee-connect hidden>授权搜索公司同事</button>':'')+
    '<div class="assignee-suggestions" hidden></div><div class="assignee-options" aria-label="可选'+title+'" ></div>'+
    '<p class="assignee-status" role="status" hidden></p><button class="assignee-manual" data-assignee-manual type="button" hidden></button>'+
    '<footer>'+(planNodes?'<label class="plan-notify"><input type="checkbox" data-notify-plan disabled><span>飞书提醒新增跟进人</span></label>':'')+
    '<button type="button" data-assignee-close>取消</button><button class="assignee-done" data-assignee-done type="button">完成</button></footer>';
  document.body.append(dialog);
  const input = dialog.querySelector('input'), options = dialog.querySelector('.assignee-options');
  const picked = dialog.querySelector('.assignee-picked'), count = dialog.querySelector('.assignee-count');
  const suggestions = dialog.querySelector('.assignee-suggestions'), status = dialog.querySelector('[role="status"]');
  const connect=dialog.querySelector('[data-assignee-connect]');
  if(linked)input.placeholder='搜索公司同事，或手动添加';
  const notifyPlan=dialog.querySelector('[data-notify-plan]');
  const manual = dialog.querySelector('[data-assignee-manual]');
  const searchCache = new Map(), avatarTasks = new Map(), loadedAvatars = new Map();
  let projectId = null, trigger, searchTimer, request, people = [], selected = [], initial = [], original = new Set(), composing = false;
  let common = null, recent = [];

  function recentRecord(person) {
    const record = {name:person.name.trim()};
    if (linked?isFlowMemberRef(person.ref):refPattern.test(person.ref || '')) record.ref = person.ref;
    if (linked&&record.ref&&person.directoryOnly) record.directoryOnly=true;
    if (typeof person.department==='string' && person.department.trim()) record.department = person.department.slice(0,96);
    const avatar = withAvatar(person).avatar;
    if (isAssigneeAvatar(avatar)) record.avatar = avatar;
    return record;
  }
  function refreshRecent() {
    if (!recentStorageKey) return;
    try {
      const raw = localStorage.getItem(recentStorageKey);
      if (raw === null) return;
      const rows = JSON.parse(raw);
      if (Array.isArray(rows)) recent = rows.slice(0,recentLimit).filter(named).map(recentRecord);
    } catch {}
  }
  function saveRecent(rows) {
    recent = rows;
    if (!recentStorageKey) return;
    try { localStorage.setItem(recentStorageKey,JSON.stringify(recent)); } catch {}
  }
  function rememberChoices(added) {
    refreshRecent();
    const next = [];
    for (const person of [...added].reverse().concat(recent)) {
      const record = recentRecord(person);
      if (!matchingPerson(next,record)) next.push(record);
      if (next.length===recentLimit) break;
    }
    saveRecent(next);
  }
  function commonPeople() {
    return common ??= knownPeople().filter(named);
  }

  function setStatus(text='') {
    status.textContent = text;
    status.hidden = !text;
  }
  function cancelSearch() {
    clearTimeout(searchTimer);
    request?.abort();
    request = null;
  }
  function withAvatar(person) {
    const avatar = loadedAvatars.get(person.ref) || person.avatar;
    return {...person,avatar};
  }
  function selectedIndex(person) {
    if(linked)return selected.findIndex(item=>item.ref||person.ref?item.ref===person.ref:nameKey(item.name)===nameKey(person.name));
    if (person.ref) {
      const refIndex = selected.findIndex(item=>item.ref===person.ref);
      if (refIndex>=0) return refIndex;
    }
    const name = nameKey(person.name);
    const sameName = selected.map((item,index)=>({item,index}))
      .filter(({item})=>nameKey(item.name)===name && !(person.ref && item.ref));
    const avatar = withAvatar(person).avatar;
    const match = avatar && sameName.find(({item})=>withAvatar(item).avatar===avatar);
    if (match) return match.index;
    const sameOptions = people.filter(row=>nameKey(row.name)===name);
    return sameName.length===1 && !sameName[0].item.avatar && sameOptions.length<=1 ? sameName[0].index : -1;
  }
  function refreshChecks() {
    options.querySelectorAll('[data-assignee-choice]').forEach(row=>{
      row.setAttribute('aria-pressed',String(selectedIndex(people[Number(row.dataset.assigneeChoice)])>=0));
    });
  }
  function renderPicked() {
    count.textContent = selected.length ? '已选 '+selected.length+' 人' : '';
    picked.hidden = !selected.length;
    picked.innerHTML = selected.map((person,index)=>'<button class="assignee-picked-chip" type="button" data-assignee-remove="'+index+
      '" aria-label="移除 '+esc(person.name)+'">'+assigneeMarkup(withAvatar(person))+'<span aria-hidden="true">×</span></button>').join('');
    if(notifyPlan){
      const added=selected.filter(p=>canRemind(p)&&!initial.some(old=>old.ref===p.ref));
      notifyPlan.disabled=!added.length;
      notifyPlan.nextElementSibling.textContent=added.length?'飞书提醒 '+added.length+' 位新增跟进人':'飞书提醒新增跟进人';
      notifyPlan.parentElement.title=added.length?added.map(p=>p.name).join('、'):'仅可提醒已登录过工作台的新增跟进人';
      if(notifyPlan.disabled)notifyPlan.checked=false;
    }
    showPhotos?.(picked);
    refreshChecks();
    updateManual();
  }
  function updateManual() {
    const query = input.value.trim();
    const exists = query && [...people,...selected].some(person=>nameKey(person.name)===nameKey(query));
    manual.hidden = composing || !query || exists;
    manual.textContent = query ? '＋ 手动添加「'+query+'」' : '';
  }
  function showPeople(rows, label='') {
    people = rows;
    suggestions.textContent = label;
    suggestions.hidden = !label || !rows.length;
    options.innerHTML = rows.map((person,index)=>{
      const hint=linked?(person.directoryOnly?'公司同事 · 暂不可提醒':isFlowMemberRef(person.ref)?'飞书成员':'手动填写'):person.department;
      return '<button class="assignee-option" data-assignee-choice="'+index+
      '" type="button" aria-pressed="false">'+assigneeMarkup(withAvatar(person))+
      (hint ? '<span class="assignee-department" title="'+esc(hint)+'">'+esc(hint)+'</span>' : '')+
      '<span class="assignee-check" aria-hidden="true">✓</span></button>';
    }).join('');
    showPhotos?.(options);
    refreshChecks();
    updateManual();
  }
  function refreshImages() {
    function refresh(container,rows,key) {
      container.querySelectorAll('[data-assignee-'+key+']').forEach(el=>{
        const person = rows[Number(el.getAttribute('data-assignee-'+key))];
        if (!person || !loadedAvatars.has(person.ref) || el.querySelector('img')) return;
        el.querySelector('.project-assignee').outerHTML = assigneeMarkup(withAvatar(person));
      });
    }
    if (!dialog.open) return;
    refresh(options,people,'choice');
    refresh(picked,selected,'remove');
    refreshChecks();
  }
  function warmAvatars(rows) {
    if(!lookupAvatars)return;
    const refs = [...new Set(rows.filter(row=>refPattern.test(row.ref || '') && !withAvatar(row).avatar && !avatarTasks.has(row.ref)).map(row=>row.ref))];
    if (!refs.length) return;
    const task = lookupAvatars(refs).then(avatars=>{
      for (const ref of refs) {
        if (isAssigneeAvatar(avatars[ref])) loadedAvatars.set(ref,avatars[ref]);
      }
      while (loadedAvatars.size>160) loadedAvatars.delete(loadedAvatars.keys().next().value);
      refreshImages();
    }).catch(()=>{}).finally(()=>refs.forEach(ref=>avatarTasks.delete(ref)));
    refs.forEach(ref=>avatarTasks.set(ref,task));
  }
  function showResult(result,local,recentMatches) {
    const rows = (Array.isArray(result.people)?result.people:[]).filter(named);
    const remaining = [...rows];
    const first = recentMatches.map(person=>{
      const match = matchingPerson(remaining,person);
      if (!match) return person;
      remaining.splice(remaining.indexOf(match),1);
      if(linked)return match;
      return {...person,...match,avatar:withAvatar(match).avatar || person.avatar};
    });
    const merged=[...first,...remaining];
    const names = new Set(rows.map(person=>nameKey(person.name)));
    const extras=local.filter(person=>linked?!matchingPerson(merged,person):!names.has(nameKey(person.name)));
    showPeople([...merged,...extras],linked&&!input.value.trim()?'最近选择与工作台成员':'');
    if(linked){
      const {state,more}=result;
      connect.hidden=!authorizeSearch||!['connect','permission'].includes(state);
      const notice={
        recent:'输入姓名，可搜索从未登录过工作台的公司同事。',
        connect:'授权后可搜索公司通讯录，已选人员会保留。',
        permission:'飞书搜索需要重新授权。',
        busy:'飞书搜索次数较多，请稍后重试。',
        unavailable:'飞书搜索暂不可用，请稍后重试。'
      }[state];
      setStatus(notice||(state!=='ready'?'暂时无法搜索公司通讯录，请稍后重试。':
        !people.length?'未找到同事，试试完整姓名或手动添加。':
        more?'结果较多，输入完整姓名可缩小范围。':
        people.some(p=>p.directoryOnly)?'未登录过工作台的同事可以选中，暂不能接收飞书提醒。':''));
    }else setStatus(people.length?result.notice:'没有找到匹配的飞书同事。');
    warmAvatars(rows);
  }
  function queueSearch() {
    cancelSearch();
    if(connect){
      connect.hidden=true;
      connect.disabled=false;
      connect.textContent='授权搜索公司同事';
    }
    const query = input.value.trim(), key = nameKey(query);
    setStatus();
    if (!key&&!linked) {
      showPeople(recent.length ? recent : commonPeople(),recent.length ? '最近选择' : '常用'+title);
      return;
    }
    const recentMatches = recent.filter(person=>nameKey(person.name).includes(key));
    const local = commonPeople().filter(person=>nameKey(person.name).includes(key) && !matchingPerson(recentMatches,person));
    showPeople([...recentMatches,...local]);
    if (composing) return;
    if ([...query].length > 50) { setStatus('可手动添加完整姓名。'); return; }
    const cached = searchCache.get(key);
    if (cached && cached.until>Date.now()) { showResult(cached.result,local,recentMatches); return; }
    searchTimer = setTimeout(async () => {
      const controller = request = new AbortController();
      setStatus('正在搜索飞书同事…');
      try {
        const result = await lookup(query,controller.signal);
        if (!dialog.open || request!==controller) return;
        // Linked pickers share the session-scoped cache in workbench-members.
        if(!linked){
          searchCache.delete(key);
          searchCache.set(key,{until:Date.now()+120000,result});
          while (searchCache.size>30) searchCache.delete(searchCache.keys().next().value);
        }
        showResult(result,local,recentMatches);
      } catch (error) {
        if (dialog.open && request===controller) setStatus(error.message);
      }
    }, key?220:0);
  }
  function toggle(person) {
    if (!named(person) || composing) return;
    const index = selectedIndex(person);
    if (index>=0) selected.splice(index,1);
    else {
      const manualIndex=linked&&person.ref?selected.findIndex(item=>!item.ref&&nameKey(item.name)===nameKey(person.name)):-1;
      if(manualIndex>=0)selected[manualIndex]=withAvatar(person);
      else {
        if(linked&&selected.length>=8){setStatus(title+'最多可选 8 人。');return;}
        selected.push(withAvatar(person));
      }
    }
    renderPicked();
  }
  function storedPeople(rows) {
    return rows.map(person=>{
      const value = {name:person.name.trim()}, avatar = withAvatar(person).avatar;
      if (isAssigneeAvatar(avatar)) value.avatar = avatar;
      if(linked&&isFlowMemberRef(person.ref)){
        value.ref=person.ref;
        if(person.directoryOnly)value.directoryOnly=true;
      }
      return value;
    });
  }
  const currentPeople=project=>planNodes?project.assignees:projectAssignees(project);
  function finishSelection() {
    if (!projectId || composing) return;
    const id = projectId, rows = [...selected], values = storedPeople(rows);
    if (JSON.stringify(values)!==JSON.stringify(initial)) {
      // This dialog survives a remote redraw of the source card. Ignore avatar
      // changes but never replace a newer assignment with the original selection.
      const project=getProject(trigger);
      const latest=project?.id===id?storedPeople(currentPeople(project)):null;
      if(!latest||latest.length!==initial.length||latest.some((person,i)=>
        person.name!==initial[i].name||person.ref!==initial[i].ref||person.directoryOnly!==initial[i].directoryOnly)){
        cancelSearch();
        setStatus(title+'已更新，请关闭后重新选择。');
        return;
      }
      if (assign(id,values,trigger,Boolean(notifyPlan?.checked),initial)===false) return;
      const added = rows.filter(person=>!original.has(person));
      if (added.length) rememberChoices(added);
    }
    dialog.close();
    const pending = [...new Set(rows.map(person=>avatarTasks.get(person.ref)).filter(Boolean))];
    if (pending.length) Promise.all(pending).then(()=>{
      const filled = storedPeople(rows);
      if (JSON.stringify(filled)!==JSON.stringify(values)) updateAvatars(id,values,filled);
      const refs = new Set(rows.map(person=>person.ref).filter(Boolean));
      refreshRecent();
      const refreshed = recent.map(person=>refs.has(person.ref)?recentRecord(person):person);
      if (JSON.stringify(refreshed)!==JSON.stringify(recent)) saveRecent(refreshed);
    });
  }

  root.addEventListener('click',event=>{
    const button=event.target.closest(triggerSelector);
    if (!button || dialog.open) return;
    const project = getProject(button);
    if (!project || beforeOpen()===false) return;
    trigger=button;
    projectId = project.id;
    if(notifyPlan)notifyPlan.checked=false;
    selected = currentPeople(project).slice();
    initial = storedPeople(selected);
    original = new Set(selected);
    refreshRecent();
    common = null;
    composing = false;
    input.value = '';
    queueSearch();
    renderPicked();
    dialog.showModal();
    input.focus();
  });
  connect?.addEventListener('click',()=>{
    const current=request;
    if(!current||!authorizeSearch)return;
    authorizeSearch(connect,current.signal,status=>{
      if(!dialog.open||request!==current||status!=='ready')return;
      input.focus();
      queueSearch();
    });
  });
  input.addEventListener('compositionstart',()=>{composing=true;queueSearch();});
  input.addEventListener('compositionend',()=>{composing=false;queueSearch();});
  input.addEventListener('input',event=>{if (!event.isComposing) queueSearch();});
  dialog.addEventListener('keydown',event=>{
    event.stopPropagation();
    if (event.isComposing || composing) return;
    const row = event.target.closest('[data-assignee-choice]');
    if (event.key==='ArrowDown' || event.key==='ArrowUp') {
      const next = event.target===input ? options.firstElementChild :
        event.key==='ArrowDown' ? row?.nextElementSibling : row?.previousElementSibling || (row && input);
      if (next) {event.preventDefault();next.focus();}
    }
    if (event.key==='Enter' && event.target===input) {
      const next = options.firstElementChild || (connect&&!connect.hidden?connect:!manual.hidden&&manual);
      if (next) {event.preventDefault();next.focus();}
    }
  });
  dialog.addEventListener('click',event=>{
    const action = event.target.closest('button');
    if (!action) return;
    if (action.hasAttribute('data-assignee-close')) dialog.close();
    else if (action.hasAttribute('data-assignee-done')) finishSelection();
    else if (action.hasAttribute('data-assignee-remove')) {
      selected.splice(Number(action.dataset.assigneeRemove),1);
      renderPicked();
      input.focus();
    } else if (action.hasAttribute('data-assignee-manual')) {
      toggle({name:input.value.trim()});
      input.value = '';
      queueSearch();
      input.focus();
    } else if (action.hasAttribute('data-assignee-choice')) toggle(people[Number(action.dataset.assigneeChoice)]);
  });
  dialog.addEventListener('close',()=>{
    if (dialog.open) return;
    cancelSearch();
    projectId = null;
    people = [];
    selected = [];
    original.clear();
    options.replaceChildren();
    const candidates=[...root.querySelectorAll(triggerSelector)].filter(button=>
      (!flowNodes||button.dataset.flowAssignee===trigger?.dataset.flowAssignee)&&
      (!planNodes||button.dataset.planAssignee===trigger?.dataset.planAssignee)&&!button.closest('[hidden]'));
    const next=trigger?.closest('.flow-options')?candidates.find(button=>button.closest('.flow-options'))||candidates[0]:candidates[0];
    (trigger?.isConnected&&!trigger.closest('[hidden]')?trigger:next)?.focus({preventScroll:true});
    trigger=null;
  });
}
