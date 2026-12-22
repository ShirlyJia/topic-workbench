export function mountWorkspaceLogin(action,retryConnection) {
  const screen = document.createElement('main');
  screen.id = 'workbenchLogin';
  screen.className = 'workbench-login';
  screen.setAttribute('aria-labelledby','workbenchLoginTitle');
  screen.innerHTML = `
    <div class="workbench-login-intro">
      <div class="workbench-login-brand">
        <span class="workbench-login-mark" aria-hidden="true"><i></i><i></i><i></i></span>
        <span>LimiX 工作台</span>
      </div>
      <div class="workbench-login-identity">
        <h1 id="workbenchLoginTitle">基模-落地<br>牵引项目管理</h1>
        <p>查看项目进展与交付成果。</p>
      </div>
      <div class="workbench-login-diagram" aria-hidden="true">
        <i></i><i></i><i></i>
      </div>
    </div>
    <section class="workbench-login-access" aria-labelledby="workbenchLoginAccess">
      <div class="workbench-login-content">
        <h2 id="workbenchLoginAccess">登录工作台</h2>
        <p class="workbench-login-subtitle">使用已开通权限的公司飞书账号。</p>
        <button class="workbench-login-button" type="button">
          <span>使用飞书登录</span>
          <span class="workbench-login-arrow" aria-hidden="true">→</span>
        </button>
        <p class="workbench-login-status" role="status" aria-live="polite" hidden></p>
      </div>
    </section>
  `;
  const button = screen.querySelector('.workbench-login-button');
  const label = button.querySelector('span');
  const status = screen.querySelector('.workbench-login-status');
  button.addEventListener('click',()=>action());
  const opening = document.createElement('main');
  opening.id = 'workbenchOpening';
  opening.innerHTML = `
    <div class="workbench-login-brand" hidden>
      <span class="workbench-login-mark" aria-hidden="true"><i></i><i></i><i></i></span>
      LimiX 工作台
    </div>
    <div role="status" aria-live="polite">
      <h1 hidden></h1>
      <p>正在打开工作台…</p>
    </div>
    <button type="button" hidden>重新连接</button>`;
  const brand = opening.querySelector('.workbench-login-brand');
  const title = opening.querySelector('h1');
  const openingStatus = opening.querySelector('p');
  const retryButton = opening.querySelector('button');
  retryButton.addEventListener('click',retryConnection);
  document.body.prepend(screen,opening);
  return ({user,busy,error,opening:isOpening,retry,checking,retryStatus})=>{
    document.body.classList.toggle('account-opening',isOpening&&document.body.classList.contains('account-gated'));
    button.disabled = Boolean(busy || user);
    label.textContent = busy || (user ? '正在打开工作台…' : '使用飞书登录');
    status.textContent = error;
    status.hidden = !error;
    brand.hidden=title.hidden=!retry;
    if(!retry)openingStatus.textContent='正在打开工作台…';
    else if(navigator.onLine===false){
      title.textContent='网络已断开';
      openingStatus.textContent='联网后会自动重试，请保留本机草稿。';
    }else if(retryStatus===503 && error.includes('数据库')){
      title.textContent='工作台数据库暂时不可用';
      openingStatus.textContent='请保留本机草稿，不要清除浏览器数据。服务恢复后会自动重试。';
    }else{
      title.textContent=retryStatus===429?'请求较多，请稍候':retryStatus>=500?'工作台服务暂时不可用':'暂时无法连接工作台';
      openingStatus.textContent='页面会自动重试，请保留本机草稿。';
    }
    retryButton.textContent = checking ? '正在连接…' : '重新连接';
    retryButton.disabled = checking;
    retryButton.hidden = !retry;
  };
}
