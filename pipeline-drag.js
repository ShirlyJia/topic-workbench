import {inspect,actionNames,tracks,canRetry} from './pipeline-model.js';
import {quickTransfer} from './pipeline-quick.js';

// Dragging selects an existing transition. Neither the pointer nor the drop
// target can change a project. The editor revalidates before committing.
export function dropOptions(r){
  const m=r.p.pipeline||{},can=a=>r.main===a||r.more.includes(a),out=[];
  const add=(action,zone,label,params={})=>{
    if(can(action))out.push({action,zone,label:label||actionNames[action],...params});
  };
  if(r.forced){add('back','base','转回基模');return out}
  const node=r.track==='foundation'?'base':'algo';
  if(can('plan')){
    for(const [track,label] of Object.entries(tracks)){
      if(r.confirmedTrack&&r.confirmedTrack!==track)continue;
      add('plan',track==='foundation'?'base':'algo',label,{track});
    }
    if(r.lane==='research')add('plan','verify','提交验收',{track:r.track,then:'submit'});
  }
  add('grade','inbox','立项定级');
  add('long','long','长期跟踪');
  add('withdraw','inbox','撤回暂存');
  add('back','base','转回基模');
  add('scene','algo','转算法验证');
  add('next',node);add('retry',node);
  add('submit','verify','提交验收');add('publish','verify','提交成果');
  if(can('verify')||can('resolve')){
    const key=can('verify')?'verify':'resolve';
    const selected={transfer:['package','交给算法交付'],finish:['ended','研究结项'],next:['research','进入下一轮'],paper:['explore','撰写论文'],product:['explore','产品验证']}[m.dest];
    if(selected)add(key,...selected,{decision:'pass'});
    if(canRetry(m))add(key,'research','退回补验',{decision:'retry',branch:node});
    if(key==='verify')add(key,'exception','发起裁决',{decision:'dispute'});
    add(key,'frozen','冻结',{decision:'freeze'});
    add(key,'stop','终止研究',{decision:'stop'});
  }else add('freeze','frozen','冻结');
  add('record','package','核实原结论');
  add('record','accept','核实并提交交接',{then:'prepare'});
  add('prepare','accept','提交交接');
  add('receive','engineering','工程签收');
  add('missing','package','退回补件');
  add('retest',m.standard&&m.finding&&m.evidence?'verify':'research','退回补验',{branch:node});
  add('schedule','engineering','确认排期');add('cancel','handoff','撤销排期');
  add('reschedule','reschedule','改期');add('ship','ended','工程交付');
  add('stop','stop','停止投入');add('requeue','engineering','重新排期');
  add('resume','active','恢复跟进');
  add('updateLong','long','更新进展');
  return out;
}
export function forZone(options,zone){
  const matches=options.filter(x=>x.zone===zone);
  if(matches.length===1)return matches[0];
  if(zone==='inbox')return matches.find(x=>x.action==='withdraw');
  if(zone==='research')return matches.find(x=>x.decision==='retry')||options.find(x=>x.action==='back'||x.action==='scene');
  if(['algo','base'].includes(zone))return options.find(x=>x.zone==='research'&&x.branch===zone);
  if(zone==='handoff')return options.find(x=>x.action==='receive'||x.action==='requeue');
  if(zone==='ended')return options.find(x=>x.zone==='stop'&&x.action==='stop');
}
const mapZones={choose:'verify',entry:'inbox',source:'inbox',pause:'frozen',done:'ended',continue:'research'};
function zoneOf(el){
  if(el.hasAttribute('data-pl-view'))return el.dataset.plView;
  if(el.hasAttribute('data-pl-node'))return mapZones[el.dataset.plNode]||el.dataset.plNode;
  return el.dataset.plDrop;
}
const zones='[data-pl-drop],[data-pl-view],[data-pl-node]';
const closest=(el,css)=>el?.closest?.(css);
export function mountStageDrag(root,api,open){
  let drag=null,pointer=null,frame=0,blockedUntil=0;
  const project=id=>api.getState().projects.find(p=>p.id===id);
  const stop=()=>{
    cancelAnimationFrame(frame);
    if(drag){
      drag.tray.remove();drag.ghost?.remove();drag.card.classList.remove('pl-lifted');
      root.querySelectorAll('.pl-destination,.pl-over').forEach(el=>el.classList.remove('pl-destination','pl-over'));
      root.classList.remove('pl-moving');
    }
    drag=null;pointer=null;
  };
  const tick=()=>{
    if(!drag)return;
    const pane=root.querySelector('.pl-scroll,.pl-paper');
    if(!drag.card.isConnected||!api.canMaintain()){stop();return}
    if(pane){
      const rect=pane.getBoundingClientRect(),{x,y}=drag;
      if(x>=rect.left&&x<=rect.right&&y>=rect.top&&y<=rect.bottom){
        const delta=(p,a,b)=>p<a+30?-12:p>b-30?12:0;
        pane.scrollBy(delta(x,rect.left,rect.right),delta(y,rect.top,rect.bottom));
      }
    }
    frame=requestAnimationFrame(tick);
  };
  function begin(card,x,y,touch){
    if(!card||!api.canMaintain()||drag)return false;
    const id=card.dataset.stageCard,p=project(id);
    if(!p)return false;
    const r=inspect(p,api.getState().scheduleStages),options=dropOptions(r);
    if(!options.length)return false;
    const prompts=new Map(options.map(o=>{
      const q=quickTransfer(api.getState(),r,o);
      return [o,q?.direct?'松手直接流转':q?.fields.length?'松手补充缺项':'松手后确认'];
    }));
    const tray=document.createElement('div');
    tray.className='pl-drop-tray';tray.setAttribute('role','status');
    const lead=document.createElement('span');lead.textContent=r.forced?'超月无结果，仅可移交':'拖到下方阶段或这里';
    tray.append(lead);
    options.forEach((option,index)=>{
      const el=document.createElement('span');el.dataset.plTarget=String(index);el.textContent=option.label;
      tray.append(el);
    });
    const region=root.querySelector('.is-stages'),rect=region.getBoundingClientRect();
    tray.style.cssText=`top:${Math.max(2,rect.top)}px;left:${Math.max(2,rect.left)}px;width:${rect.width}px`;
    region.append(tray);
    let ghost;
    if(touch){
      ghost=document.createElement('div');ghost.className='pl-drag-ghost';
      ghost.textContent=p.name;region.append(ghost);
    }
    drag={id,card,x,y,options,prompts,tray,ghost,signature:JSON.stringify([p,api.getState().scheduleStages]),forced:r.forced};
    root.classList.add('pl-moving');card.classList.add('pl-lifted');
    root.querySelectorAll(zones).forEach(el=>{if(forZone(options,zoneOf(el)))el.classList.add('pl-destination')});
    frame=requestAnimationFrame(tick);
    return true;
  }
  function locate(x,y){
    const el=document.elementFromPoint(x,y);
    if(!el||!root.contains(el))return {};
    const target=closest(el,'[data-pl-target]');
    if(target)return {el:target,option:drag.options[Number(target.dataset.plTarget)]};
    if(closest(el,'[data-stage-card]')===drag.card)return {};
    const zone=closest(el,zones);
    if(!zone)return {};
    const name=zoneOf(zone);
    let option=forZone(drag.options,name);
    if(name==='research'&&!option&&drag.options.filter(x=>x.action==='plan').length===2){
      const b=zone.getBoundingClientRect();
      option=forZone(drag.options,x<b.left+b.width/2?'base':'algo');
    }
    return {el:zone,option};
  }
  function move(x,y){
    if(!drag)return;
    drag.x=x;drag.y=y;
    if(drag.ghost)drag.ghost.style.transform=`translate(${x+10}px,${y+10}px)`;
    const {el,option}=locate(x,y);
    drag.over?.classList.remove('pl-over');
    drag.over=option?el:null;
    drag.over?.classList.add('pl-over');
    drag.tray.firstChild.textContent=option?drag.prompts.get(option)+' · '+option.label:el?(drag.forced?'只能转回基模':'不可跳过当前节点'):drag.forced?'超月无结果，仅可移交':'拖至目标阶段';
  }
  function finish(x,y){
    if(!drag)return;
    const {option,el}=locate(x,y),{id,signature,forced}=drag;
    stop();blockedUntil=performance.now()+180;
    if(!option){
      if(el)api.notify?.(forced?'超过一个月无结果，须转回基模':'此阶段不能直接流转，请按当前卡片的下一步操作');
      return;
    }
    const state=api.getState(),p=project(id);
    if(!api.canMaintain()||!p||JSON.stringify([p,state.scheduleStages])!==signature||
      !dropOptions(inspect(p,state.scheduleStages)).some(x=>JSON.stringify(x)===JSON.stringify(option))){
      api.notify?.('项目或权限已更新，请重新选择');return;
    }
    open(id,{...option,drag:true});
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
  root.addEventListener('pointercancel',e=>{if(e.pointerId===pointer?.id)stop()});
  root.addEventListener('click',e=>{
    if(performance.now()<blockedUntil&&closest(e.target,'[data-stage-card],[data-pl-node],[data-pl-view]')){
      e.preventDefault();e.stopImmediatePropagation();
    }
  },true);
  document.addEventListener('keydown',e=>{if(drag&&e.key==='Escape')stop()},true);
  window.addEventListener('blur',stop);
  return stop;
}
