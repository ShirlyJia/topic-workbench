import {icon,releaseNotes,snapshotButtons} from './ui.js';
import {v1} from './v1.js';
import {v2} from './v2.js';

// Keep each release's screenshots with its notes. Never rebuild an older view from the live board.
export const releases=[v2,v1];

export function mountChangelog(trigger,dialog){
  let release;
  const find=selector=>dialog.querySelector(selector);
  const pressed=(selector,index)=>dialog.querySelectorAll(selector).forEach((el,i)=>el.setAttribute('aria-pressed',i===index));
  const enlarged=()=>dialog.hasAttribute('data-zoomed');
  trigger.querySelector('span').textContent=releases[0].version;
  trigger.hidden=false;

  function selectSnapshot(index){
    const {label,src,alt}=release.snapshots[index];
    pressed('[data-cl-snapshot]',index);
    const image=find('#clSnapshot');
    image.alt=`${release.version} ${label}。${alt}`;
    image.src=src;
    find('.cl-frame').scrollTo(0,0);
  }
  function selectRelease(index){
    release=releases[index];
    pressed('[data-cl-release]',index);
    const date=find('time');
    date.dateTime=release.date;
    date.textContent=release.date.replaceAll('-','.');
    find('.cl-overview').textContent=release.summary;
    find('.cl-changes').innerHTML=releaseNotes(release);
    find('.cl-changes').scrollTop=0;
    find('.cl-pages').innerHTML=snapshotButtons(release);
    find('.cl-source').textContent=release.source;
    selectSnapshot(0);
    find('.cl-body').scrollTop=0;
  }
  function zoom(on){
    dialog.toggleAttribute('data-zoomed',on);
    const button=find('.cl-zoom');
    button.innerHTML=on?icon('back')+'返回日志':icon('zoom')+'放大查看';
    find('.cl-frame').tabIndex=on?0:-1;
    find('.cl-frame').scrollTo(0,0);
    button.focus({preventScroll:true});
    button.scrollIntoView({block:'nearest'});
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
        <p class="cl-overview" aria-live="polite"></p>
        <div class="cl-changes" role="region" aria-label="更新内容"></div>
        <section class="cl-preview" aria-labelledby="clGalleryTitle">
          <div class="cl-bar">
            <h3 id="clGalleryTitle">版本快照</h3>
            <button class="cl-zoom" type="button" aria-controls="clSnapshot">${icon('zoom')}放大查看</button>
          </div>
          <div class="cl-pages" role="group" aria-label="选择快照"></div>
          <div class="cl-frame" tabindex="-1">
            <img id="clSnapshot" draggable="false" alt="">
          </div>
          <small class="cl-source"></small>
        </section>
      </div>`;
    selectRelease(0);
    dialog.showModal();
  });

  dialog.addEventListener('keydown',event=>{
    event.stopPropagation();
    // A browser can make a second dialog cancel event non-cancelable.
    if(event.key==='Escape'&&enlarged()){
      event.preventDefault();
      zoom(false);
      return;
    }
    if(!event.target.matches('[data-cl-snapshot]')||!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();
    const count=release.snapshots.length;
    const index=(Number(event.target.dataset.clSnapshot)+(event.key==='ArrowRight'?1:-1)+count)%count;
    selectSnapshot(index);
    find(`[data-cl-snapshot="${index}"]`).focus();
  });
  dialog.addEventListener('cancel',event=>{
    if(enlarged()){
      event.preventDefault();
      zoom(false);
    }
  });
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    dialog.removeAttribute('data-zoomed');
    dialog.replaceChildren();
    trigger.focus({preventScroll:true});
  });
  dialog.addEventListener('click',event=>{
    if(event.target.matches('#clSnapshot')||event.target.closest('.cl-zoom'))return zoom(!enlarged());
    const button=event.target.closest('button');
    if(!button||button.getAttribute('aria-pressed')==='true')return;
    if(button.matches('.cl-close'))dialog.close();
    else if(button.hasAttribute('data-cl-release'))selectRelease(Number(button.dataset.clRelease));
    else if(button.hasAttribute('data-cl-snapshot'))selectSnapshot(Number(button.dataset.clSnapshot));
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
