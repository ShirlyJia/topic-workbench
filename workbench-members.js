import {feishuAvatarSource,mentionAuthorizationURL,requestWorkbenchWorkspace} from './workspace-account.js?v=20261127-login-entry';
import {assigneeNameLimit,isFlowMemberRef} from './project-assignee.js';

const queries=new Map(),photos=new Map();
let session=0;
globalThis.window?.addEventListener('workbench-account-changed',()=>{session++;queries.clear();photos.clear();});

async function directory(params,signal) {
  const current=session;
  const {people,directory:state,more}=await requestWorkbenchWorkspace('members?'+params,{signal,timeout:10000});
  if(current!==session||signal?.aborted)return {people:[]};
  const rows=[];
  for(const {ref,name,avatarURL,mentionOnly} of people||[]){
    if(!isFlowMemberRef(ref)||typeof name!=='string'||!name.trim()||name.length>assigneeNameLimit)continue;
    photos.set(ref,avatarURL?feishuAvatarSource(avatarURL):'');
    rows.push({ref,name,...(mentionOnly===true?{mentionOnly:true}:{})});
  }
  return {people:rows,state,more};
}

export function searchMentionMembers(query,signal){
  return directory(new URLSearchParams({purpose:'mention',query:query.trim().normalize('NFKC')}),signal);
}

export async function searchMembers(query,signal) {
  const key=query.trim().normalize('NFKC');
  const cached=queries.get(key);
  if(cached?.until>Date.now())return cached.result;
  const current=session;
  // The delegated search endpoint uses the same stable member refs as the
  // workbench. Directory results can be assigned without granting access.
  const {people,state,more}=await searchMentionMembers(key,signal);
  const result={state,more,people:people.map(({mentionOnly,...person})=>
    mentionOnly?{...person,directoryOnly:true}:person)};
  if(session===current&&!signal?.aborted&&(state==='ready'||state==='recent')){
    queries.set(key,{result,until:Date.now()+60000});
    if(queries.size>30)queries.delete(queries.keys().next().value);
  }
  return result;
}

// Reuse the optional Feishu search grant. A return message only triggers a
// fresh server lookup, never a local change to permissions or membership.
export function authorizeMemberSearch(button,signal,onReturn) {
  const auth=window.open('about:blank','_blank','popup,width=530,height=680');
  if(!auth){button.textContent='请允许弹窗后重试';onReturn('blocked');return;}
  auth.opener=null;
  button.disabled=true;
  button.textContent='等待飞书授权…';
  const channel=new BroadcastChannel('topic-workbench-mention-access');
  const current=session;
  let focusTimer,done=false;
  const maxWait=setTimeout(()=>finish('expired'),300000);
  function cleanup(){
    done=true;
    clearTimeout(maxWait);
    clearTimeout(focusTimer);
    window.removeEventListener('focus',onFocus);
    signal.removeEventListener('abort',cleanup);
    channel.close();
  }
  function finish(status){
    if(done)return;
    cleanup();
    if(current!==session)return;
    if(status==='ready'){
      queries.clear();
      onReturn(status);
      return;
    }
    button.disabled=false;
    button.textContent=({mismatch:'请用当前工作台账号重新授权',tenant:'请用公司账号重新授权',
      permission:'未授权搜索，点击重试',cancelled:'授权搜索公司同事'})[status]||'未能连接飞书，点击重试';
    onReturn(status);
  }
  function onFocus(){
    if(auth.closed)focusTimer=setTimeout(()=>finish('cancelled'),600);
  }
  channel.onmessage=event=>finish(event.data);
  window.addEventListener('focus',onFocus);
  signal.addEventListener('abort',cleanup,{once:true});
  mentionAuthorizationURL(signal).then(url=>{
    if(!done&&current===session)auth.location.replace(url);
    else auth.close();
  }).catch(()=>{auth.close();finish('error');});
}

// Avatar URLs stay in memory, outside the board document and recent selections.
export async function showMemberPhotos(root,lookup=false) {
  const pins=[...root.querySelectorAll('[data-feishu-photo]')];
  function paint(){
    for(const el of pins){
      const url=photos.get(el.dataset.feishuPhoto);
      if(!url||!el.isConnected||el.querySelector('img'))continue;
      const img=document.createElement('img');
      img.alt='';img.referrerPolicy='no-referrer';img.loading='lazy';
      img.addEventListener('error',()=>img.remove(),{once:true});
      img.src=url;el.append(img);
    }
  }
  paint();
  if(!lookup)return;
  const refs=[...new Set(pins.map(el=>el.dataset.feishuPhoto).filter(ref=>!photos.has(ref)))];
  for(let i=0;i<refs.length;i+=16){
    const batch=refs.slice(i,i+16);
    try{await directory(new URLSearchParams(batch.map(ref=>['ref',ref])));paint();}
    catch{return;}
  }
}
