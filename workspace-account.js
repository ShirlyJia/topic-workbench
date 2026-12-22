import {mountWorkspaceLogin} from './workspace-login.js?v=20261130-connection-resume';
import {rememberBoard,loadBoardCopy,forgetBoardCopy} from './workspace-offline.js?v=20261222-recovery';

const service = 'https://topic-workbench-link-check.pages.dev';
const sessionKey = 'topic-workbench-account-v1';
const verifierKey = sessionKey+':verifier';
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
let verifiedProfile = null, profileToken = '';
let readingCopy=null;
const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const hash = async text => encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))));
const userIcon = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="7" r="3"/><path d="M4 16a6 6 0 0 1 12 0"/></svg>';
const cancelMessages = {
  cancelled:'飞书验证未完成，可以重新登录。',
  tenant:'请切换到公司的飞书账号。',
  permission:'此账号暂未开通工作台权限，请联系管理员。',
  provider:'飞书验证暂时失败，请重试。'
};

function credential() {
  try {
    const saved = JSON.parse(localStorage.getItem(sessionKey) || 'null');
    return tokenPattern.test(saved?.token || '') && saved.expiresAt > Date.now() ? saved : null;
  } catch {
    return null;
  }
}

async function serviceRequest(path,{method='GET',token,body,file,asBlob=false,timeout=12000,signal,unavailable='账号验证暂不可用，请稍后重试。'}={}) {
  if(readingCopy && method!=='GET')throw Error('本机副本仅供查看，恢复连接后再操作。');
  const headers = {};
  if (token) headers.Authorization = 'Bearer '+token;
  if (body) headers['Content-Type'] = 'application/json';
  if (file) headers['Content-Type'] = file.type || 'application/octet-stream';
  const controller = new AbortController();
  const deadline = setTimeout(()=>controller.abort(),timeout);
  try {
    let response;
    try {
      response = await fetch(service+'/api/'+path,{method,headers,body:file || (body && JSON.stringify(body)),
        cache:'no-store',credentials:'omit',signal:signal?AbortSignal.any([signal,controller.signal]):controller.signal});
    } catch {
      throw Object.assign(Error(unavailable),{temporary:true});
    }
    if (response.ok && asBlob) return await response.blob();
    const result = await response.json().catch(()=>null);
    if (!result || typeof result!=='object' || Array.isArray(result) || (!response.ok && typeof result.error!=='string')) {
      // A network gateway can return an HTML denial before the application receives the request.
      throw Object.assign(Error(unavailable),{temporary:true,httpStatus:response.status});
    }
    if (!response.ok) {
      if (response.status===401 && token && token===profileToken) {
        window.dispatchEvent(new Event('workbench-session-invalid'));
      }
      const temporary=response.status===408 || response.status===429 || response.status>=500;
      throw Object.assign(Error(result.error),{status:response.status,revision:result.revision,temporary});
    }
    return result;
  } finally {
    clearTimeout(deadline);
  }
}

async function accountRequest(path,options) {
  try {
    return await serviceRequest('account/'+path,options);
  } catch (error) {
    // Starting again makes a fresh login state. Exchanging a returned code consumes it.
    if (path!=='start' || !error.temporary) throw error;
    await new Promise(resolve=>setTimeout(resolve,750));
    return serviceRequest('account/'+path,options);
  }
}

export async function mentionAuthorizationURL(signal) {
  const {authorizeUrl}=await serviceRequest('account/start',{
    method:'POST',token:credential()?.token,body:{purpose:'mentions'},signal
  });
  const url=new URL(authorizeUrl);
  if(url.origin!=='https://accounts.feishu.cn'||url.pathname!=='/open-apis/authen/v1/authorize'||
    url.searchParams.get('scope')!=='contact:user:search')throw Error('飞书授权地址无效。');
  return url.href;
}

export function requestWorkbenchComments(path,options) {
  return serviceRequest(path,{...options,token:credential()?.token,unavailable:'留言暂不可用，请稍后重试。'});
}

export function requestWorkbenchWorkspace(path,options) {
  return serviceRequest('workspace/'+path,{timeout:45000,...options,token:credential()?.token,unavailable:'暂时连不上工作台保存服务。'});
}

export function currentWorkbenchAccount() {
  if(readingCopy)return null;
  return credential()?.token===profileToken ? verifiedProfile : null;
}

function sameSession(session) {
  const active=credential();
  return !!active && active.token===session.token && active.expiresAt===session.expiresAt;
}

export function cacheConfirmedBoard(release) {
  if(!currentWorkbenchAccount())return;
  const session=credential();
  if(session)rememberBoard(session,release,()=>sameSession(session)&&!!currentWorkbenchAccount());
}

export function offlineBoard() {
  return readingCopy && sameSession(readingCopy.session) ? readingCopy.release : null;
}

// An offline copy never grants a profile, API access or editor rights. Only a
// fresh session and successful board read may return this tab to normal mode.
export async function restoreBoardCopy(error,expectedToken=profileToken,stillCurrent=()=>true) {
  const status=error?.status||error?.httpStatus;
  if(!error?.temporary || (status && status!==408 && status!==429 && status<500))return null;
  const session=credential();
  if(!session || session.token!==expectedToken || readingCopy)return null;
  const release=await Promise.race([loadBoardCopy(session),new Promise(resolve=>setTimeout(()=>resolve(null),2200))]);
  if(!release||!sameSession(session)||!stillCurrent()||readingCopy)return null;
  let busy=false,closing=false;
  const button=document.createElement('button');
  button.type='button';
  button.className='copy-reconnect';
  button.textContent='重新连接';
  const close=()=>{
    if(closing)return;
    closing=true;
    document.body.classList.add('account-gated','account-opening');
    for(const d of document.querySelectorAll('dialog[open]'))d.close();
    location.reload();
  };
  const invalidate=()=>{
    if(sameSession(session)){
      localStorage.removeItem(sessionKey);
      forgetBoardCopy();
    }
    close();
  };
  const check=async()=>{
    if(!sameSession(session))return close();
    if(closing||document.hidden||busy)return;
    busy=true;
    button.disabled=true;
    button.textContent='连接中…';
    try{
      const {user}=await accountRequest('session',{token:session.token});
      if(!sameSession(session))return close();
      if(user===null)return invalidate();
      if(!user?.name || !['member','editor'].includes(user.role))return;
      const latest=await serviceRequest('workspace/board?revision='+release.revision,{token:session.token});
      if((latest.unchanged&&latest.revision===release.revision)||latest.data?.schemaVersion===2)close();
    }catch(e){
      if(e.status===401||e.status===403)invalidate();
      else if(e.httpStatus===401||e.httpStatus===403)close();
    }finally{
      busy=false;
      button.disabled=false;
      button.textContent='重新连接';
    }
  };
  readingCopy={session,release,check};
  document.body.classList.add('reading-copy');
  const account=document.getElementById('workspaceAccount');
  if(account)account.after(button);
  button.addEventListener('click',check);
  setTimeout(close,Math.max(0,session.expiresAt-Date.now()+50));
  setInterval(check,60000);
  return release;
}

export async function workbenchViewScope() {
  return currentWorkbenchAccount()?hash('workbench-canvas-view:'+profileToken):'';
}

export function showWorkbench() {
  if (!currentWorkbenchAccount()&&!offlineBoard()) return false;
  document.body.classList.remove('account-gated','account-opening');
  return true;
}

export function openWorkbenchAccount() {
  const menu = document.getElementById('workspaceAccountMenu');
  if (menu?.matches(':popover-open')) menu.querySelector('.account-action')?.focus();
  else document.querySelector('#workspaceAccount .account-trigger')?.click();
}

export function feishuAvatarSource(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.port && !url.username && !url.password &&
        /(?:^|\.)(?:feishucdn\.com|larksuitecdn\.com|larkofficeimg\.com|byteimg\.com|bytednsdoc\.com|feishu\.cn)$/i.test(url.hostname)) return url.href;
  } catch {}
  return '';
}

function avatar(user) {
  const picture = document.createElement('span');
  picture.className = 'account-avatar';
  picture.setAttribute('aria-hidden','true');
  if (!user) { picture.innerHTML = userIcon; return picture; }
  picture.textContent = [...user.name][0]?.toLocaleUpperCase() || '·';
  const source = feishuAvatarSource(user.avatar);
  if (source) {
    const image = document.createElement('img');
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error',()=>image.remove(),{once:true});
    image.src = source;
    picture.append(image);
  }
  return picture;
}

function mountAccount(root) {
  root.innerHTML = '<button class="account-trigger" type="button" aria-haspopup="dialog" aria-controls="workspaceAccountMenu" aria-expanded="false"></button>'+
    '<div class="account-menu" id="workspaceAccountMenu" popover="auto" role="dialog" aria-label="个人账号">'+
    '<div class="account-summary"></div><p class="account-message" role="status" hidden></p><button class="account-action" type="button"></button></div>';
  const trigger = root.querySelector('.account-trigger'), panel = root.querySelector('.account-menu');
  const summary = panel.querySelector('.account-summary'), message = panel.querySelector('.account-message'), action = panel.querySelector('.account-action');
  const gated = document.body.classList.contains('account-gated');
  const fragment = new URLSearchParams(location.hash.slice(1));
  let exchanging = fragment.has('account_code') && !fragment.has('account_error');
  if (gated && (credential() || exchanging)) document.body.classList.add('account-opening');
  const renderLogin = gated ? mountWorkspaceLogin(()=>runAccountAction(false),refresh) : null;
  let user = null, busy = '', error = '', verifiedToken = '', verifiedAt = 0, generation = 0, verifying, expiryTimer;
  let initialized = false, finishReady, retryTimer, retryDelay = 1500, reconnecting = false, retryStatus=0;
  const ready = new Promise(resolve=>{finishReady=resolve;});

  function settleInitialAccount() {
    if (initialized || (gated && !user && credential() && !offlineBoard())) return;
    initialized = true;
    finishReady();
  }

  function render() {
    const label = document.createElement('span');
    label.className = 'account-trigger-label';
    label.textContent = user?.name || '飞书登录';
    trigger.replaceChildren(avatar(user),label);
    trigger.setAttribute('aria-label',user ? '个人账号 · '+user.name : '飞书登录');
    trigger.title = trigger.getAttribute('aria-label');
    if (user) {
      const identity = document.createElement('div');
      identity.className = 'account-identity';
      const name = document.createElement('strong'), role = document.createElement('span');
      name.textContent = user.name;
      role.textContent = user.role==='editor' ? '管理员' : '可留言';
      identity.append(name,role);
      summary.replaceChildren(avatar(user),identity);
    } else summary.textContent = '登录画板账号';
    message.textContent = error;
    message.hidden = !error;
    action.textContent = busy || (user ? '退出登录' : '使用公司飞书登录');
    action.disabled = Boolean(busy);
    action.classList.toggle('sign-in',!user);
    if (renderLogin) {
      const restoring = !exchanging && !user && Boolean(credential());
      renderLogin({user,busy,error,retryStatus,opening:exchanging||Boolean(user)||restoring,retry:restoring&&reconnecting,checking:Boolean(verifying)});
    }
    const token = user ? verifiedToken : '';
    if (profileToken!==token || verifiedProfile?.name!==user?.name || verifiedProfile?.avatar!==user?.avatar || verifiedProfile?.role!==user?.role) {
      const sessionChanged = profileToken!==token;
      profileToken = token;
      verifiedProfile = user;
      clearTimeout(expiryTimer);
      if (user) expiryTimer=setTimeout(refresh,Math.max(0,(credential()?.expiresAt||0)-Date.now()+100));
      const open = !document.body.classList.contains('account-gated');
      if (gated && sessionChanged && (open || (initialized && user))) {
        document.body.classList.add('account-gated');
        document.body.classList.toggle('account-opening',Boolean(user||credential()));
        panel.hidePopover();
        for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
        location.reload();
        return;
      }
      window.dispatchEvent(new Event('workbench-account-changed'));
    }
  }

  function position() {
    const bounds = trigger.getBoundingClientRect();
    panel.style.top = Math.round(bounds.bottom+8)+'px';
    panel.style.right = Math.max(10,Math.round(innerWidth-bounds.right))+'px';
  }
  function openMenu() {
    position();
    if (!panel.matches(':popover-open')) panel.showPopover();
  }
  panel.addEventListener('toggle',()=>trigger.setAttribute('aria-expanded',String(panel.matches(':popover-open'))));
  trigger.addEventListener('click',()=>{
    if (panel.matches(':popover-open')) panel.hidePopover();
    else { openMenu(); refresh(); }
  });
  window.addEventListener('resize',position,{passive:true});

  async function refresh() {
    if (exchanging) return;
    clearTimeout(retryTimer);
    if(readingCopy)return readingCopy.check();
    const current = credential();
    if (!current) {
      reconnecting = false;
      retryDelay = 1500;
      generation++;
      verifying = null;
      user = null;
      verifiedToken = '';
      render();
      settleInitialAccount();
      return;
    }
    if (verifying === current.token || (verifiedToken === current.token && Date.now()-verifiedAt < 30_000)) return;
    verifying = current.token;
    const attempt = ++generation;
    if (verifiedToken !== current.token) { user = null; if (!reconnecting) error = ''; render(); }
    try {
      const result = await accountRequest('session',{token:current.token});
      if (attempt !== generation || credential()?.token !== current.token) return;
      if (result.user!==null && (!result.user?.name || !['editor','member'].includes(result.user.role))) {
        throw Object.assign(Error('账号验证暂不可用，请稍后重试。'),{temporary:true});
      }
      reconnecting = false;
      user = result.user;
      verifiedToken = user ? current.token : '';
      verifiedAt = Date.now();
      if (!user) { localStorage.removeItem(sessionKey); forgetBoardCopy(); }
      retryDelay = 1500;
      error = user ? '' : '登录已失效，请重新登录。';
    } catch (e) {
      if (attempt !== generation || credential()?.token !== current.token) return;
      error = e.message;
      retryStatus = e.status || e.httpStatus || 0;
      reconnecting = e.status !== 401 && e.status !== 403;
      if (e.status === 401 || e.status === 403) {
        localStorage.removeItem(sessionKey);
        forgetBoardCopy();
        user = null;
        verifiedToken = '';
      } else if (gated && !user && !initialized && document.getElementById('world')) {
        await restoreBoardCopy(e,current.token,()=>attempt===generation);
      }
    } finally {
      if (attempt === generation) {
        verifying = null;
        render();
        settleInitialAccount();
        if (gated && !user && reconnecting && !readingCopy && !document.hidden && credential()) {
          if(retryStatus===503)retryDelay=Math.max(15000,retryDelay);
          retryTimer = setTimeout(refresh,retryDelay);
          retryDelay = Math.min(retryDelay*2,60000);
        }
      }
    }
  }

  async function runAccountAction(signingOut) {
    if (busy || (Boolean(user)!==signingOut)) return;
    busy = signingOut ? '正在退出…' : '正在打开飞书…';
    error = '';
    let navigating = false;
    render();
    try {
      if (signingOut) {
        const token = credential()?.token;
        await accountRequest('logout',{method:'POST',token});
        if (!credential() || credential()?.token===token) { localStorage.removeItem(sessionKey); forgetBoardCopy(); }
        generation++;
        verifying = null;
        user = null;
        verifiedToken = '';
        panel.hidePopover();
      } else {
        const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
        const result = await accountRequest('start',{
          method:'POST',body:{returnTo:location.href,challenge:await hash(verifier)},
          unavailable:'暂时连不上登录服务，请重新点击「使用飞书登录」。'
        });
        const url = new URL(result.authorizeUrl);
        if (url.origin!=='https://accounts.feishu.cn' || url.pathname!=='/open-apis/authen/v1/authorize') throw Error('飞书验证地址无效，请重试。');
        sessionStorage.setItem(verifierKey,verifier);
        location.assign(url.href);
        navigating = true;
      }
    } catch (e) {
      error = e.message;
    } finally {
      if (!navigating) {
        busy = '';
        render();
      }
    }
  }
  action.addEventListener('click',()=>runAccountAction(Boolean(user)));

  async function finishLogin(code,notice) {
    const verifier = sessionStorage.getItem(verifierKey);
    sessionStorage.removeItem(verifierKey);
    history.replaceState(history.state,'',location.pathname+location.search);
    if (notice) {
      error = cancelMessages[notice] || '飞书验证未完成，请重试。';
      render();
      if (!gated) openMenu();
      return;
    }
    busy = '正在验证飞书账号…';
    render();
    if (!gated) openMenu();
    try {
      if (!tokenPattern.test(verifier || '') || !tokenPattern.test(code || '')) throw Error('登录已过期，请重新登录。');
      const result = await accountRequest('exchange',{
        method:'POST',body:{code,verifier},
        unavailable:'飞书验证后连接中断，请重新点击「使用飞书登录」。'
      });
      if (!result.user?.name || !tokenPattern.test(result.token || '') || result.expiresAt <= Date.now()) throw Error('未收到有效的飞书登录状态。');
      localStorage.setItem(sessionKey,JSON.stringify({token:result.token,expiresAt:result.expiresAt}));
      generation++;
      verifying = null;
      user = result.user;
      verifiedToken = result.token;
      verifiedAt = Date.now();
      panel.hidePopover();
    } catch (e) {
      error = e.message;
    } finally {
      busy = '';
      render();
    }
  }

  render();
  if (fragment.has('account_code') || fragment.has('account_error')) {
    finishLogin(fragment.get('account_code'),fragment.get('account_error')).then(()=>{
      exchanging = false;
      if (!user && credential()) refresh();
      else {render();settleInitialAccount();}
    });
  } else refresh();
  window.addEventListener('focus',refresh);
  window.addEventListener('online',refresh);
  window.addEventListener('pageshow',event=>{
    if (!event.persisted) return;
    busy = '';
    render();
    refresh();
  });
  window.addEventListener('storage',event=>{ if (event.key===sessionKey||event.key===null) refresh(); });
  window.addEventListener('workbench-session-invalid',()=>{
    if (credential()?.token===verifiedToken) { localStorage.removeItem(sessionKey); forgetBoardCopy(); }
    error = '登录已失效，请重新登录。';
    refresh();
  });
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) refresh();});
  return ready;
}

const root = globalThis.document?.getElementById('workspaceAccount');
export const workbenchAccountReady = root ? mountAccount(root) : Promise.resolve();
