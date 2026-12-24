import {cardFlow} from './card-flow.js';
import {projectLifecycle} from './project-lifecycle.js';
import {planPeople} from './plan-follow-up.js';
import {isDeliveryDate} from './delivery-model.js';
import {isSourcePlaceholder} from './presentation.js';

// Resolve the source behind the displayed value. A shared date or name alone
// cannot identify a plan, a workflow node or a staffed stage.
function dateField({p,info,when,date},plan){
  if(!isDeliveryDate(date))return null;
  if(when==='节点'||when==='后续'){
    const current=info.current,nodes=p.flow?.nodes||[];
    const at=nodes.indexOf(current);
    if(at<0)return null;
    const node=when==='节点'?current:nodes.slice(at+1).find(n=>!n.closesProject&&isDeliveryDate(n.estimatedDate));
    if(node?.id&&node.estimatedDate===date)return {source:'flow',id:node.id,label:'修改'+when+'日期'};
  }
  if(!plan)return null;
  if(when==='期望'&&plan.targetDate===date)return {source:'plan',id:plan.id,label:'修改期望日期'};
  if(['预计','交付'].includes(when)&&plan.estimatedDate===date)
    return {source:'plan',id:plan.id,label:'修改预计完成日期'};
  return null;
}

function ownerField(row,plan){
  const {p,info,formal,detailName,node}=row;
  // Stage sign-off, paired handovers and named roles use separate business
  // actions. Never route these to the general project assignee picker.
  if(detailName||formal||node==='accept'&&p.pipeline?.algorithmOwner&&p.pipeline?.contact)return null;
  const current=info.current;
  if(current?.assignees?.some(person=>person.name?.trim()))
    return {source:'flow',id:current.id,label:'修改节点负责人'};
  if(row.plan&&planPeople(row.plan).length)
    return plan?{source:'plan',id:plan.id,label:'修改计划跟进人'}:null;
  if(!row.displayNames.length&&(info.plans.choose||info.plans.broken))return null;
  return {source:'project',id:p.id,label:row.displayNames.length?'修改项目负责人':'设置项目负责人'};
}

export function scheduleFields(row){
  const {p,plan,delivery}=row;
  if(projectLifecycle(p)!=='active'||['frozen','ended','handoff'].includes(row.lane))
    return {date:null,owner:null};
  const editablePlan=plan?.id&&delivery?.kind!=='delivered'&&!p.detailLayout?.hidden?.includes('plans')&&
    !isSourcePlaceholder(p,plan)?plan:null;
  return {date:dateField(row,editablePlan),owner:ownerField(row,editablePlan)};
}

export function openScheduleField(row,kind,api){
  if(!['owner','date'].includes(kind)||!api.canMaintain())return false;
  const before=scheduleFields(row)[kind];
  if(!before||api.flush()===false||!api.canMaintain())return false;
  const state=api.getState(),pid=row.p.id;
  const project=state.projects.find(p=>p.id===pid);
  const current=project&&cardFlow(project,state.scheduleStages);
  const field=current&&scheduleFields(current)[kind];
  if(!field||field.source!==before.source||field.id!==before.id||
      (kind==='date'?row.date!==current.date||row.when!==current.when:
        JSON.stringify(row.displayNames)!==JSON.stringify(current.displayNames))){
    api.notify?.('项目已更新，请重新选择');
    return false;
  }
  if(field.source==='plan'&&kind==='date'&&api.editDelivery)
    return api.editDelivery(pid,field.id)!==false;

  // Use the same editor controls as a regular detail visit, including permission,
  // notification, confirmation and undo handling. Stay in the current view.
  if(!api.openProject(pid,null,true,{preserveView:true}))return false;
  const attr=field.source==='project'?'data-assignee-trigger':
    field.source==='flow'?(kind==='date'?'data-flow-calendar':'data-flow-assignee'):
    kind==='date'?'data-delivery-edit':'data-plan-assignee';
  const trigger=[...document.querySelectorAll('#detailBody button['+attr+']')].find(button=>
    field.source==='project'||button.getAttribute(attr)===field.id);
  if(!trigger||trigger.disabled||!api.canMaintain())return false;
  trigger.scrollIntoView({block:'center',inline:'nearest'});
  trigger.focus({preventScroll:true});
  trigger.click();
  return true;
}
