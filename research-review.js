import {projectLifecycle} from './project-lifecycle.js';
import {assigneeListMarkup,projectAssignees} from './project-assignee.js';
import {readProjectFlow} from './project-flow.js';
import {todayDate} from './delivery-model.js';
import {researchTiming,reviewLabels} from './research-cycle.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hourglass='<svg viewBox="0 0 20 20" aria-hidden="true"><use href="#researchHourglass"/></svg>';
const options=selected=>Object.entries(reviewLabels).map(([key,label])=>
  '<option value="'+key+'"'+(selected===key?' selected':'')+'>'+label+'</option>').join('');

export function reviewMark(entry) {
  if(entry?.status!=='pending')return '';
  const label='待 Review · 已研发 '+entry.days+' 天，评估是否推给基模';
  return '<span class="research-mark" role="img" title="'+label+'" aria-label="'+label+'">'+hourglass+'</span>';
}

export function researchDetail(project,entry,editable) {
  const start=project.researchCycle?.startDate;
  if(!start&&(!editable||projectLifecycle(project)!=='active'))return '';
  const status=entry?.status;
  const label=entry?(entry.days?'已研发 '+entry.days+' 天':'今天开始研发')+(status?' · '+reviewLabels[status]:'')
    :start?'研发始于 '+esc(start):'＋ 研发开始日';
  const hint=start?'研发开始日 '+esc(start):'设置研发开始日，超过一个月后提醒评估';
  const attrs=' class="research-detail'+(status==='pending'?' is-pending':'')+'" title="'+hint+'"';
  const content=reviewMark(entry)+label;
  return editable&&projectLifecycle(project)==='active'
    ?'<button type="button" data-research-edit'+attrs+'>'+content+'</button>'
    :'<span'+attrs+'>'+content+'</span>';
}

function reviewRow({project,startDate,days,status},editable) {
  const pid=esc(project.id),name=esc(project.name);
  const flow=readProjectFlow(project),stage=flow.nodes.find(node=>node.id===flow.currentId);
  const people=assigneeListMarkup(projectAssignees(project),1);
  return '<li class="research-row" data-project-highlight="'+pid+'">'+
    '<button class="research-project" type="button" data-project-open="'+pid+'"><strong>'+name+'</strong>'+
      '<span><time datetime="'+startDate+'">'+startDate+'</time> 开始研发'+(stage?' · '+esc(stage.title):'')+'</span></button>'+
    '<span class="research-owner">'+(people||'未设置负责人')+'</span>'+
    '<span class="research-duration">'+days+' 天</span>'+
    (editable?'<select data-review-project="'+pid+'" aria-label="'+name+'的评估结论">'+options(status)+'</select>':'')+
    (status==='foundation'?'<button type="button" class="research-copy" data-review-copy="'+pid+'" aria-label="复制'+name+'的项目链接">复制链接</button>':'')+
    '</li>';
}

export function reviewPageMarkup(groups,filter,editable) {
  const tabs=Object.entries(reviewLabels).map(([key,label])=>
    '<button type="button" data-review-filter="'+key+'" aria-pressed="'+(filter===key)+'">'+label+' <span>'+groups[key].length+'</span></button>').join('');
  const rows=groups[filter];
  const empty=filter==='pending'?'暂无待 Review 的项目':'暂无「'+reviewLabels[filter]+'」的项目';
  return '<section class="research-page" data-filter="'+filter+'" aria-label="研发周期评估">'+
    '<p class="research-rule">从研发开始日算起，超过一个月且仍在推进的项目会进入清单。</p>'+
    '<div class="research-filters" role="group" aria-label="评估结论">'+tabs+'</div>'+
    (rows.length?'<ul class="research-rows">'+rows.map(row=>reviewRow(row,editable)).join('')+'</ul>':
      '<div class="research-empty"><strong>'+empty+'</strong>'+(filter==='pending'?'<p>'+(editable?'在项目详情顶部点「＋ 研发开始日」开始计时。':'仅统计已设置研发开始日的项目。')+'</p>':'')+'</div>')+
    (rows.length&&editable?'<p class="research-footnote">选「建议推基模」后，可复制项目链接分享。画板不会自动发送消息。</p>':'')+'</section>';
}

export function editResearchCycle(project,{editor,field,save}) {
  const initial=project.researchCycle, today=todayDate();
  editor('研发周期',field('researchStart','研发开始日',initial?.startDate||'','date','max="'+today+'"')+
    '<div class="research-date-help"><p data-research-hint aria-live="polite"></p>'+
      '<button type="button" data-clear-research>清空日期</button></div>'+
    '<label class="form-field" data-research-decision hidden><span>评估结论</span><select name="researchDecision">'+options(initial?.decision||'pending')+'</select></label>',
    form=>{
      const start=form.get('researchStart'),decision=form.get('researchDecision')||'pending';
      if(start===(initial?.startDate||'')&&decision===(initial?.decision||'pending'))return true;
      return save(start,decision);
    });
  const host=document.getElementById('editorFields'),input=host.querySelector('[name="researchStart"]');
  const control=host.querySelector('[data-research-decision]'),select=control.querySelector('select'),hint=host.querySelector('[data-research-hint]');
  const clear=host.querySelector('[data-clear-research]');
  function preview(){
    clear.hidden=!input.value;
    const timing=researchTiming(input.value,today);
    control.hidden=select.disabled=!timing?.due;
    hint.textContent=timing?.due?'已研发 '+timing.days+' 天。评估结论仅保存在画板中。':
      timing?'如仍在推进，将于 '+timing.reviewOn+' 进入待 Review 清单。'+(initial?.decision?'保存后将清除原评估结论。':''):
      input.value?'研发开始日不能晚于今天。':initial?'保存后将停止计时并清除本次评估结论。':'填实际开始研发的日期。超过一个月仍在推进时，评估是否推给基模。';
  }
  clear.addEventListener('click',()=>{input.value='';preview();input.focus();});
  input.addEventListener('input',preview);
  preview();
}
