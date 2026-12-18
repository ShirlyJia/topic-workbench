import {assignmentPeople,saveDirectoryRefs,validateDirectoryRefs,canRemind,assigneeNameLimit,isFlowMemberRef,assigneeListMarkup} from './project-assignee.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key=people=>people.map(person=>person.name).join('、');
const reminderId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function planPeople(node) {
  // Older editors may still write the display string. Never infer an identity from it.
  if(node.followUps?.length&&key(node.followUps)===node.owner)return assignmentPeople(node,node.followUps);
  const name=node.owner?.trim();
  return name?[{name}]:[];
}

export function validatePlanPeople(node,path='计划') {
  validateDirectoryRefs(node,path);
  const people=node.followUps,entry=node.assignmentReminder;
  if(people===undefined&&entry===undefined)return;
  if(!Array.isArray(people)||people.length>8||people.some(p=>typeof p?.name!=='string'||!p.name.trim()||
    (p.ref!==undefined&&(!isFlowMemberRef(p.ref)||p.name.length>assigneeNameLimit))||
    Object.keys(p).some(k=>!['name','ref'].includes(k))))throw Error(path+' 的跟进人无效');
  const refs=people.filter(p=>p.ref).map(p=>p.ref);
  if(new Set(refs).size!==refs.length)throw Error(path+' 的飞书成员重复');
  if(entry!==undefined&&(!entry||entry.nodeId!==node.id||typeof entry.id!=='string'||!reminderId.test(entry.id)||
    !Number.isSafeInteger(entry.at)||entry.at<=0||!Array.isArray(entry.recipients)||!entry.recipients.length||
    entry.recipients.length>8||!entry.recipients.every(ref=>refs.includes(ref))||
    new Set(entry.recipients).size!==entry.recipients.length))throw Error(path+' 的跟进提醒无效');
}

export function assignPlanPeople(node,values,notify=false) {
  const previous=new Set(planPeople(node).map(p=>p.ref));
  const people=values.map(({name,ref})=>ref?{name,ref}:{name});
  const recipients=values.filter(canRemind).map(p=>p.ref).filter(ref=>!previous.has(ref));
  const assignmentReminder=notify&&recipients.length?{id:crypto.randomUUID(),nodeId:node.id,at:Date.now(),recipients}:undefined;
  validatePlanPeople({id:node.id,followUps:people,assignmentReminder});
  // Keep the original owner field for existing cards, search and delivery history.
  saveDirectoryRefs(node,values);
  node.owner=key(people);
  if(people.length)node.followUps=people;else delete node.followUps;
  if(assignmentReminder)node.assignmentReminder=assignmentReminder;else delete node.assignmentReminder;
}

export function planPeopleMarkup(node,editable) {
  const people=planPeople(node),label=people.length?'编辑跟进人 · '+esc(key(people)):'选择计划跟进人';
  const badges=people.map(p=>p.ref?assigneeListMarkup([p]):
    '<span class="plan-written-owner" title="手动填写">'+esc(p.name)+'</span>').join('');
  const content=editable?'<button type="button" data-plan-assignee="'+esc(node.id)+'" aria-haspopup="dialog" aria-label="'+label+'">'+
    badges+'<span class="plan-person-add">'+(people.length?'＋':'＋ 选择飞书成员')+'</span></button>':(badges||'未填写');
  return '<div class="inline-field plan-follow-up"><span>跟进人</span><div>'+content+'</div></div>';
}
