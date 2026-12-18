import {feishuAvatarSource,requestWorkbenchWorkspace} from './workspace-account.js?v=20261127-login-entry';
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
  const {people}=await directory(new URLSearchParams({query:key}),signal);
  const result={people,notice:'仅显示已用飞书登录过工作台的同事。'};
  if(session===current&&!signal?.aborted){
    queries.set(key,{result,until:Date.now()+60000});
    if(queries.size>30)queries.delete(queries.keys().next().value);
  }
  return result;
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
