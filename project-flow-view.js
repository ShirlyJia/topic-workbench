import {readProjectFlow, renameFlowNode, insertFlowNode, removeFlowNode, moveFlowNode, setCurrentFlowNode, setFlowNodeClosing, setFlowNodeReminder} from './project-flow.js';
import {isFlowMemberRef} from './project-assignee.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const titleWidth = value => Math.max(28, Math.min(190, [...String(value)].reduce((sum,c)=>sum+(/[\u0000-\u00ff]/.test(c)?6:12),0)+4));
const ellipsis='<span class="flow-menu-dots" aria-hidden="true"></span>';
const dot='<span class="flow-dot" aria-hidden="true"></span>';

function flowOwners(node,editable) {
  const people=node.assignees||[];
  if(!people.length)return '';
  const title=esc('负责人 · '+people.map(person=>person.name).join('、'));
  const caption=esc(people[0].name)+(people.length>1?' +'+(people.length-1):'');
  if(!editable)return '<span class="flow-owners" title="'+title+'">'+caption+'</span>';
  return '<button type="button" class="flow-owners" data-flow-assignee="'+esc(node.id)+'" title="'+title+'" aria-label="'+esc(node.title)+' · '+title+'">'+caption+'</button>';
}

function contents(project,editable) {
  const flow=readProjectFlow(project), current=flow.nodes.findIndex(node=>node.id===flow.currentId);
  if(!editable&&!flow.nodes.length)return '';
  const addButton=editable?'<button type="button" class="flow-add-button" data-flow-add="" aria-label="添加节点" title="添加节点"><span class="flow-add-symbol" aria-hidden="true">＋</span>'+
    (flow.nodes.length?'':'<span>添加节点</span>')+'</button>':'';
  return '<div class="flow-rail" role="list" aria-label="项目流程节点">'+flow.nodes.map((node,index)=>{
    const active=node.id===flow.currentId, passed=current>=0&&index<current;
    const name=esc(node.title), id=esc(node.id);
    return '<div class="flow-node'+(active?' current':'')+(passed?' passed':'')+'" role="listitem" data-flow-node="'+id+'">'+
      '<div class="flow-pill">'+(editable?
        '<button type="button" class="flow-dot-button" data-flow-current="'+id+'" aria-label="设为当前节点：'+name+'" aria-pressed="'+active+'" title="'+(node.closesProject?'切到此节点并结束项目':'设为当前节点')+'">'+dot+'</button>'+
        '<input class="flow-title" data-flow-title="'+id+'" aria-label="节点名称：'+name+'" title="点击改名，按 Enter 添加下一节点" value="'+name+'" maxlength="120" style="width:'+titleWidth(node.title)+'px">'+
        flowOwners(node,true)+'<button type="button" class="flow-options-toggle" data-flow-options="'+id+'" data-flow-drag="'+id+'" draggable="true" aria-haspopup="dialog" aria-controls="projectFlowSettings" aria-label="'+name+'的节点设置" title="节点设置，按住可拖动排序" aria-expanded="false">'+ellipsis+'</button>'
        :'<span class="flow-node-label"'+(active?' aria-current="step"':'')+'>'+dot+name+'</span>'+flowOwners(node,false))+
      '</div></div>';
  }).join('')+(addButton?'<div class="flow-add-slot" role="listitem">'+addButton+'</div>':'')+'</div>'+
    (editable?'<div id="projectFlowSettings" class="flow-options" popover="manual" role="dialog" aria-labelledby="projectFlowSettingsTitle" hidden></div><p class="flow-save-error" role="status" hidden></p>':'');
}

function settingsMarkup(node,index,total,current) {
  const id=esc(node.id),people=node.assignees||[],linked=people.some(person=>isFlowMemberRef(person.ref));
  const owners=esc(people.map(person=>person.name).join('、'));
  return '<header class="flow-settings-head"><h3 id="projectFlowSettingsTitle">'+esc(node.title)+'</h3>'+
    (current?'<span class="flow-settings-current">当前节点</span>':'')+
    '<button type="button" class="flow-settings-close" data-flow-close-options aria-label="关闭节点设置">×</button></header>'+
    '<div class="flow-settings-fields"><button type="button" class="flow-setting flow-owner-setting" data-flow-assignee="'+id+'" aria-label="'+(people.length?'修改负责人':'选择负责人')+'"'+(owners?' aria-description="'+owners+'"':'')+'>'+
      '<span class="flow-setting-title">负责人</span><span class="flow-owner-value"'+(owners?' title="'+owners+'"':'')+'>'+(owners||'选择')+'</span><span class="flow-setting-chevron" aria-hidden="true">›</span></button>'+
    '<label class="flow-setting flow-reminder-setting"><span><span class="flow-setting-title">飞书提醒</span>'+
      '<small id="projectFlowReminderHint">'+(linked?'进入此节点时通知负责人':'选择飞书成员后可开启')+'</small></span>'+
      '<input type="checkbox" role="switch" aria-label="进入时飞书提醒" aria-describedby="projectFlowReminderHint" data-flow-reminder="'+id+'"'+(node.notifyOnEntry?' checked':'')+(linked?'':' disabled')+'></label></div>'+
    '<div class="flow-node-actions"><div class="flow-edit-actions" role="group" aria-label="节点操作">'+
      '<button type="button" data-flow-rename="'+id+'">改名</button><div class="flow-symbol-actions">'+
      '<button type="button" data-flow-add="'+id+'" aria-label="添加下一节点" title="添加下一节点"><span aria-hidden="true">＋</span></button>'+
      '<button type="button" data-flow-move="'+id+'" data-step="-1" aria-label="前移" title="前移"'+(index===0?' disabled':'')+'><span aria-hidden="true">‹</span></button>'+
      '<button type="button" data-flow-move="'+id+'" data-step="1" aria-label="后移" title="后移"'+(index===total-1?' disabled':'')+'><span aria-hidden="true">›</span></button></div></div>'+
      '<div class="flow-action-footer"><label class="flow-setting flow-ending-setting" title="进入此节点时结束项目"><input type="checkbox" data-flow-closing="'+id+'"'+(node.closesProject?' checked':'')+'><span>结束节点</span></label>'+
      '<button type="button" class="flow-remove-button" data-flow-remove="'+id+'">删除节点</button></div></div>';
}

export function flowMarkup(project,{editable=true}={}) {
  return '<section class="project-flow" data-project-flow="'+esc(project.id)+'" aria-label="项目流程"'+(editable?'':' data-flow-readonly')+'>'+contents(project,editable)+'</section>';
}

/** Owns only the embedded strip. Project facts and persistence remain with the app. */
export function mountProjectFlow(root,{getProject,mutate,toast=()=>{},onChange=()=>{},onPendingChange=()=>{},canAutoSave=()=>true}={}) {
  const host=root?.matches?.('[data-project-flow]')?root:root?.querySelector('[data-project-flow]');
  if(!host||host.hasAttribute('data-flow-readonly'))return {flush:()=>true,destroy:()=>{}};
  const owner=host.dataset.projectFlow, controller=new AbortController();
  let committing=false, destroyed=false, dragging=null, saveTimer;
  const project=()=>{const value=getProject();return value?.id===owner?value:null;};
  const listen=(name,fn)=>host.addEventListener(name,fn,{signal:controller.signal});
  const error=message=>{const target=host.querySelector('.flow-save-error');if(target){target.textContent=message;target.hidden=!message;}if(message)toast(message);};
  const settings=()=>host.querySelector('.flow-options');
  const optionButton=id=>[...host.querySelectorAll('[data-flow-options]')].find(button=>button.dataset.flowOptions===id);
  const titleInput=id=>[...host.querySelectorAll('[data-flow-title]')].find(input=>input.dataset.flowTitle===id);
  function focusTitle(id,select=false) {
    const input=titleInput(id);
    if(!input)return;
    input.focus({preventScroll:true});
    if(select)input.select();
    input.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function refresh(focusId=null,select=false) {
    const value=project();if(!value||destroyed||!host.isConnected)return;
    const rail=host.querySelector('.flow-rail'),scroll=rail?.scrollLeft||0;
    closeOptions();
    host.innerHTML=contents(value,true);
    const nextRail=host.querySelector('.flow-rail');if(nextRail)nextRail.scrollLeft=scroll;
    if(focusId)focusTitle(focusId,select);
  }
  function commit(input, {automatic=false} = {}) {
    if(!input?.dataset.flowPending)return true;
    clearTimeout(saveTimer);
    if(input.dataset.flowComposing==='true'){error('请完成输入后再切换。');return false;}
    const value=project();if(!value)return false;
    const next=input.value.trim();
    if(!next){input.setAttribute('aria-invalid','true');onPendingChange();error('请填写节点名称，或从节点选项中删除。');return false;}
    let ok=false;committing=true;
    try {ok=mutate(()=>renameFlowNode(project(),input.dataset.flowTitle,next),'',{keepDetail:true})!==false;}
    catch(failure){error(failure.message||'节点名称未保存');}
    finally{committing=false;}
    if(!ok){error('节点修改尚未保存，请重试。');return false;}
    delete input.dataset.flowPending;input.removeAttribute('aria-invalid');
    if(!automatic)input.value=next;
    input.style.width=titleWidth(input.value)+'px';error('');onPendingChange();
    // Do not replace the focused input on blur: a following toolbar click must retain its target.
    input.setAttribute('aria-label','节点名称：'+next);
    const node=input.closest('[data-flow-node]');
    node?.querySelector('[data-flow-current]')?.setAttribute('aria-label','设为当前节点：'+next);
    node?.querySelector('[data-flow-options]')?.setAttribute('aria-label',next+'的节点设置');
    onChange({kind:'rename',project:project(),nodeId:input.dataset.flowTitle});
    return true;
  }
  function flush(exceptId=null) {
    if(committing||destroyed)return true;
    let ok=true;for(const input of host.querySelectorAll('[data-flow-pending]'))if(input.dataset.flowTitle!==exceptId&&!commit(input))ok=false;
    return ok;
  }
  function change(kind,nodeId,operation,{focus=null,select=false,skipPendingId=null}={}) {
    if(!flush(skipPendingId)||!project())return false;
    let ok=false,result;committing=true;
    try {ok=mutate(()=>{result=operation(project());},'',{keepDetail:true})!==false;}
    catch(failure){error(failure.message||'流程修改未保存');}
    finally{committing=false;}
    if(!ok){error('流程修改尚未保存，请重试。');return false;}
    refresh(typeof focus==='function'?focus(result):focus,select);
    onChange({kind,project:project(),nodeId:result?.id||nodeId});return true;
  }
  function add(after) {
    return change('add',after,p=>insertFlowNode(p,after||null),{focus:result=>result.id,select:true});
  }
  function move(id,step) {
    const flow=readProjectFlow(project()),index=flow.nodes.findIndex(node=>node.id===id),next=index+step;
    if(index<0||next<0||next>=flow.nodes.length)return false;
    const panel=settings(),keepOpen=!panel.hidden&&panel.dataset.node===id;
    const saved=change('move',id,p=>moveFlowNode(p,id,next),{focus:keepOpen?null:id});
    if(saved&&keepOpen){
      showOptions(id);
      const panel=settings();
      const nextAction=panel.querySelector('[data-step="'+step+'"]:enabled')||panel.querySelector('[data-flow-move]:enabled');
      nextAction?.focus({preventScroll:true});
    }
    return saved;
  }
  function closeOptions(restoreFocus=false) {
    const panel=settings();
    if(!panel||panel.hidden)return;
    const trigger=optionButton(panel.dataset.node);
    trigger?.setAttribute('aria-expanded','false');
    if(typeof panel.hidePopover==='function'&&panel.matches(':popover-open'))panel.hidePopover();
    panel.hidden=true;
    if(restoreFocus)trigger?.focus({preventScroll:true});
  }
  function positionOptions() {
    const panel=settings();
    if(!panel||panel.hidden)return;
    const trigger=optionButton(panel.dataset.node);
    if(!trigger){closeOptions();return;}
    const anchor=trigger.getBoundingClientRect(),rail=trigger.closest('.flow-rail').getBoundingClientRect();
    const scroller=host.closest('.detail-body')?.getBoundingClientRect();
    if(anchor.right<=rail.left||anchor.left>=rail.right||(scroller&&(anchor.bottom<=scroller.top||anchor.top>=scroller.bottom))){
      closeOptions();return;
    }
    const viewport=window.visualViewport,padding=10,gap=6;
    const left=(viewport?.offsetLeft||0)+padding,top=(viewport?.offsetTop||0)+padding;
    const right=left+(viewport?.width||innerWidth)-2*padding,bottom=top+(viewport?.height||innerHeight)-2*padding;
    const width=Math.min(262,right-left);
    const nodeLeft=trigger.closest('[data-flow-node]').getBoundingClientRect().left;
    panel.style.width=width+'px';
    panel.style.left=Math.max(left,Math.min(Math.max(nodeLeft,rail.left),right-width))+'px';
    const below=bottom-anchor.bottom-gap,above=anchor.top-top-gap;
    const placeBelow=below>=panel.scrollHeight||below>=above;
    panel.style.maxHeight=Math.min(bottom-top,Math.max(130,placeBelow?below:above))+'px';
    const y=placeBelow?anchor.bottom+gap:anchor.top-gap-panel.offsetHeight;
    panel.style.top=Math.max(top,Math.min(y,bottom-panel.offsetHeight))+'px';
  }
  function showOptions(id,{focus=false}={}) {
    const value=project(),trigger=optionButton(id);
    if(!value||!trigger)return;
    const flow=readProjectFlow(value),index=flow.nodes.findIndex(node=>node.id===id);
    if(index<0)return;
    closeOptions();
    const panel=settings();
    panel.dataset.node=id;
    panel.innerHTML=settingsMarkup(flow.nodes[index],index,flow.nodes.length,id===flow.currentId);
    trigger.scrollIntoView({block:'nearest',inline:'nearest'});
    panel.hidden=false;
    if(typeof panel.showPopover==='function')panel.showPopover();
    positionOptions();
    if(panel.hidden)return;
    trigger.setAttribute('aria-expanded','true');
    if(focus)panel.querySelector('[data-flow-assignee]')?.focus({preventScroll:true});
  }
  function scheduleSave(input) {
    clearTimeout(saveTimer);
    onPendingChange();
    if(input.dataset.flowComposing==='true')return;
    saveTimer=setTimeout(()=>{
      if(destroyed||!host.contains(input)||!input.dataset.flowPending)return;
      if(!input.value.trim()){input.setAttribute('aria-invalid','true');onPendingChange();return;}
      if(!canAutoSave()){scheduleSave(input);return;}
      commit(input,{automatic:true});
    },700);
  }
  listen('input',event=>{
    const input=event.target.closest('[data-flow-title]');if(!input)return;
    input.dataset.flowPending='true';input.style.width=titleWidth(input.value)+'px';input.removeAttribute('aria-invalid');scheduleSave(input);
  });
  listen('compositionstart',event=>{
    if(!event.target.matches('[data-flow-title]'))return;
    event.target.dataset.flowComposing='true';clearTimeout(saveTimer);onPendingChange();
  });
  listen('compositionend',event=>{
    if(!event.target.matches('[data-flow-title]'))return;
    delete event.target.dataset.flowComposing;
    event.target.dataset.flowPending='true';scheduleSave(event.target);
  });
  listen('focusout',event=>{if(event.target.matches('[data-flow-title]'))commit(event.target);});
  listen('keydown',event=>{
    event.stopPropagation();
    const input=event.target.closest('[data-flow-title]'),id=input?.dataset.flowTitle||event.target.closest('[data-flow-node]')?.dataset.flowNode;
    if(event.isComposing||input?.dataset.flowComposing==='true')return;
    if(!input&&event.key==='Escape'&&!settings().hidden){event.preventDefault();closeOptions(true);return;}
    if(event.altKey&&['ArrowLeft','ArrowRight'].includes(event.key)&&id){event.preventDefault();move(id,event.key==='ArrowLeft'?-1:1);return;}
    if(!input)return;
    if(event.key==='Escape'){
      event.preventDefault();const saved=readProjectFlow(project()).nodes.find(node=>node.id===id);if(saved)input.value=saved.title;
      clearTimeout(saveTimer);delete input.dataset.flowPending;input.removeAttribute('aria-invalid');input.style.width=titleWidth(input.value)+'px';error('');onPendingChange();input.blur();return;
    }
    if(event.key==='Enter'){event.preventDefault();if(commit(input))add(id);return;}
  });
  // Keep a pointer click from disappearing when the title's blur commit runs.
  listen('mousedown',event=>{if(document.activeElement?.matches('[data-flow-title]')&&event.target.closest('button[data-flow-add],button[data-flow-move],button[data-flow-current],button[data-flow-remove]'))event.preventDefault();});
  listen('click',event=>{
    const button=event.target.closest('button');if(!button||button.hasAttribute('data-flow-assignee'))return;
    event.stopPropagation();
    if(button.hasAttribute('data-flow-add')){add(button.dataset.flowAdd);return;}
    if(button.hasAttribute('data-flow-current')){change('current',button.dataset.flowCurrent,p=>setCurrentFlowNode(p,button.dataset.flowCurrent));return;}
    if(button.hasAttribute('data-flow-move')){move(button.dataset.flowMove,Number(button.dataset.step));return;}
    if(button.hasAttribute('data-flow-options')){
      const id=button.dataset.flowOptions,panel=settings();
      if(!panel.hidden&&panel.dataset.node===id)closeOptions(true);
      else if(flush())showOptions(id,{focus:true});
      return;
    }
    if(button.hasAttribute('data-flow-rename')){closeOptions();focusTitle(button.dataset.flowRename,true);return;}
    if(button.hasAttribute('data-flow-remove')){change('remove',button.dataset.flowRemove,p=>removeFlowNode(p,button.dataset.flowRemove),{skipPendingId:button.dataset.flowRemove});return;}
    if(button.hasAttribute('data-flow-close-options'))closeOptions(true);
  });
  listen('change',event=>{
    const input=event.target.closest('[data-flow-closing],[data-flow-reminder]');if(!input)return;
    const checked=input.checked;
    const reminder=input.hasAttribute('data-flow-reminder'),id=reminder?input.dataset.flowReminder:input.dataset.flowClosing;
    const update=reminder?setFlowNodeReminder:setFlowNodeClosing;
    if(change(reminder?'reminder':'closing',id,p=>update(p,id,checked))){
      showOptions(id);
      settings().querySelector(reminder?'[data-flow-reminder]':'[data-flow-closing]')?.focus({preventScroll:true});
    }else input.checked=!checked;
  });
  listen('dragstart',event=>{
    const handle=event.target.closest('[data-flow-drag]');if(!handle)return;
    if(!flush()){event.preventDefault();return;}
    closeOptions();
    dragging=handle.dataset.flowDrag;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',dragging);handle.closest('.flow-node').classList.add('dragging');
  });
  listen('dragover',event=>{
    if(!dragging)return;const target=event.target.closest('[data-flow-node]');if(!target)return;
    event.preventDefault();event.dataTransfer.dropEffect='move';host.querySelectorAll('.drop-target').forEach(el=>el.classList.remove('drop-target'));if(target.dataset.flowNode!==dragging)target.classList.add('drop-target');
  });
  listen('drop',event=>{
    if(!dragging)return;event.preventDefault();event.stopPropagation();
    const id=dragging,target=event.target.closest('[data-flow-node]')?.dataset.flowNode;dragging=null;
    const index=readProjectFlow(project()).nodes.findIndex(node=>node.id===target);
    host.querySelectorAll('.dragging,.drop-target').forEach(el=>el.classList.remove('dragging','drop-target'));
    if(target&&target!==id&&index>=0)change('move',id,p=>moveFlowNode(p,id,index),{focus:id});
  });
  listen('dragend',()=>{dragging=null;host.querySelectorAll('.dragging,.drop-target').forEach(el=>el.classList.remove('dragging','drop-target'));});
  const signal=controller.signal;
  function dismissOutside(event){
    const panel=settings(),target=event.target;
    if(!panel||panel.hidden||panel.contains(target)||target.closest?.('.assignee-dialog[open]'))return;
    const trigger=target.closest?.('[data-flow-options]');
    if(!trigger||!host.contains(trigger))closeOptions();
  }
  document.addEventListener('pointerdown',dismissOutside,{capture:true,signal});
  document.addEventListener('focusin',dismissOutside,{signal});
  window.addEventListener('resize',positionOptions,{passive:true,signal});
  window.addEventListener('scroll',event=>{if(event.target!==settings())positionOptions();},{capture:true,passive:true,signal});
  window.visualViewport?.addEventListener('resize',positionOptions,{passive:true,signal});
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(positionOptions):null;
  resize?.observe(host);
  return {flush,showOptions,destroy(){destroyed=true;clearTimeout(saveTimer);closeOptions();resize?.disconnect();controller.abort();}};
}
