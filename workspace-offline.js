// Only a confirmed board is cached. A draft must never become the shared
// baseline. One slot per site avoids accumulating boards across sign-ins.
import {accessDrafts} from './board-publication.js';

const slot='workbench:offline-board:1';
const utf8=new TextEncoder();
const maxAge=12*60*60*1000;
let writes=Promise.resolve();

async function sessionKey(token) {
  const material=await crypto.subtle.importKey('raw',utf8.encode(token),'HKDF',false,['deriveKey']);
  return crypto.subtle.deriveKey({
    name:'HKDF',hash:'SHA-256',salt:utf8.encode(location.origin),info:utf8.encode(slot)
  },material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}

function usable(session) {
  return !!session?.token && Number.isSafeInteger(session.expiresAt) &&
    session.expiresAt>Date.now() && session.expiresAt<=Date.now()+maxAge+60000;
}

function options(iv,session) {
  return {name:'AES-GCM',iv,additionalData:utf8.encode(slot+':'+session.expiresAt)};
}

function check(data) {
  return data?.board?.schemaVersion===2 && ['projects','instances','frames','relations','tags'].every(k=>Array.isArray(data.board[k])) &&
    /^[a-f0-9]{32}$/.test(data.revision) && Number.isFinite(Date.parse(data.updatedAt));
}

export function rememberBoard(session,release,current) {
  if(!usable(session)||!check(release))return;
  const {revision,updatedAt,board}=release;
  // Copy before normalization or subsequent in-place edits by the UI.
  let bytes;
  try { bytes=utf8.encode(JSON.stringify({revision,updatedAt,board})); }
  catch {return;}
  writes=writes.then(async()=>{
    if(!current())return;
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const data=await crypto.subtle.encrypt(options(iv,session),await sessionKey(session.token),bytes);
    if(current())await accessDrafts('readwrite',store=>store.put({iv,data},slot));
  }).catch(()=>{}); // A full/unavailable cache cannot block editing or syncing.
  return writes;
}

export async function loadBoardCopy(session) {
  if(!usable(session))return null;
  try {
    const record=await accessDrafts('readonly',store=>store.get(slot));
    if(!record)return null;
    const bytes=await crypto.subtle.decrypt(options(record.iv,session),await sessionKey(session.token),record.data);
    const release=JSON.parse(new TextDecoder().decode(bytes));
    return usable(session)&&check(release)?release:null;
  } catch {return null;}
}

export function forgetBoardCopy() {
  writes=writes.then(()=>accessDrafts('readwrite',store=>store.delete(slot))).catch(()=>{});
  return writes;
}
