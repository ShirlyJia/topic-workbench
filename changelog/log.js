import {icon} from './ui.js';
import {v1} from './v1.js';
import {v2} from './v2.js';

// Newest first. The first release supplies both the entry badge and the default example.
export const releases=[v2,v1];

export function mountChangelog(trigger,dialog){
  let release,change,state;
  const find=selector=>dialog.querySelector(selector);
  trigger.querySelector('span').textContent=releases[0].version;
  trigger.hidden=false;

  function draw(){
    find('.cl-screen').innerHTML=change.draw(state);
    find('.cl-hint').textContent=change.hint;
  }
  function reset(){
    state={...change.initial};
    draw();
  }
  function selectChange(index){
    change=release.changes[index];
    dialog.querySelectorAll('[data-cl-change]').forEach((el,i)=>el.setAttribute('aria-pressed',i===index));
    find('#clDemoTitle').textContent=change.title;
    find('.cl-description').textContent=change.text;
    reset();
    find('.cl-preview').scrollTop=0;
  }
  function selectRelease(index){
    release=releases[index];
    dialog.querySelectorAll('[data-cl-release]').forEach((el,i)=>el.setAttribute('aria-pressed',i===index));
    const date=find('time');
    date.dateTime=release.date;
    date.textContent=release.date.replaceAll('-','.');
    const list=find('.cl-changes');
    list.innerHTML=release.changes.map((entry,i)=>
      `<button type="button" data-cl-change="${i}">
        <span class="cl-type" data-kind="${entry.type}">${entry.type}</span>
        <strong>${entry.title}</strong>${icon('next',14)}
        <span class="cl-summary">${entry.text}</span>
      </button>`).join('');
    list.scrollTop=0;
    find('.cl-body').scrollTop=0;
    selectChange(0);
  }
  trigger.addEventListener('click',()=>{
    dialog.innerHTML=`<header class="cl-top">
        <h2 id="changelogTitle">更新日志</h2>
        <div class="cl-versions" role="group" aria-label="选择版本">
          ${releases.map(({version},i)=>`<button type="button" data-cl-release="${i}">${version}${i===0?'<small>当前</small>':''}</button>`).join('')}
        </div>
        <time title="版本记录日期"></time>
        <button class="cl-close" type="button" aria-label="关闭更新日志">${icon('close',19)}</button>
      </header>
      <div class="cl-body">
        <nav class="cl-changes" aria-label="更新内容"></nav>
        <section class="cl-preview" aria-labelledby="clDemoTitle">
          <p class="cl-description"></p>
          <div class="cl-demo-head">
            ${icon('demo',18)}<h3 id="clDemoTitle"></h3>
            <span>交互演示</span>
            <button type="button" class="cl-reset" title="重置当前演示">${icon('reset',14)}重置</button>
          </div>
          <div class="cl-screen"></div>
          <p class="cl-hint"></p>
          <small class="cl-safe">仅使用示例数据，操作不会影响工作台。</small>
        </section>
      </div>`;
    selectRelease(0);
    dialog.showModal();
  });
  // Keep all interactions local to this dialog, including keyboard shortcuts.
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    state=null;
    dialog.replaceChildren();
    trigger.focus({preventScroll:true});
  });
  function interact(el,value){
    const key=el.dataset.clKey;
    const controls=()=>[...dialog.querySelectorAll('[data-cl-key]')].filter(item=>item.dataset.clKey===key);
    // Both canvas references edit the same priority. Keep focus on the one just used.
    const index=el.matches('select')?controls().indexOf(el):-1;
    state[key]=el.hasAttribute('data-cl-toggle')&&state[key]===value?'':value;
    draw();
    const options=controls();
    const next=options[index]||options.find(item=>item.dataset.clValue===value)||options[0];
    (next||find('.cl-reset')).focus({preventScroll:true});
  }
  dialog.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    if(button.matches('.cl-close'))dialog.close();
    else if(button.matches('.cl-reset'))reset();
    else if(button.hasAttribute('data-cl-release'))selectRelease(Number(button.dataset.clRelease));
    else if(button.hasAttribute('data-cl-change'))selectChange(Number(button.dataset.clChange));
    else if(button.hasAttribute('data-cl-key'))interact(button,button.dataset.clValue);
  });
  dialog.addEventListener('change',({target})=>{
    if(target.matches('select[data-cl-key]'))interact(target,target.value);
  });
  dialog.addEventListener('input',({target})=>{
    if(!target.matches('input[data-cl-key]'))return;
    state[target.dataset.clKey]=target.value;
    if(change.results)find('.cl-results').innerHTML=change.results(state);
  });
  const outside=event=>{
    const box=dialog.getBoundingClientRect();
    return event.target===dialog&&(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom);
  };
  let backdrop=false;
  dialog.addEventListener('pointerdown',e=>{backdrop=outside(e)});
  dialog.addEventListener('click',e=>{if(backdrop&&outside(e))dialog.close();backdrop=false});
}

if(typeof document!=='undefined')mountChangelog(document.getElementById('openChangelog'),document.getElementById('changelogDialog'));
