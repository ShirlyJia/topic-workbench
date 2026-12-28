import {esc} from './stage-settings.js';
import {icon} from './schedule-icons.js';
import {searchProjects,schedulePeople,hasFilter,onBoard} from './schedule-scope.js';
import {createStageBoard} from './stage-board.js';
import {cardFlow} from './card-flow.js';
import {pipelinePriority,priorityKey} from './pipeline-model.js';
import {meaningful} from './pipeline-reuse.js';
import {priorityHint} from './project-priorities.js';
import {calendarForRows,monthCells,selectPeriod,addDays} from './schedule-model.js';
import {todayDate} from './delivery-model.js';

const weekdays='日一二三四五六';
const monthLabel=ym=>ym.slice(0,4)+' 年 '+Number(ym.slice(5))+' 月';
const md=date=>Number(date.slice(5,7))+' 月 '+Number(date.slice(8))+' 日';
const short=(date,today)=>date.slice(0,4)===today.slice(0,4)?date.slice(5).replace('-','/'):date.replaceAll('-','/');
const arrow=direction=>`<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${direction<0?'M10 3L5 8l5 5':'M6 3l5 5-5 5'}"/></svg>`;

// Open the AI coworker's Feishu contact, never a shared chat or a user's personal list.
const chat='https://applink.feishu.cn/client/chat/open?openId=ou_9479e0fec83398a00bdb62ba988ae586';
function monthMarkup(rows,month,period,today){
  const dates=new Map();
  for(const row of rows)for(const event of row.events){
    if(!dates.has(event.date))dates.set(event.date,new Set());
    dates.get(event.date).add(event.kind);
  }
  const days=monthCells(month).map(date=>{
    const labels=dates.get(date),note=[labels?.has('node')?'节点':'',labels?.has('start')?'工程开工':'',labels?.has('plan')?'预计完成':''].filter(Boolean).join('、');
    return `<button type="button" class="sc-day${date.startsWith(month)?'':' outside'}" data-sc="${date}" aria-label="${date}${note?' '+note:''}" aria-pressed="${period===date}"${date===today?' aria-current="date"':''}>
      <span>${Number(date.slice(8))}</span><i aria-hidden="true">${labels?.has('node')?'<b></b>':''}${labels?.has('start')?'<b class="sc-start"></b>':''}${labels?.has('plan')?'<b class="sc-estimate"></b>':''}</i></button>`;
  }).join('');
  return `<section class="sc-month" aria-label="日历">
    <div class="sc-month-head"><button data-sc="month" type="button" title="查看整月" aria-pressed="${period===month}">${monthLabel(month)}</button>
    <button type="button" data-sc="prev" aria-label="上个月">${arrow(-1)}</button><button type="button" data-sc="today">今天</button><button type="button" data-sc="next" aria-label="下个月">${arrow(1)}</button></div>
    <div class="sc-grid">${[...'一二三四五六日'].map(x=>'<span>'+x+'</span>').join('')}${days}</div>
    <div class="sc-key"><span><b></b>节点日期</span><span><b class="sc-start"></b>工程开工</span><span><b class="sc-estimate"></b>预计完成</span></div>
  </section>`;
}

function rowMarkup(row,today,undated) {
  const priority=pipelinePriority(row);
  const rank=priority?`<span class="pl-rank ${priorityKey(priority)}" title="${priorityHint(priority)}">${priority}</span>`:'';
  const owner=row.stageOwner||row.owner;
  const stage=(row.stage||'').split(' · ');
  const items=row.events.map(item=>{
    const tag=item.current?'节点':item.label;
    const duplicate=row.stage===item.title||stage.includes(item.title);
    const title=item.current?(duplicate?'':meaningful(item.title)):item.title;
    const name=item.owner!==owner?item.owner:'';
    const dot=item.kind==='start'?'sc-start':item.kind==='plan'?'sc-estimate':'';
    return `<span class="sc-item${item.late?' late':''}"><b class="${dot}"></b>
      <time datetime="${item.date}">${item.date===today?'今天':short(item.date,today)}</time>
      <span>${tag}${title?' · '+esc(title):''}${name?' · '+esc(name):''}</span></span>`;
  }).join('');
  const label=stage.length===2&&stage[0]===stage[1]?stage[0]:row.stage;
  return `<button type="button" class="sc-row${undated?' sc-undated':''}" data-project-open="${esc(row.id)}" data-project-highlight="${esc(row.id)}">
    <span class="sc-project">${rank}${esc(row.name)}</span>
    <span class="sc-stage"><strong>${esc(label)}</strong>${owner?`<small title="${row.stageOwner?'当前负责人':'项目负责人'}">${esc(owner)}</small>`:''}</span>
    ${undated?'':`<span class="sc-items">${items||'<span class="sc-placeholder">未排期</span>'}</span>`}
  </button>`;
}
function listMarkup(rows,period,today,filtered){
  const visible=selectPeriod(rows,period,today);
  const label=period.length===10?md(period)+' · 周'+weekdays[new Date(period+'T00:00:00Z').getUTCDay()]:period.length===7?monthLabel(period):'';
  const tabs=[['all','全部日程'],['week','近 7 天'],['undated','未排期']];
  const filters=tabs.map(([key,name])=>`<button type="button" data-sc="${key}" aria-pressed="${period===key}">${name}<small>${selectPeriod(rows,key,today).length}</small></button>`).join('');
  const undated=period==='undated';
  const selected=label?`<button type="button" class="sc-context" data-sc="clear" title="清除日期" aria-label="${label}，${visible.length} 个项目，清除日期">${label}<small>${visible.length} 项</small>${icon('close',14)}</button>`:'';
  const header=`<div class="sc-tabs">${filters}${selected}</div>`;
  if(!visible.length){
    const message=!rows.length?(filtered?'没有匹配的项目':'暂无日程'):label?'没有安排':period==='week'?'近 7 天没有安排':'所有项目都已排期';
    return header+`<div class="sc-empty">${message}${filtered?'<button type="button" data-sc="reset">清除筛选</button>':''}</div>`;
  }
  return header+`<div class="sc-head${undated?' sc-undated':''}" aria-hidden="true"><span>项目</span><span>当前进度 / 负责人</span>${undated?'':'<span>日程</span>'}</div>
    ${visible.map(row=>rowMarkup(row,today,undated)).join('')}`;
}

// One search and one owner selection across the board, diagram and calendar.
export function createScheduleView(root,api){
  const {getState,flush,afterRender}=api;
  const scope={query:'',owner:'',view:'all',node:''};
  const board=createStageBoard(root,{...api,redraw:paint},scope);
  let mode='board',period='all',month='',lastDay='',projects=[],calendar=[];
  let calendarScroll=0,ownerKey='',returnTo=null;
  const active=()=>getState()?.display==='schedule';
  function switchMode(next){
    if(mode===next||!flush())return;
    if(mode==='calendar')calendarScroll=root.scrollTop;
    else board.leave();
    mode=next;
    root.replaceChildren();
    render();
    root.scrollTop=mode==='calendar'?calendarScroll:0;
    root.querySelector('[data-mode="'+mode+'"]')?.focus({preventScroll:true});
  }
  function paint(){
    const common=searchProjects(projects,scope,calendar,lastDay);
    const clear=root.querySelector('[data-sc-clear]');
    clear.hidden=!scope.query;
    if(mode==='calendar'){
      const ids=new Set(common.map(row=>row.p.id));
      const rows=calendar.filter(r=>ids.has(r.id));
      root.querySelector('.sc-dates').innerHTML=monthMarkup(rows,month,period,lastDay);
      root.querySelector('.sc-list').innerHTML=listMarkup(rows,period,lastDay,hasFilter(scope));
    }else board.paint(common,lastDay,mode,projects.length);
    afterRender?.();
    if(returnTo&&!getState().detail){
      root.querySelector(returnTo)?.focus({preventScroll:true});
      returnTo=null;
    }
  }
  function render(){
    const day=todayDate();
    if(!month||(lastDay!==day&&period==='all'))month=day.slice(0,7);
    lastDay=day;
    const state=getState(),edit=api.canMaintain();
    projects=state.projects.map(p=>cardFlow(p,state.scheduleStages,day));
    if(mode==='board')projects=projects.filter(onBoard);
    calendar=calendarForRows(projects,day,state.scheduleStages);
    const page=root.querySelector('.schedule-page');
    if(!page||Boolean(page.querySelector('[data-pl-new]'))!==edit){
      root.innerHTML=`<section class="schedule-page ${mode!=='calendar'?'is-stages':''}" aria-labelledby="scheduleNavLabel">
        <div class="sc-tools">
          <div class="sc-modes" role="group" aria-label="切换进度视图">${[['board','项目看板'],['map','流程图'],['calendar','日历']].map(([id,label])=>`<button type="button" data-mode="${id}" aria-pressed="${id===mode}">${icon(id)}${label}</button>`).join('')}</div>
          <div class="sc-search"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6"/><path d="M13 13l5 5"/></svg><input type="search" aria-label="搜索项目、节点或负责人" placeholder="搜索项目、节点、负责人" value="${esc(scope.query)}"><button type="button" data-sc-clear aria-label="清除搜索" title="清除搜索" hidden>${icon('close')}</button></div>
          <select data-pl-owner aria-label="筛选负责人"></select>
          <a class="sc-chat" target="_blank" rel="noopener noreferrer" href="${chat}" title="在飞书私聊小研，告诉它要记的事情和时间">找小研记一条 <span aria-hidden="true">↗</span></a>
          ${edit?`<button type="button" data-pl-new>${icon('add',16)}新建卡片</button>`: ''}
        </div>
        ${mode!=='calendar'?'<div class="sb-body"></div>':'<div class="sc-body"><aside class="sc-dates"></aside><div class="sc-list"></div></div>'}
      </section>`;
      root.scrollTop=0;
      ownerKey='';
    }
    const names=[...new Set(projects.flatMap(schedulePeople))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
    if(!names.includes(scope.owner))scope.owner='';
    const picker=root.querySelector('[data-pl-owner]');
    const key=JSON.stringify(names);
    if(key!==ownerKey){
      picker.replaceChildren(new Option('全部负责人',''),...names.map(name=>new Option(name,name)));
      ownerKey=key;
    }
    picker.value=scope.owner;
    paint();
  }
  function filter(query,owner,globalSearch=true){
    scope.query=query;scope.owner=owner;
    const input=root.querySelector('.sc-search input');
    if(input.value!==query)input.value=query;
    root.querySelector('[data-pl-owner]').value=owner;
    if(globalSearch)board.resetFilters();
    else board.scrollToStart();
    calendarScroll=0;
    root.scrollTop=0;
    paint();
  }
  root.addEventListener('input',e=>{
    if(active()&&e.target.matches('.sc-search input'))filter(e.target.value,scope.owner,!!e.target.value.trim());
  });
  root.addEventListener('change',e=>{
    if(active()&&e.target.matches('[data-pl-owner]'))filter(scope.query,e.target.value,false);
  });
  root.addEventListener('click',event=>{
    if(!active())return;
    const project=event.target.closest('[data-project-open],[data-pl-field]');
    if(project&&!getState().detail){
      const pid=project.dataset.projectOpen||project.closest('[data-stage-card]').dataset.stageCard;
      // Native plan-date dialogs keep their own focus, with no project drawer.
      requestAnimationFrame(()=>{
        if(getState().detail===pid)returnTo='[data-project-open="'+CSS.escape(pid)+'"]';
      });
    }
  },true);
  root.addEventListener('click',event=>{
    if(!active())return;
    const tab=event.target.closest('.sc-modes [data-mode]');
    if(tab)return switchMode(tab.dataset.mode);
    if(event.target.closest('[data-pl-new]')&&api.canMaintain())return api.newCard(id=>{
      if(!active())return;
      const selector='[data-stage-card="'+CSS.escape(id)+'"],.sc-row[data-project-open="'+CSS.escape(id)+'"]';
      if(!root.querySelector(selector)){
        period='all';
        filter('','');
      }
      requestAnimationFrame(()=>{
        const card=root.querySelector(selector);
        if(!card)return;
        card.scrollIntoView({block:'nearest',inline:'nearest'});
        (card.querySelector('.pl-more')||card).focus({preventScroll:true});
      });
    });
    const clearSearch=event.target.closest('[data-sc-clear]');
    if(clearSearch||event.target.closest('[data-pl-clear]')){
      if(clearSearch)filter('',scope.owner,false);
      else filter('','');
      root.querySelector('.sc-search input').focus({preventScroll:true});
      return;
    }
    const button=event.target.closest('[data-sc]');
    if(!button||!flush())return;
    const key=button.dataset.sc;
    if(key==='next'||key==='prev'){
      month=addDays(month+'-01',key==='next'?32:-1).slice(0,7);
      period=month;
    }else if(key==='today'){period=lastDay;month=lastDay.slice(0,7);}
    else if(key==='month')period=month;
    else if(key==='reset'||key==='clear'||period===key){
      period='all';
      if(key==='reset'){
        filter('','');
        root.querySelector('[data-sc="all"]')?.focus({preventScroll:true});
        return;
      }
    }else{
      period=key;
      if(key.length===10)month=key.slice(0,7);
      else if(key==='week')month=lastDay.slice(0,7);
    }
    paint();
    (root.querySelector(`[data-sc="${key}"]`)||root.querySelector('[data-sc="all"]'))?.focus({preventScroll:true});
  });
  const checkDate=()=>{if(active()&&!document.hidden&&lastDay!==todayDate())render();};
  document.addEventListener('visibilitychange',checkDate);
  setInterval(checkDate,60_000);
  return {render};
}
