import {isClosedProject} from './workbench-model.js';
import {isDeliveryDate} from './delivery-model.js';
import {projectLifecycle,recordProjectLifecycle,lifecycleToday,lifecycleLabels} from './project-lifecycle.js';
import {assignmentPeople,saveDirectoryRefs,validateDirectoryRefs,canRemind,assigneeNameLimit,isAssigneeAvatar,isFlowMemberRef} from './project-assignee.js';

/** Project-owned, optional progress notes. Node order never imposes a workflow. */
const clone = value => JSON.parse(JSON.stringify(value));
const object = value => value && typeof value === 'object' && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const defaultNodes = () => [
  {id:'start', title:'开始', closesProject:false},
  {id:'doing', title:'进行中', closesProject:false},
  {id:'closed', title:'已关闭', closesProject:true}
];
const assigneeLimit=8;
const entryIdPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const reminderRefs=node=>[...new Set(assignmentPeople(node).filter(canRemind).map(person=>person.ref))];

export function validateProjectFlow(flow, path = 'flow') {
  if (flow === undefined) return true;
  if (!object(flow) || !Array.isArray(flow.nodes)) throw Error(`${path} 必须包含节点数组`);
  const ids = new Set();
  for (const node of flow.nodes) {
    if (!object(node) || typeof node.id !== 'string' || !node.id.trim() || ids.has(node.id)) throw Error(`${path} 节点标识无效或重复`);
    if (typeof node.title !== 'string' || !node.title.trim()) throw Error(`${path} 节点名称不能为空`);
    if (typeof node.closesProject !== 'boolean') throw Error(`${path} 节点结束标记必须为布尔值`);
    if (node.estimatedDate!==undefined&&!isDeliveryDate(node.estimatedDate)) throw Error(path+' 节点预计完成日期无效');
    validateDirectoryRefs(node,path);
    if (node.assignees!==undefined && (!Array.isArray(node.assignees)||node.assignees.length>assigneeLimit || node.assignees.some(person=>
      !object(person)||typeof person.name!=='string'||!person.name.trim()||person.name.length>assigneeNameLimit||
      (person.ref!==undefined&&!isFlowMemberRef(person.ref))||(person.avatar!==undefined&&!isAssigneeAvatar(person.avatar))||
      Object.keys(person).some(key=>!['name','ref','avatar'].includes(key))))) throw Error(`${path} 节点负责人无效（最多 ${assigneeLimit} 人）`);
    if (node.notifyOnEntry!==undefined && (typeof node.notifyOnEntry!=='boolean'||(node.notifyOnEntry&&!node.assignees?.some(p=>isFlowMemberRef(p.ref))))) throw Error(`${path} 飞书提醒需要已登录工作台的负责人`);
    ids.add(node.id);
  }
  if (flow.currentId !== null && (typeof flow.currentId !== 'string' || !ids.has(flow.currentId))) throw Error(`${path} 当前节点不存在`);
  const entry=flow.reminderEntry;
  if(entry!==undefined && (!object(entry)||typeof entry.id!=='string'||!entryIdPattern.test(entry.id)||typeof entry.nodeId!=='string'||!entry.nodeId||
    !Number.isSafeInteger(entry.at)||entry.at<=0||!Array.isArray(entry.recipients)||!entry.recipients.length||entry.recipients.length>assigneeLimit||
    !entry.recipients.every(isFlowMemberRef)||new Set(entry.recipients).size!==entry.recipients.length)) throw Error(`${path} 流转提醒无效`);
  return true;
}

/** Reads old projects without migrating, resetting, or writing them. */
export function readProjectFlow(project) {
  if (project?.flow !== undefined) {
    validateProjectFlow(project.flow);
    const flow=clone(project.flow);
    // An older editor can move the project while preserving this newer field.
    if(flow.reminderEntry?.nodeId!==flow.currentId)delete flow.reminderEntry;
    // An older client may have treated every directory ref as a recipient.
    for(const node of flow.nodes)if(node.directoryOnlyRefs)restrictReminders(flow,node);
    return flow;
  }
  return {nodes:defaultNodes(), currentId:isClosedProject(project) ? 'closed' : 'doing'};
}

function saveFlow(project, flow) {
  if (!object(project)) throw Error('项目格式无效');
  validateProjectFlow(flow);
  project.flow = flow;
}
function nodeId(flow, factory) {
  const id = factory ? factory() : 'flow-' + globalThis.crypto.randomUUID();
  if (typeof id !== 'string' || !id.trim() || flow.nodes.some(node => node.id === id)) throw Error('新节点标识无效或重复');
  return id;
}
function titleText(title) {
  if (typeof title !== 'string' || !title.trim()) throw Error('节点名称不能为空');
  return title.trim();
}
function today() {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}
function closingDate(project, date) {
  if (project.closedAt) return project.closedAt;
  const value = date ?? today();
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value + 'T00:00:00Z')) || new Date(value + 'T00:00:00Z').toISOString().slice(0,10) !== value) throw Error('结束日期格式无效');
  return value;
}

export function renameFlowNode(project, id, title) {
  const flow = readProjectFlow(project), node = flow.nodes.find(item => item.id === id);
  if (!node) return false;
  node.title = titleText(title);
  saveFlow(project, flow);
  return true;
}

/** Empty flows stay empty until the user explicitly inserts a node. */
export function insertFlowNode(project, afterId = null, {title = '新节点', idFactory} = {}) {
  const flow = readProjectFlow(project);
  const index = afterId === null ? flow.nodes.length - 1 : flow.nodes.findIndex(node => node.id === afterId);
  if (afterId !== null && index < 0) throw Error('插入位置不存在');
  const node = {id:nodeId(flow,idFactory), title:titleText(title), closesProject:false};
  flow.nodes.splice(index + 1, 0, node);
  saveFlow(project, flow);
  return clone(node);
}

export function removeFlowNode(project, id) {
  const flow = readProjectFlow(project), index = flow.nodes.findIndex(node => node.id === id);
  if (index < 0) return false;
  const removed = flow.nodes[index];
  flow.nodes.splice(index, 1);
  if (flow.currentId === id) {
    const candidates = flow.nodes.map((node, position) => ({node,position}))
      .filter(({node}) => node.closesProject === removed.closesProject)
      .sort((a,b) => Math.abs(a.position-index)-Math.abs(b.position-index) || a.position-b.position);
    flow.currentId = candidates[0]?.node.id ?? null;
    delete flow.reminderEntry;
  }
  saveFlow(project, flow);
  return true;
}

/** Absolute zero-based destination; moving labels never closes/reopens the project. */
export function moveFlowNode(project, id, toIndex) {
  const flow = readProjectFlow(project), index = flow.nodes.findIndex(node => node.id === id);
  if (index < 0) return false;
  if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex >= flow.nodes.length) return false;
  if (index === toIndex) return false;
  const [node] = flow.nodes.splice(index, 1);
  flow.nodes.splice(toIndex, 0, node);
  saveFlow(project, flow);
  return true;
}

/** An explicit node marker, independent of its wording or position. */
export function setFlowNodeClosing(project, id, closesProject) {
  if (typeof closesProject !== 'boolean') throw Error('结束标记必须为布尔值');
  const flow = readProjectFlow(project), node = flow.nodes.find(item => item.id === id);
  if (!node) return false;
  node.closesProject = closesProject;
  saveFlow(project, flow);
  return true;
}

// A node date describes the schedule only. It never moves the current step,
// creates a delivery commitment or changes the entry reminder.
export function setFlowNodeDate(project,id,date) {
  const flow=readProjectFlow(project),node=flow.nodes.find(item=>item.id===id);
  if(!node||(node.estimatedDate??'')===date)return false;
  if(date==='')delete node.estimatedDate;
  else {
    if(!isDeliveryDate(date))throw Error('节点预计完成日期无效');
    node.estimatedDate=date;
  }
  saveFlow(project,flow);
  return true;
}

export function setFlowNodeAssignees(project,id,people){
  const flow=readProjectFlow(project),node=flow.nodes.find(item=>item.id===id);
  if(!node)return false;
  saveDirectoryRefs(node,people);
  if(people.length)node.assignees=clone(people.map(({directoryOnly,...person})=>person));
  else delete node.assignees;
  restrictReminders(flow,node);
  saveFlow(project,flow);
  return true;
}

function restrictReminders(flow,node){
  const allowed=reminderRefs(node);
  if(!allowed.length)delete node.notifyOnEntry;
  if(flow.reminderEntry?.nodeId!==node.id)return;
  const remaining=flow.reminderEntry.recipients.filter(ref=>allowed.includes(ref));
  if(remaining.length)flow.reminderEntry.recipients=remaining;
  else delete flow.reminderEntry;
}

export function setFlowNodeReminder(project,id,enabled){
  const flow=readProjectFlow(project),node=flow.nodes.find(item=>item.id===id);
  if(!node)return false;
  if(enabled&&!reminderRefs(node).length)throw Error('飞书提醒需要已登录工作台的负责人');
  if(enabled)node.notifyOnEntry=true;
  else{
    delete node.notifyOnEntry;
    if(flow.currentId===id)delete flow.reminderEntry;
  }
  saveFlow(project,flow);
  return true;
}

function enterFlowNode(flow,id){
  if(flow.currentId===id)return;
  flow.currentId=id;
  delete flow.reminderEntry;
  const node=flow.nodes.find(item=>item.id===id);
  if(!node?.notifyOnEntry)return;
  flow.reminderEntry={id:globalThis.crypto.randomUUID(),nodeId:id,at:Date.now(),recipients:reminderRefs(node)};
}

/** Selecting a node is an explicit progress action; it is not a transition gate. */
export function setCurrentFlowNode(project, id, {date} = {}) {
  const flow = readProjectFlow(project), node = flow.nodes.find(item => item.id === id);
  if (!node) return false;
  const from=projectLifecycle(project);
  const closedAt = node.closesProject ? closingDate(project,date) : project.closedAt;
  enterFlowNode(flow,id);
  saveFlow(project, flow);
  project.closed = node.closesProject;
  if (node.closesProject) project.closedAt = closedAt;
  recordProjectLifecycle(project,from,node.closesProject?(from==='terminated'?'terminated':'completed'):'active',date||lifecycleToday());
  return true;
}

/** Keeps the existing finish/reopen action aligned with editable process nodes. */
export function setProjectClosed(project, closed, {date, idFactory, record=true} = {}) {
  if (typeof closed !== 'boolean') throw Error('项目结束状态必须为布尔值');
  const from=projectLifecycle(project);
  const flow = readProjectFlow(project), current = flow.nodes.find(node => node.id === flow.currentId);
  const closedAt = closed ? closingDate(project,date) : project.closedAt;
  if (closed) {
    let target = current?.closesProject ? current : flow.nodes.find(node => node.closesProject);
    if (!target) {
      target = {id:nodeId(flow,idFactory),title:'已关闭',closesProject:true};
      flow.nodes.push(target);
    }
    enterFlowNode(flow,target.id);
  } else if (!current || current.closesProject) {
    const currentIndex = flow.nodes.findIndex(node => node.id === flow.currentId);
    const before = flow.nodes.slice(0,currentIndex < 0 ? flow.nodes.length : currentIndex).filter(node => !node.closesProject);
    enterFlowNode(flow,before.at(-1)?.id ?? flow.nodes.find(node => !node.closesProject)?.id ?? null);
  }
  saveFlow(project, flow);
  project.closed = closed;
  if (closed) project.closedAt = closedAt;
  if(record)recordProjectLifecycle(project,from,closed?(from==='terminated'?'terminated':'completed'):'active',date||lifecycleToday());
  return true;
}

/** Freezing retains the current progress node and every placement reference. */
export function setProjectLifecycle(project,status,{date=lifecycleToday()}={}) {
  if(!Object.hasOwn(lifecycleLabels,status))throw Error('项目状态无效');
  const from=projectLifecycle(project);
  if(status!=='frozen'||isClosedProject(project))setProjectClosed(project,['completed','terminated'].includes(status),{date,record:false});
  if(status==='frozen'){project.closed=false;project.frozenAt=date;}
  else if(status!=='active')project.closedAt=date;
  recordProjectLifecycle(project,from,status,date);
  return true;
}
