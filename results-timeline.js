import {stageKey,stageNames,transferred,dispositions} from './schedule-stages.js';
import {frozenNote} from './frozen-note.js';
import {projectTeamCaption,projectTeamLabel} from './project-teams.js';
import {parentCardMarkup} from './child-projects.js';
import {richEditorMarkup, richHTML, richHasContent} from './rich-text.js?v=20261030-card-preview';
import {isDeliveryDate, todayDate} from './delivery-model.js';
import {displayDescription} from './presentation.js';
import {projectLifecycle,isHistoryProject,lifecycleLabels,lifecycleField,lifecycleConclusionLabel,lifecycleDate} from './project-lifecycle.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function closingDay(value) {
  if (isDeliveryDate(value)) return value;
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/i.test(value)) return '';
  return isDeliveryDate(value.slice(0,10)) && Number.isFinite(Date.parse(value)) ? todayDate(value) : '';
}

function entryMarkup(project, date, data, editable, showStatus) {
  const pid = esc(project.id);
  const stamp = date
    ? `<time datetime="${date}"><span>${date.slice(0,4)} 年</span><strong>${Number(date.slice(5,7))} 月 ${Number(date.slice(8))} 日</strong></time>`
    : '<span class="result-undated">日期待补</span>';
  const description = displayDescription(project.description);
  const formatted = project.richText || {};
  const facts = (title, value, html) => richHasContent({text:value||'', html:html||''})
    ? '<div class="result-fact"><span class="result-label">'+title+'</span><div class="rich-content">'+richHTML(html,value)+'</div></div>' : '';
  const kind=projectLifecycle(project),field=lifecycleField(project),label=lifecycleConclusionLabel(project);
  const freeze=frozenNote(project);
  const value=kind==='frozen'?freeze.text:project[field]??(kind==='terminated'?project.result:'')??'';
  const html=kind==='frozen'?freeze.html:formatted[field]??(kind==='terminated'?formatted.result:'')??'';
  const conclusion=editable
    ? richEditorMarkup({value,html,label:project.name+'的'+label,placeholder:'点击填写',attrs:'data-inline="'+field+'" data-timeline-pid="'+pid+'"',collapsible:true})
    : richHasContent({text:value,html})?'<div class="rich-content">'+richHTML(html,value)+'</div>':'';
  const labelText=transferred(project)?'落地完成 · '+(dispositions[project.scheduleStage?.outcome]||stageNames(data.scheduleStages)[stageKey(project)]):lifecycleLabels[kind];
  const status = showStatus||transferred(project)?'<span class="lifecycle-badge '+kind+'">'+esc(labelText)+'</span>':'';

  const teams = projectTeamLabel(project);
  const participation = editable
    ? `<button type="button" class="result-teams${teams?'':' is-empty'}" data-project-open="${pid}" data-edit-teams title="修改${projectTeamCaption}" aria-label="修改${projectTeamCaption}，${teams||'未标记'}">${teams||'＋ '+projectTeamCaption}</button>`
    : teams ? `<span class="result-teams" title="${projectTeamCaption}">${teams}</span>` : '';
  const materials = project.materials?.length || 0;
  const parent=parentCardMarkup(project.id,data);
  const record=conclusion?`<div class="result-conclusion"><span class="result-label">${label}</span>${conclusion}</div>`:'';
  const context=richHasContent({text:description,html:formatted.description})?
    '<details class="result-context"><summary>问题陈述</summary><div class="rich-content">'+richHTML(formatted.description,description)+'</div></details>':'';
  const reopen=editable?`<button type="button" data-reopen-project="${pid}">${transferred(project)?'重启研究':'恢复跟进'}</button>`:'';
  return `<li class="result-event lifecycle-${kind}">
    <div class="result-stamp">${stamp}</div>
    <article class="result-record" data-project-highlight="${pid}">
      <header><h3><button type="button" data-project-open="${pid}" title="打开项目详情">${esc(project.name)} <span class="result-open" aria-hidden="true">↗</span></button></h3>${participation}${status}</header>
      ${kind==='frozen'?record+parent:parent+record}
      ${kind==='frozen'?'':facts(kind==='completed'?'影响与证据':'已有进展与可复用信息',project.impact,formatted.impact)}
      ${context||materials||reopen?`<footer>${context}${materials?`<button type="button" data-project-open="${pid}">${materials} 份资料 ↗</button>`:''}${reopen}</footer>`:''}
    </article></li>`;
}

export const DEFAULT_HISTORY_FILTER = 'all';

export function resultsTimelineMarkup(data, matches=()=>true, filter=DEFAULT_HISTORY_FILTER, {editable=false}={}) {
  const closed = data.projects.filter(isHistoryProject);
  const matching = closed.filter(matches);
  const rows = matching.filter(p=>filter==='all'||projectLifecycle(p)===filter).map(project=>({project,kind:projectLifecycle(project),date:closingDay(lifecycleDate(project))}))
    .sort((a,b)=>Number(b.kind==='completed')-Number(a.kind==='completed')||
      b.date.localeCompare(a.date)||a.project.name.localeCompare(b.project.name,'zh-CN')||a.project.id.localeCompare(b.project.id));
  const options=['completed','terminated','frozen'];
  const heading = closed.length?'<div class="history-heading"><div class="history-filters" role="group" aria-label="历史项目状态">'+options.map(value=>'<button type="button" data-history-filter="'+value+'"'+(value===filter?' class="active" title="再次点击取消筛选"':'')+' aria-pressed="'+(value===filter)+'">'+lifecycleLabels[value]+'<span>'+matching.filter(p=>projectLifecycle(p)===value).length+'</span></button>').join('')+'</div></div>':'';
  if (!rows.length) return heading + (closed.length
    ? '<div class="view-empty"><strong>没有匹配的记录</strong><p>切换状态或清除筛选后查看。</p></div>'
    : '<div class="view-empty"><strong>还没有历史记录</strong><p>结项、终止或暂时搁置的项目都会留在这里。</p></div>');
  return heading + '<ol class="result-timeline" aria-label="'+(filter==='all'?'已完成优先，各自按记录日期从近到远':'按记录日期从近到远')+'">'+rows.map(({project,date})=>entryMarkup(project,date,data,editable,filter==='all')).join('')+'</ol>';
}
