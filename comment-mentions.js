import {assigneeMarkup} from './project-assignee.js';
import {searchMembers,showMemberPhotos} from './workbench-members.js';

export function mentionRefs(html) {
  return [...new Set(Array.from(html.matchAll(/<span data-mention-ref="([A-Za-z0-9_-]{43})" contenteditable="false">/g),match=>match[1]))];
}

// The comment keeps all mention tokens. Opt-in belongs to one form and one
// set of new recipients, never to a saved draft or the next comment.
export function syncMentionChoice(form,refs) {
  const previous=new Set(form.dataset.previousMentions.split(' '));
  const added=[...new Set(refs)].filter(ref=>!previous.has(ref)).sort();
  const checkbox=form.querySelector('[data-notify-mentions]');
  const key=added.join(' ');
  if(checkbox.dataset.recipients!==key){
    checkbox.checked=false;
    checkbox.dataset.recipients=key;
  }
  checkbox.disabled=!added.length;
  form.querySelector('[data-mention-hint]').hidden=!added.length;
  return checkbox.checked?added:[];
}

export function updateMentionChoice(editor) {
  const refs=Array.from(editor.querySelectorAll('[data-mention-ref]'),token=>token.dataset.mentionRef);
  syncMentionChoice(editor.closest('form'),refs);
}

// Only replace the query at a collapsed caret. Leave addresses, code and
// existing mentions alone. IMEs may put the query into a separate text node.
function atCaret(editor){
  const selection=window.getSelection();
  if(!selection?.rangeCount||!selection.isCollapsed||!editor.isContentEditable)return;
  const end=selection.anchorNode,offset=selection.anchorOffset;
  if(end.nodeType!==3||!editor.contains(end)||end.parentElement.closest('a,pre,code,[data-mention-ref]'))return;
  let start=end,prefix=end.data.slice(0,offset);
  while(prefix.length<53&&start.previousSibling?.nodeType===3){
    start=start.previousSibling;prefix=start.data+prefix;
  }
  const match=/(?:^|[^\w.%+@-])([@＠]([^\s@＠]{0,50}))$/u.exec(prefix);
  if(!match||/(?:https?:\/\/|www\.)\S*$/i.test(prefix))return;
  let index=prefix.length-match[1].length;
  while(index>=start.length&&start!==end){index-=start.length;start=start.nextSibling;}
  const range=document.createRange();
  range.setStart(start,index);range.setEnd(end,offset);
  return {range,query:match[2]};
}

export function mountCommentMentions(root,signal){
  let open,timer,composing=false;
  const popup=document.createElement('div');
  popup.className='mention-menu';
  popup.id='signed-mention-options';
  popup.setAttribute('role','listbox');
  popup.setAttribute('aria-label','飞书成员');
  if(popup.showPopover)popup.popover='manual';
  const listen=(node,type,fn,capture=false)=>node.addEventListener(type,fn,{capture,signal});
  function close(){
    if(!open)return;
    clearTimeout(timer);
    open.controller.abort();
    open.editor.removeAttribute('aria-controls');
    open.editor.removeAttribute('aria-activedescendant');
    popup.remove();
    open=null;
  }
  function position(){
    if(!open)return;
    if(!open.editor.isConnected)return close();
    const rect=open.range.getBoundingClientRect();
    const view=window.visualViewport;
    const top=view?.offsetTop||0, bottom=top+(view?.height||innerHeight);
    const above=rect.top-top,below=bottom-rect.bottom;
    const up=below<240&&above>below;
    popup.style.maxHeight=Math.max(60,Math.min(260,(up?above:below)-16))+'px';
    popup.style.top=Math.max(top+6,up?rect.top-popup.offsetHeight-6:rect.bottom+6)+'px';
    popup.style.left=Math.max(8,Math.min(rect.left,innerWidth-popup.offsetWidth-8))+'px';
  }
  function activate(i){
    const {people,editor}=open;
    open.active=(i+people.length)%people.length;
    const buttons=popup.querySelectorAll('[role=option]');
    buttons.forEach((btn,index)=>btn.setAttribute('aria-selected',String(open.active===index)));
    const choice=buttons[open.active];
    editor.setAttribute('aria-activedescendant',choice.id);
    choice.scrollIntoView({block:'nearest'});
  }
  function choose(index){
    if(!open)return;
    const {editor,people,range,query}=open,person=people[index];
    close();
    if(!person||!editor.isConnected||!editor.contains(range.startContainer)||range.toString().slice(1)!==query)return;
    const token=document.createElement('span'),space=document.createTextNode('\u00a0');
    token.dataset.mentionRef=person.ref;
    token.contentEditable='false';
    token.textContent='@'+person.name;
    range.deleteContents();range.insertNode(token);token.after(space);
    editor.focus({preventScroll:true});
    window.getSelection().collapse(space,1);
    editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertReplacementText'}));
  }
  function suggest(editor){
    close();
    const result=atCaret(editor);
    if(!result)return;
    const current=open={...result,editor,controller:new AbortController(),people:[],active:0};
    popup.textContent='正在查找飞书成员…';
    editor.closest('.rich-editor').append(popup);
    popup.showPopover?.();
    editor.setAttribute('aria-controls',popup.id);
    position();
    timer=setTimeout(async()=>{
      try{
        const {people}=await searchMembers(current.query,current.controller.signal);
        if(current!==open)return;
        current.people=people;
        popup.innerHTML=people.map((person,i)=>'<button type="button" tabindex="-1" role="option" id="mention-'+i+'" data-mention-index="'+i+'">'+assigneeMarkup(person)+'</button>').join('')+
          '<div class="mention-note">'+(people.length?'选中后可勾选飞书通知':'未找到成员，仅可 @ 已登录过工作台的同事')+'</div>';
        showMemberPhotos(popup);
        position();
        if(people.length)activate(0);
      }catch{
        if(current===open){popup.textContent='暂时无法查询飞书成员，请稍后重试。';position();}
      }
    },current.query?130:0);
  }
  function input(event){
    const editor=event.target.closest('[data-rich-mentions]');
    if(!editor||event.isComposing||composing)return;
    updateMentionChoice(editor);
    if(['insertFromPaste','historyUndo','historyRedo'].includes(event.inputType))return close();
    suggest(editor);
  }
  listen(root,'input',input);
  listen(root,'compositionstart',event=>{if(event.target.matches('[data-rich-mentions]')){composing=true;close();}});
  listen(root,'compositionend',event=>{composing=false;input(event);});
  listen(root,'keydown',event=>{
    if(!open||event.target!==open.editor||event.isComposing||composing)return;
    const key=event.key;
    if(key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
    if(!open.people.length||!['ArrowDown','ArrowUp','Enter','Tab'].includes(key)||event.shiftKey||event.ctrlKey||event.metaKey)return;
    event.preventDefault();event.stopPropagation();
    if(key==='Enter'||key==='Tab')choose(open.active);
    else activate(open.active+(key==='ArrowDown'?1:-1));
  },true);
  listen(root,'mousedown',event=>{if(event.target.closest('[data-start-mention]'))event.preventDefault();});
  listen(root,'click',event=>{
    const button=event.target.closest('[data-start-mention]');
    if(!button)return;
    const editor=button.form.querySelector('[data-rich-mentions]'),selection=window.getSelection();
    const old=selection.rangeCount&&editor.contains(selection.anchorNode)?selection.getRangeAt(0).cloneRange():null;
    if(!editor.isContentEditable)editor.click();
    editor.focus();
    const range=old||document.createRange();
    if(!old)range.selectNodeContents(editor);
    range.collapse(false);selection.removeAllRanges();selection.addRange(range);
    const before=range.startContainer.data?.slice(0,range.startOffset)||'';
    document.execCommand('insertText',false,/[\w.%+@-]$/.test(before)?' @':'@');
  });
  listen(popup,'mousedown',event=>event.preventDefault());
  listen(popup,'click',event=>{
    const option=event.target.closest('[data-mention-index]');
    if(option){event.stopPropagation();choose(Number(option.dataset.mentionIndex));}
  });
  listen(document,'pointerdown',event=>{if(open&&!popup.contains(event.target))close();},true);
  listen(document,'selectionchange',()=>{
    if(!open)return;
    const selection=window.getSelection();
    if(!selection.isCollapsed||selection.anchorNode!==open.range.endContainer||selection.anchorOffset!==open.range.endOffset)close();
  });
  listen(root,'focusout',event=>{if(event.target===open?.editor&&!popup.contains(event.relatedTarget))close();});
  listen(root,'submit',close,true);
  listen(root,'scroll',event=>{if(open&&!popup.contains(event.target))position();},true);
  listen(window,'resize',position);
  if(window.visualViewport)listen(window.visualViewport,'resize',position);
  signal.addEventListener('abort',close,{once:true});
}
