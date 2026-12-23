import {arrangeCard,laneProjects,stageColumns,boardLane,placeDraft,initialDraft} from './schedule-stages.js';
import {editColumns} from './stage-settings.js';

const rollback={rollbackOnSaveFailure:true};

// Reorder only the view. Recording progress always goes through the stage editor.
export function stageControls(root,api){
  const {getState,update,canMaintain,flush,editor,field,notify}=api;
  let menu;
  function close(){
    menu?.remove();
    menu=null;
  }
  function show(trigger,items){
    close();
    const panel=document.createElement('div');
    menu=panel;
    panel.className='sb-popup';
    panel.setAttribute('popover','auto');
    panel.setAttribute('aria-label',trigger.getAttribute('aria-label'));
    for(const [title,call,disabled] of items){
      const button=document.createElement('button');
      button.type='button';
      button.textContent=title;
      button.disabled=!!disabled;
      button.onclick=()=>{
        close();
        if(canMaintain()&&trigger.isConnected&&flush())call();
      };
      panel.append(button);
    }
    panel.addEventListener('toggle',e=>{if(e.newState==='closed'&&panel===menu)close();});
    panel.addEventListener('keydown',e=>{
      const options=[...panel.querySelectorAll('button:enabled')];
      if(e.key==='Escape'){close();trigger.focus();return;}
      if(!['ArrowDown','ArrowUp'].includes(e.key))return;
      e.preventDefault();
      options[(options.indexOf(e.target)+(e.key==='ArrowDown'?1:-1)+options.length)%options.length]?.focus();
    });
    document.body.append(panel);
    panel.showPopover();
    const rect=trigger.getBoundingClientRect();
    panel.style.left=Math.max(6,Math.min(innerWidth-panel.offsetWidth-6,rect.right-panel.offsetWidth))+'px';
    panel.style.top=Math.max(6,rect.bottom+panel.offsetHeight+8>innerHeight?rect.top-panel.offsetHeight-4:rect.bottom+4)+'px';
    panel.querySelector('button:enabled')?.focus({preventScroll:true});
  }
  function rename(p){
    const name=p.name;
    editor('重命名项目',field('name','项目名称',name,'text','required maxlength="180"')+
      '<p class="sb-explain">自由画板和项目列表会同步更名。</p>',form=>{
      const project=getState().projects.find(s=>s.id===p.id);
      if(!project||project.name!==name)throw Error('项目名称已更新，请重新打开');
      const value=form.get('name').trim();
      if(!value)throw Error('请填写项目名称');
      return value===name||update(()=>{project.name=value;},'项目已更名',rollback);
    });
    document.querySelector('#editorFields [name=name]').select();
  }
  function reorder(lane,id,before){
    if(!canMaintain()||!flush()||id===before)return;
    const all=getState().projects;
    const list=laneProjects(all,lane),i=list.findIndex(p=>p.id===id);
    if(i<0||before===(list[i+1]?.id??null))return;
    update(()=>{if(!arrangeCard(all,lane,id,before))throw Error('卡片位置已更新，请重试');},'已调整卡片顺序',rollback);
  }
  function moveLane(id,target,after){
    if(!canMaintain()||!flush()||target===id)return;
    const state=getState(),list=stageColumns(state.scheduleStages).slice();
    const i=list.findIndex(s=>s.id===id);
    if(i<0)return;
    const [c]=list.splice(i,1);
    const at=list.findIndex(s=>s.id===target);
    if(at<0||at+Number(after)===i)return;
    list.splice(at+Number(after),0,c);
    if(update(()=>{state.scheduleStages=list;},'已移动阶段',rollback)){
      root.querySelector(`[data-lane="${id}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  }
  function place(id,target,from){
    if(!canMaintain()||!flush())return;
    const state=getState(),p=state.projects.find(item=>item.id===id);
    if(!p||boardLane(p)!==from)return notify('项目进度已更新');
    if(target==='inbox'&&initialDraft(p)){
      const pending=JSON.stringify(p.scheduleDraft);
      editor('移回待归类','<p class="sb-explain">将清除这次暂存的阶段信息。原项目、节点和计划都会保留。</p>',()=>{
        const now=getState(),current=now.projects.find(item=>item.id===id);
        if(!current||pending!==JSON.stringify(current.scheduleDraft))throw Error('归类已更新，请重新打开');
        return update(()=>placeDraft(current,{id:'inbox'}),'已移回待归类',rollback);
      },'移回待归类');
      return;
    }
    const ok=update(()=>placeDraft(p,{id:target},{config:state.scheduleStages}),'已归类，点「补充」可确认阶段',rollback);
    if(ok)Array.from(root.querySelectorAll('[data-stage-card]')).find(el=>el.dataset.stageCard===id)?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function openMenu(trigger){
    const lane=trigger.closest('[data-lane]').dataset.lane;
    const state=getState(),list=laneProjects(state.projects,lane);
    if(trigger.matches('.sb-card-menu')){
      const id=trigger.closest('[data-stage-card]').dataset.stageCard;
      const i=list.findIndex(p=>p.id===id),p=list[i];
      if(!p||boardLane(p)!==lane)return notify('项目进度已更新');
      show(trigger,[
        ['重命名',()=>rename(p)],
        [lane==='frozen'?'恢复跟进':lane==='ended'?'重新推进':'移动到…',()=>api.changeStage(id)],
        ...(initialDraft(p)?[['移回待归类',()=>place(id,'inbox',lane)]]:[]),
        ['上移',()=>reorder(lane,id,list[i-1].id),i===0],
        ['下移',()=>reorder(lane,id,list[i+2]?.id??null),i===list.length-1]
      ]);
      return;
    }
    const columns=stageColumns(state.scheduleStages),index=columns.findIndex(c=>c.id===lane);
    const items=[
      ['编辑规则',()=>editColumns(api,{rulesFor:lane})],
      ['重命名阶段',()=>editColumns(api,{focus:lane})],
      ['在右侧新增阶段',()=>editColumns(api,{after:lane})],
      ['向左移',()=>moveLane(lane,columns[index-1].id,false),index===0],
      ['向右移',()=>moveLane(lane,columns[index+1].id,true),index===columns.length-1]
    ];
    if(list.some(p=>p.scheduleRank?.lane===lane)){
      items.push(['恢复默认排序',()=>update(()=>{
        for(const p of laneProjects(getState().projects,lane))delete p.scheduleRank;
      },'已恢复默认排序',rollback)]);
    }
    show(trigger,items);
  }
  root.addEventListener('scroll',close,true);
  window.addEventListener('resize',close);
  return {openMenu,reorder,moveLane,place,close};
}
