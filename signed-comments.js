import {commentHTML,readComment,commentThreads} from './comment-threads.js';
import {mentionRefs,mountCommentMentions,syncMentionChoice,updateMentionChoice} from './comment-mentions.js';
import {richEditorMarkup,mountRichEditors,destroyRichEditors,flushRichEditors,readRichEditor,richHasContent,richHTML} from './rich-text.js';
import {currentWorkbenchAccount,feishuAvatarSource,openWorkbenchAccount,requestWorkbenchComments} from './workspace-account.js?v=20261127-login-entry';

const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const imageData = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

function identity(actor) {
  const name=actor?.name || '飞书成员', value=actor?.avatar;
  const source = typeof value==='string' && value.length<=32800 && imageData.test(value) ? value : feishuAvatarSource(value);
  return '<span class="signed-identity"><span class="signed-avatar" aria-hidden="true">'+esc([...name][0])+
    (source?'<img alt="" referrerpolicy="no-referrer" src="'+esc(source)+'">':'')+'</span><span>'+esc(name)+'</span></span>';
}

function formMarkup(draft,{account,editing=false,previous=[],replyLabel=''}={}) {
  const label=replyLabel || (editing?'编辑留言':'记录新信息');
  const kind=editing?'signed-edit':replyLabel?'signed-reply':'signed-new';
  const title=replyLabel?'':'<input name="title" aria-label="记录标题" maxlength="120" placeholder="标题（选填）" value="'+esc(draft.title)+'">';
  return '<form class="comment-composer'+(replyLabel?' reply-composer':'')+'" data-previous-mentions="'+previous.join(' ')+'" data-'+kind+'><div class="inline-field">'+
    richEditorMarkup({label,value:draft.text,html:draft.html,placeholder:replyLabel?label+'…':'记下想法，输入 @ 提及同事…',collapsible:kind==='signed-new',mentions:true})+
    '<button type="button" data-start-mention title="提及飞书成员" aria-label="提及飞书成员">@</button>'+
    '</div><label data-mention-hint hidden><input type="checkbox" data-notify-mentions autocomplete="off" disabled><span>通过飞书通知本次新提及的同事</span></label>'+
    '<div class="comment-compose-actions">'+(account?identity(account):'')+title+
    (replyLabel?'<button type="button" data-reply-format aria-label="文字格式" title="文字格式" aria-expanded="false">Aa</button><span class="reply-label">'+esc(label)+'</span>':'')+
    (editing||replyLabel?'<button type="button" class="signed-cancel" data-signed-cancel>取消</button>':'')+
    '<button type="submit">'+(editing?'保存':replyLabel?'发送回复':'记一条 ↗')+'</button></div></form>';
}

function replyButton(id) {
  return '<button type="button" data-signed-reply-to="'+esc(id)+'" aria-expanded="false">'+
    '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3-4 4 4 4M2 7h7a5 5 0 0 1 5 5v1"/></svg>回复</button>';
}

function replyContext(record,byId) {
  const ref=record.reply;
  if (!ref || ref.toId===ref.rootId) return '';
  const parent=byId.get(ref.toId);
  if (parent?.reply?.rootId!==ref.rootId) return '<span class="reply-context">回复暂不可见的留言</span>';
  return '<button type="button" class="reply-context" data-signed-jump="'+esc(parent.id)+'">回复 '+esc(parent.actor?.name||'飞书成员')+'</button>';
}

function cardMarkup(record,view,children='') {
  if (record.missing) return '<article class="comment-entry"><span class="reply-unavailable">原评论已删除或暂不可见</span>'+children+'</article>';
  const {data,byId}=view, edit=data.edit?.id===record.id?data.edit:null;
  const time = Number.isFinite(Date.parse(record.createdAt)) ?
    '<time datetime="'+esc(record.createdAt)+'">'+esc(date.format(new Date(record.createdAt)))+'</time>':'';
  const actions = edit?'':'<div class="comment-actions cloud-comment-actions">'+replyButton(record.id)+
    (record.canEdit?'<button type="button" data-signed-edit-id="'+esc(record.id)+'">编辑</button>'+
    '<button type="button" data-signed-remove="'+esc(record.id)+'" aria-label="删除这条留言">删除</button>':'')+'</div>';
  const body=edit?formMarkup(edit,{editing:true,previous:mentionRefs(record.html||''),replyLabel:record.reply?'编辑回复':''}):
    (record.title?'<strong class="signed-title">'+esc(record.title)+'</strong>':'')+
    '<div class="signed-comment-body rich-content">'+richHTML(record.html,record.body,{mentions:true})+'</div>';
  return '<article class="signed-comment '+(record.reply?'signed-reply':'comment-entry')+'" data-signed-id="'+esc(record.id)+'"><header><div class="comment-meta">'+
    identity(record.actor)+replyContext(record,byId)+time+'</div>'+actions+'</header>'+body+children+'</article>';
}

const cardOrder = (a,b)=>b.createdAt.localeCompare(a.createdAt);
const composeForm = view=>view.host.querySelector('[data-signed-new]');
const readForm = form=>({...readRichEditor(form.querySelector('.rich-editor-input')),title:form.elements.namedItem('title')?.value||''});

export function createSignedComments({notify}) {
  const projects = new Map();
  let active = null;

  function status(view,message='',retry=false) {
    const node=view.host.querySelector('[data-signed-status]');
    node.querySelector('span').textContent=message;
    node.querySelector('button').hidden=!retry;
    node.hidden=!message;
  }

  function capture(view) {
    const form=composeForm(view), editing=view.pool.querySelector('[data-signed-edit]');
    const reply=view.pool.querySelector('[data-signed-reply]');
    if (reply && view.data.reply) Object.assign(view.data.reply,readForm(reply));
    if (form) view.data.draft=readForm(form);
    if (editing && view.data.edit) Object.assign(view.data.edit,readForm(editing));
  }

  function wireRich(root) {
    root.querySelectorAll('.signed-avatar img').forEach(image=>{
      if (image.complete && !image.naturalWidth) image.remove();
      else image.addEventListener('error',()=>image.remove(),{once:true});
    });
    mountRichEditors(root,{onError:notify});
    root.querySelectorAll('[data-rich-mentions]').forEach(updateMentionChoice);
  }

  function renderComposer(view) {
    const account=currentWorkbenchAccount();
    if (view.localComposer) view.localComposer.hidden=Boolean(account);
    destroyRichEditors(view.host);
    const login=!account && !view.localComposer ? '<button type="button" data-signed-login>飞书登录后留言</button>' : '';
    view.host.innerHTML=(account?formMarkup(view.data.draft,{account}):login)+
      '<div class="signed-comment-status" data-signed-status hidden><span role="status"></span><button type="button" data-signed-retry hidden>重试</button></div>';
    wireRich(view.host);
    if (view.data.error) status(view,view.data.error,true);
    else if (view.data.busy) status(view,'正在保存留言…');
  }

  // Only mount one inline editor. Switching recipients should leave the other
  // comments, pending images and the main composer in place.
  function mountReply(view,button) {
    const {reply}=view.data;
    const slot=view.legacy.get(reply.toId)?.thread;
    const holder=slot||button.closest('[data-signed-id]');
    const label=slot?'回复这条记录':'回复 '+(view.byId.get(reply.toId)?.actor?.name||'飞书成员');
    const children=holder.querySelector(':scope > .signed-replies');
    (children||holder).insertAdjacentHTML(children?'beforebegin':'beforeend',formMarkup(reply,{replyLabel:label}));
    button.setAttribute('aria-expanded','true');
    wireRich(holder.querySelector(':scope > [data-signed-reply]'));
  }

  function unmountReply(view) {
    const form=view.pool.querySelector('[data-signed-reply]');
    if (!form) return;
    const button=view.pool.querySelector('[data-signed-reply-to][aria-expanded=true]');
    button?.setAttribute('aria-expanded','false');
    destroyRichEditors(form);
    form.remove();
    return button;
  }

  function locate(view,id,block='center') {
    const item=[...view.pool.querySelectorAll('[data-signed-id]')].find(node=>node.dataset.signedId===id);
    if (!item) return notify('这条留言已被删除或无法查看。');
    item.scrollIntoView({block});
    item.classList.add('member-link-target');
    item.addEventListener('animationend',()=>item.classList.remove('member-link-target'),{once:true});
  }

  function renderList(view) {
    const {data,list,legacy}=view;
    view.refreshDeferred=false;
    const {roots,replies,byId}=commentThreads(data.entries,legacy);
    view.byId=byId;
    const children=id=>{
      const rows=replies.get(id);
      if (!rows) return '';
      return '<section class="signed-replies" aria-label="回复">'+rows.map(row=>cardMarkup(row,view)).join('')+'</section>';
    };
    destroyRichEditors(list);
    list.innerHTML=roots.map(row=>cardMarkup(row,view,children(row.id))).join('');
    wireRich(list);
    for (const [id,{actions,thread}] of legacy) {
      actions.innerHTML=currentWorkbenchAccount()?replyButton(id):'';
      destroyRichEditors(thread);
      thread.innerHTML=children(id);
      if (thread.childElementCount) wireRich(thread);
    }
    if (data.reply) {
      const trigger=view.pool.querySelector('[data-signed-reply-to="'+CSS.escape(data.reply.toId)+'"]');
      if (trigger) mountReply(view,trigger);
      else data.reply=null;
    }
    if(view.target&&data.loaded&&!view.waiting){
      locate(view,view.target);
      view.target=null;
    }
  }

  async function load(view) {
    const {data,pid}=view;
    if (data.loading || data.busy) return;
    data.loading=true;
    const revision=data.revision;
    try {
      const {comments}=await requestWorkbenchComments('projects/'+encodeURIComponent(pid)+'/comments');
      if (revision!==data.revision || data.busy) return;
      data.entries=Array.isArray(comments)?comments.map(readComment):[];
      data.loaded=Date.now();
      data.error='';
      if (active?.data===data) {
        active.waiting=false;
        // A slow refresh must not replace a live editor, IME or pending image.
        if (data.edit || data.reply) active.refreshDeferred=true;
        else renderList(active);
        status(active);
      }
    } catch (e) {
      if (revision!==data.revision || data.busy) return;
      data.error=e.message;
      if (active?.data===data) status(active,data.error,true);
    } finally {
      data.loading=false;
      if (revision!==data.revision && !data.loaded && !data.busy && active?.data===data) load(active);
    }
  }

  async function write(view,form,removeId) {
    const {data,pid}=view, edit=form?.hasAttribute('data-signed-edit')?data.edit:null;
    const reply=form?.hasAttribute('data-signed-reply')?data.reply:null;
    if (data.busy || !currentWorkbenchAccount() || !flushRichEditors(view.pool) || (form && !flushRichEditors(form))) return;
    const draft=form?readForm(form):null;
    if (draft && !richHasContent(draft)) {
      notify(reply?'请填写回复。':'请填写留言。');
      form.querySelector('.rich-editor-input').focus();
      return;
    }
    capture(view);
    const refs=draft?mentionRefs(draft.html):[];
    if(refs.length>8){notify('每条留言最多可提及 8 位飞书成员。');return;}
    const mentions=form?syncMentionChoice(form,refs):[];
    const id=removeId || edit?.id;
    const pending=reply||data;
    const writeId=id || (pending.writeId ||= 'signed-'+crypto.randomUUID());
    let html;
    try { if (draft) html=commentHTML(draft.html,reply||edit?.reply); }
    catch (error) { return notify(error.message); }
    const options=removeId?{method:'DELETE'}:{
      method:edit?'PATCH':'POST',
      body:{id:writeId,title:draft.title,body:draft.text,html,mentions,...(edit?{version:edit.version}:{})}
    };
    data.busy=true;
    data.revision++;
    view.host.inert=view.pool.inert=true;
    status(view,'正在保存留言…');
    try {
      const path=id?'comments/'+id:'projects/'+encodeURIComponent(pid)+'/comments';
      const result=await requestWorkbenchComments(path,options);
      if (!removeId && result.comment?.id!==writeId) throw Error('未能确认留言已保存，请重试。');
      if (removeId) data.entries=data.entries.filter(row=>row.id!==id);
      else data.entries=[...data.entries.filter(row=>row.id!==writeId),readComment(result.comment)].sort(cardOrder);
      if (reply && result.comment.html!==html) {
        // A retry can return the earlier saved version after a lost response.
        // Never clear text that changed while the user was offline.
        reply.writeId='';
        if (active?.data===data) renderList(active);
        throw Error('上次回复已经保存。本次改动仍在输入框内，请核对后再发送。');
      }
      if (edit) data.edit=null;
      else if (reply) { data.replyDrafts.delete(reply.toId);data.reply=null; }
      else if (!removeId) { data.draft={};data.writeId=''; }
      if (removeId) {
        data.replyDrafts.delete(removeId);
        if (removeId===data.reply?.toId) data.reply=null;
      }
      data.busy=false;
      if (active?.data===data) {
        if (!edit && !removeId && !reply) renderComposer(active);
        renderList(active);
        if (reply) locate(active,writeId,'nearest');
        status(active);
      }
      const message=reply?'回复已发送':removeId?'留言已删除':'留言已保存';
      notify(result.queued?message+'，已提交飞书提醒':message);
    } catch (e) {
      if (active?.data===data) status(active,e.message);
      if (active?.data!==data || reply || edit) notify(e.message);
    } finally {
      data.busy=false;
      if (active?.data===data) {
        active.host.inert=active.pool.inert=false;
        // A reply to an embedded record can finish before the first GET.
        if (!data.loaded && !data.loading && !data.error) load(active);
      }
    }
  }

  function detach() {
    if (!active) return;
    capture(active);
    active.controller.abort();
    destroyRichEditors(active.host);
    destroyRichEditors(active.list);
    for (const {thread} of active.legacy.values()) destroyRichEditors(thread);
    active=null;
  }

  function attach(pid,root,target=null) {
    const host=root.querySelector('[data-signed-composer]'),list=root.querySelector('[data-signed-list]');
    if (!host || !list || !/^[\w:-]{1,160}$/.test(pid)) return;
    if(!projects.has(pid)) projects.set(pid,{draft:{},entries:[],revision:0,replyDrafts:new Map()});
    const data=projects.get(pid),controller=new AbortController();
    const pool=list.parentElement, legacy=new Map();
    for (const card of pool.querySelectorAll('[data-comment-card]')) {
      const actions=card.querySelector('[data-record-actions]'),thread=card.querySelector('[data-record-thread]');
      if (actions && thread) legacy.set(card.dataset.commentCard,{actions,thread});
    }
    const view=active={pid,host,pool,legacy,list,controller,data,target,waiting:!!target,localComposer:root.querySelector('#commentForm')};
    host.inert=pool.inert=!!data.busy;
    mountCommentMentions(root,controller.signal);
    const listen=(node,type,fn)=>node.addEventListener(type,fn,{signal:controller.signal});
    function submit(event) {
      if (!event.target.matches('[data-signed-new],[data-signed-edit],[data-signed-reply]')) return;
      event.preventDefault();
      write(view,event.target);
    }
    listen(host,'submit',submit);
    listen(pool,'submit',submit);
    listen(host,'click',event=>{
      if (event.target.closest('[data-signed-login]')) openWorkbenchAccount();
      if (event.target.closest('[data-signed-retry]')) load(view);
    });
    listen(pool,'click',event=>{
      const button=event.target.closest('button');
      if (!button || data.busy) return;
      const {signedJump,signedReplyTo,signedEditId,signedRemove}=button.dataset;
      if (signedJump) return locate(view,signedJump);
      if (button.hasAttribute('data-reply-format')) {
        button.setAttribute('aria-expanded',button.getAttribute('aria-expanded')!=='true');
        return;
      }
      if (button.hasAttribute('data-signed-cancel')) {
        status(view,data.error,!!data.error);
        if (data.reply) {
          data.replyDrafts.delete(data.reply.toId);
          data.reply=null;
          if (view.refreshDeferred) renderList(view);
          else unmountReply(view)?.focus({preventScroll:true});
        } else {data.edit=null;renderList(view);}
        return;
      }
      if (!signedReplyTo && !signedEditId && !signedRemove) return;
      if (!currentWorkbenchAccount() || !flushRichEditors(view.pool)) return;
      if (data.edit) return notify('请先保存或取消正在编辑的留言。');
      if (signedReplyTo) {
        const parent=view.byId.get(signedReplyTo);
        if (!parent && !legacy.has(signedReplyTo)) return;
        if (data.reply?.toId!==signedReplyTo) {
          capture(view);
          status(view,data.error,!!data.error);
          unmountReply(view);
          const draft=data.replyDrafts.get(signedReplyTo) || {toId:signedReplyTo,rootId:parent?.reply?.rootId||signedReplyTo};
          data.replyDrafts.set(signedReplyTo,draft);
          data.reply=draft;
          mountReply(view,button);
        }
        const form=view.pool.querySelector('[data-signed-reply]');
        form.querySelector('.rich-editor-input').focus({preventScroll:true});
        form.scrollIntoView({block:'nearest'});
        return;
      }
      const record=view.byId.get(signedEditId||signedRemove);
      if (!record?.canEdit) return;
      if (signedRemove) {
        const warning=data.replyDrafts.has(record.id)?'删除这条留言及本地回复草稿？已经发送的回复会保留。':'删除这条留言？已经发送的回复会保留。';
        if (window.confirm(warning)) write(view,null,record.id);
        return;
      }
      capture(view);
      data.reply=null;
      data.edit={id:record.id,title:record.title,text:record.body,html:record.html,version:record.version,reply:record.reply};
      renderList(view);
      view.pool.querySelector('[data-signed-edit] .rich-editor-input')?.focus();
    });
    renderComposer(view);
    renderList(view);
    if (target || !data.loaded || Date.now()-data.loaded>15_000) load(view);
  }

  window.addEventListener('workbench-account-changed',()=>{
    if (!active) {projects.clear();return;}
    const {pid,host}=active,root=host.closest('.comment-pool');
    detach();
    projects.clear();
    if (root) attach(pid,root);
  });
  window.addEventListener('focus',()=>{
    if (active && !active.data.edit && !active.data.reply && Date.now()-(active.data.loaded||0)>15_000) load(active);
  });

  return {attach,detach};
}
