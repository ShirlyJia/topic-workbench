// A drop names a destination. It never preselects a formal workflow action.
const zones='[data-pl-drop],[data-pl-view],[data-pl-node]';
const closest=(el,css)=>el?.closest?.(css);
function targetAt(root,card,x,y){
  const el=document.elementFromPoint(x,y);
  if(!el||!root.contains(el)||card.contains(el))return null;
  const target=closest(el,zones);
  if(target?.dataset.plView==='all')return null;
  if(target?.dataset.plDrop!=='research')return target;
  // The two halves of the shared header and gutter belong to their branches.
  const {left,width}=target.getBoundingClientRect();
  return target.querySelector(x<left+width/2?'[data-pl-drop=base]':'[data-pl-drop=algo]');
}

export function mountStageDrag(root,api,open){
  let drag=null,pointer=null,frame=0,blockedUntil=0;
  const project=id=>api.getState().projects.find(p=>p.id===id);
  const stop=()=>{
    cancelAnimationFrame(frame);
    if(drag){
      drag.ghost?.remove();
      drag.card.classList.remove('pl-lifted');
      drag.over?.classList.remove('pl-over');
      root.classList.remove('pl-moving');
    }
    drag=null;pointer=null;
  };
  function highlight(){
    const target=targetAt(root,drag.card,drag.x,drag.y);
    if(target===drag.over)return;
    drag.over?.classList.remove('pl-over');
    drag.over=target;
    target?.classList.add('pl-over');
  }
  const tick=()=>{
    if(!drag)return;
    const {pane,outer,x,y}=drag;
    if(!drag.card.isConnected||!api.canMaintain()){stop();return}
    if(outer?.scrollTop&&y<outer.getBoundingClientRect().top+30){
      outer.scrollBy(0,-12);
      highlight();
    }else if(pane){
      const rect=pane.getBoundingClientRect();
      if(x>=rect.left-24&&x<=rect.right+24&&y>=rect.top&&y<=rect.bottom){
        const delta=(p,a,b)=>p<a+30?-12:p>b-30?12:0;
        const dx=delta(x,rect.left,rect.right),dy=delta(y,rect.top,rect.bottom);
        if(dx||dy){
          pane.scrollBy(dx,dy);
          // A stationary finger may now be above a different column.
          highlight();
        }
      }
    }
    frame=requestAnimationFrame(tick);
  };
  function begin(card,x,y,touch){
    if(!card||!api.canMaintain()||drag)return false;
    const id=card.dataset.stageCard,p=project(id);
    if(!p)return false;
    let ghost;
    if(touch){
      ghost=document.createElement('div');ghost.className='pl-drag-ghost';
      ghost.textContent=p.name;root.querySelector('.is-stages').append(ghost);
    }
    const pane=root.querySelector('.pl-scroll,.pl-paper');
    drag={id,card,x,y,ghost,pane,outer:pane?.closest('.pl-map'),signature:JSON.stringify([p,api.getState().scheduleStages])};
    root.classList.add('pl-moving');card.classList.add('pl-lifted');
    frame=requestAnimationFrame(tick);
    return true;
  }
  function move(x,y){
    if(!drag)return;
    drag.x=x;drag.y=y;
    if(drag.ghost){
      const {offsetWidth:w,offsetHeight:h}=drag.ghost;
      const left=Math.max(6,Math.min(x-w/2,innerWidth-w-6));
      const top=y>h+22?y-h-16:y+16;
      drag.ghost.style.transform=`translate(${left}px,${top}px)`;
    }
    highlight();
  }
  function finish(x,y){
    if(!drag)return;
    const {id,signature,card}=drag;
    const target=targetAt(root,card,x,y);
    stop();blockedUntil=performance.now()+180;
    if(!target||!card.isConnected)return;
    const state=api.getState(),p=project(id);
    if(!api.canMaintain()||!p||JSON.stringify([p,state.scheduleStages])!==signature){
      api.notify?.('项目或权限已更新，请重新选择');return;
    }
    const {plDrop,plView,plNode}=target.dataset;
    open(id,{drag:true,zone:plDrop||plView||plNode});
  }
  root.addEventListener('dragstart',e=>{
    const card=closest(e.target,'[data-stage-card][draggable=true]');
    if(!card)return;
    if(pointer||!begin(card,e.clientX,e.clientY,false)){e.preventDefault();return}
    e.dataTransfer.setData('application/x-workbench-stage','move');e.dataTransfer.effectAllowed='move';
  });
  root.addEventListener('dragover',e=>{
    if(!drag||pointer)return;
    e.preventDefault();move(e.clientX,e.clientY);
    e.dataTransfer.dropEffect=drag.over?'move':'none';
  });
  root.addEventListener('dragleave',e=>{
    if(drag&&!pointer&&!root.contains(e.relatedTarget))move(-100,-100);
  });
  root.addEventListener('drop',e=>{
    if(!drag||pointer)return;
    e.preventDefault();e.stopPropagation();finish(e.clientX,e.clientY);
  });
  document.addEventListener('dragend',()=>{if(drag&&!pointer)stop()});
  root.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||e.pointerType==='mouse'||!closest(e.target,'.pl-grip'))return;
    const card=closest(e.target,'[data-stage-card][draggable=true]');
    if(!card)return;
    pointer={id:e.pointerId,card,x:e.clientX,y:e.clientY};
    card.setPointerCapture(e.pointerId);
  });
  root.addEventListener('pointermove',e=>{
    if(e.pointerId!==pointer?.id)return;
    if(!drag&&Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>7)begin(pointer.card,e.clientX,e.clientY,true);
    if(drag){e.preventDefault();move(e.clientX,e.clientY)}
  });
  root.addEventListener('pointerup',e=>{
    if(e.pointerId!==pointer?.id)return;
    if(drag)finish(e.clientX,e.clientY);else pointer=null;
  });
  const cancelPointer=e=>{if(e.pointerId===pointer?.id)stop()};
  root.addEventListener('pointercancel',cancelPointer);
  root.addEventListener('lostpointercapture',cancelPointer);
  root.addEventListener('click',e=>{
    if(performance.now()<blockedUntil&&closest(e.target,'[data-stage-card],[data-pl-node],[data-pl-view]')){
      e.preventDefault();e.stopImmediatePropagation();
    }
  },true);
  document.addEventListener('keydown',e=>{if(drag&&e.key==='Escape')stop()},true);
  window.addEventListener('blur',stop);
  return stop;
}
