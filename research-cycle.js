import {isDeliveryDate,todayDate} from './delivery-model.js';
import {projectLifecycle} from './project-lifecycle.js';

export function validateResearchCycle(cycle,path='项目') {
  if(cycle===undefined)return;
  if(!isDeliveryDate(cycle?.startDate))throw Error(path+' 的研发开始日无效');
  // Older boards can include a disposition. Keep it intact without presenting it as an action.
  if(cycle.decision!==undefined && typeof cycle.decision!=='string')throw Error(path+' 的历史评估记录无效');
}

export function researchStartMarkup(project,editable) {
  const date=project.researchCycle?.startDate;
  const time=isDeliveryDate(date)?`<time class="detail-created-at" datetime="${date}">研发开始日 ${date}</time>`:'';
  if(!editable||projectLifecycle(project)!=='active')return time;
  const action=time?'修改研发开始日':'设置研发开始日';
  return `<button type="button" class="detail-created-at" data-research-edit title="${action}">${time||'＋ 研发开始日'}</button>`;
}

export function setResearchStart(project,startDate,today=todayDate()) {
  if(!project||projectLifecycle(project)!=='active')throw Error('仅推进中的项目可设置研发开始日。');
  if(startDate===''){delete project.researchCycle;return;}
  if(!isDeliveryDate(startDate)||startDate>today)throw Error('请填写有效的研发开始日，不能晚于今天。');
  project.researchCycle={...project.researchCycle,startDate};
}
