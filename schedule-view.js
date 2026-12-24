import {createStageBoard,icon} from './stage-board.js';
import {cardFlow} from './card-flow.js';
import {pipelinePriority} from './pipeline-model.js';
import {projectSchedule,matchProjects,monthCells,selectPeriod,addDays} from './schedule-model.js';
import {todayDate} from './delivery-model.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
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

function rowMarkup(row,today) {
  const priority=pipelinePriority(row);
  const rank=priority?`<span class="pl-rank ${priority.toLowerCase()}">${priority}</span>`:'';
  const owner=row.stageOwner||row.owner;
  const items=row.events.map(item=>{
    const tag=item.current?'节点':item.label;
    const title=item.current?'':item.title;
    const name=item.kind==='start'||item.owner!==owner?item.owner:'';
    const dot=item.kind==='start'?'sc-start':item.kind==='plan'?'sc-estimate':'';
    return `<span class="sc-item${item.late?' late':''}"><b class="${dot}"></b>
      <time datetime="${item.date}">${item.date===today?'今天':short(item.date,today)}</time>
      <span>${tag}${title?' · '+esc(title):''}${name?' · '+esc(name):''}</span></span>`;
  }).join('');
  return `<button type="button" class="sc-row" data-project-open="${esc(row.id)}" data-project-highlight="${esc(row.id)}">
    <span class="sc-project">${rank}${esc(row.name)}</span>
    <span class="sc-stage"><strong>${esc(row.stage)}</strong>${owner?`<small title="${row.stageOwner?'节点负责人':'项目负责人'}">${esc(owner)}</small>`:''}</span>
    <span class="sc-items">${items||'<span class="sc-placeholder">未排期</span>'}</span>
  </button>`;
}
function listMarkup(rows,period,today){
  const visible=selectPeriod(rows,period,today);
  const label=period.length===10?md(period)+' · 周'+weekdays[new Date(period+'T00:00:00Z').getUTCDay()]:period.length===7?monthLabel(period):'';
  const tabs=[['all','全部日程'],['week','近 7 天'],['undated','未排期']];
  const filters=tabs.map(([key,name])=>`<button type="button" data-sc="${key}" aria-pressed="${period===key}">${name}<small>${selectPeriod(rows,key,today).length}</small></button>`).join('');
  return `<div class="sc-tabs">${filters}</div>
    ${label?`<div class="sc-context">${label} · ${visible.length} 个项目 <button type="button" data-sc="clear">清除日期 ×</button></div>`:''}
    ${visible.length?`<div class="sc-head" aria-hidden="true"><span>项目</span><span>节点或阶段 / 负责人</span><span>日程</span></div>
    ${visible.map(row=>rowMarkup(row,today)).join('')}`:
    `<div class="sc-empty">${!rows.length?'没有匹配的项目':label?label+' 没有安排':period==='week'?'近 7 天没有安排':'所有项目都已排期'}<button type="button" data-sc="reset">查看全部项目</button></div>`}`;
}

// Persist just the view state during edits and incoming board refreshes.
export function createScheduleView(root,api){
  const {getState,flush,afterRender}=api;
  const board=createStageBoard(root,{...api,redraw:paint,showMode:next=>{mode=next;root.replaceChildren();render()}});
  let mode='board';
  let period='all',query='',month='',lastDay='',projects=[];
  const active=()=>getState()?.display==='schedule';
  function paint(){
    if(mode!=='calendar'){
      board.paint(query,projects,lastDay,mode);
      afterRender?.();
      return;
    }
    const rows=matchProjects(projects,query);
    root.querySelector('.sc-dates').innerHTML=monthMarkup(rows,month,period,lastDay);
    root.querySelector('.sc-list').innerHTML=listMarkup(rows,period,lastDay);
    afterRender?.();
  }
  function render(){
    const day=todayDate();
    if(!month||(lastDay!==day&&period==='all'))month=day.slice(0,7);
    lastDay=day;
    const state=getState();
    projects=mode==='calendar'?projectSchedule(state.projects,day,state.scheduleStages):
      state.projects.map(p=>cardFlow(p,state.scheduleStages,day));
    if(!root.querySelector('.schedule-page')){
      root.innerHTML=`<section class="schedule-page ${mode!=='calendar'?'is-stages':''}" aria-label="项目日程">
        <div class="sc-tools">
          <div class="sc-modes" role="group" aria-label="日程视图">${[['board','项目看板'],['map','流程图'],['calendar','日历']].map(([id,label])=>`<button type="button" data-mode="${id}" aria-pressed="${id===mode}">${icon(id)}${label}</button>`).join('')}</div>
          <label class="sc-search"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6"/><path d="M13 13l5 5"/></svg><input type="search" aria-label="搜索项目、节点或负责人" placeholder="搜索项目、节点或负责人" value="${esc(query)}"></label>
          <a class="sc-chat" target="_blank" rel="noopener noreferrer" href="${chat}" title="在飞书私聊小研，告诉它要记的事情和时间">找小研记一条 <span aria-hidden="true">↗</span></a>
          ${mode!=='calendar'?'<div class="pl-tools"></div>':''}
        </div>
        ${mode!=='calendar'?'<div class="sb-body"></div>':'<div class="sc-body"><aside class="sc-dates"></aside><div class="sc-list"></div></div>'}
      </section>`;
      root.scrollTop=0;
    }
    paint();
  }
  root.addEventListener('input',event=>{
    if(!active()||!event.target.matches('.sc-search input'))return;
    query=event.target.value;paint();
    const pane=root.querySelector('.sb-scroll');if(pane){pane.scrollTop=0;if(!query)pane.scrollLeft=0;}
  });
  root.addEventListener('click',event=>{
    const tab=event.target.closest('.sc-modes [data-mode]');
    if(tab&&active()&&flush()){
      if(mode!==tab.dataset.mode){board.resetNode();mode=tab.dataset.mode;root.replaceChildren();render();}
      return;
    }
    const button=event.target.closest('[data-sc]');
    if(!active()||!button||!flush())return;
    const key=button.dataset.sc;
    if(key==='next'||key==='prev'){
      month=addDays(month+'-01',key==='next'?32:-1).slice(0,7);
      period=month;
    }else if(key==='today'){period=lastDay;month=lastDay.slice(0,7);}
    else if(key==='month')period=month;
    else if(key==='reset'||key==='clear'||period===key){
      period='all';
      if(key==='reset'){query='';root.querySelector('.sc-search input').value='';}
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
