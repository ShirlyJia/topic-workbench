import test from 'node:test';
import assert from 'node:assert/strict';
import {projectSchedule,matchProjects,selectPeriod} from '../schedule-model.js';
import {stages,stageNames} from '../schedule-stages.js';
import {deliveryCases} from '../delivery-model.js';

const today='2026-06-26';
const scheduleStage={id:'scheduled',startDate:'2026-07-02',owners:[{name:' 张三 '},{name:'李四'}]};

test('兼容旧数据，推进中的项目仍按有效排期显示开工，普通结项不显示',()=>{
  const rows=projectSchedule([
    {id:'valid',lifecycle:'active',scheduleStage},
    ...['frozen','completed','terminated'].map(lifecycle=>({id:lifecycle,lifecycle,scheduleStage})),
    {id:'other',scheduleStage:{...scheduleStage,id:'engineering'}},
    {id:'invalid',scheduleStage:{...scheduleStage,startDate:'2026-06-31'}},
    {id:'legacy'}
  ],today);
  assert.deepEqual(rows.map(row=>row.id),['valid','other','invalid','legacy']);
  for(const row of rows.slice(0,2))assert.deepEqual(row.events,[
    {kind:'start',label:'工程开工',date:'2026-07-02',owner:'张三、李四'}
  ]);
  assert.deepEqual(selectPeriod(rows,'undated',today).map(row=>row.id),['invalid','legacy']);
  for(const text of ['工程开工','李四','2026-07-02'])assert.deepEqual(matchProjects(rows,text),rows.slice(0,2));
});

test('工程接手后落地已完成，日历只保留工程开工、工程负责人和项目负责人',()=>{
  const project={
    id:'handover',lifecycle:'completed',closed:true,scheduleOutcome:'handedOff',scheduleStage,
    assignees:[{name:'项目甲'}],
    flow:{currentId:'old',nodes:[{id:'old',title:'旧节点',estimatedDate:today,assignees:[{name:'节点乙'}]}]},
    planNodes:[{title:'旧计划',estimatedDate:today,dateConfirmed:true}]
  };
  const config=stages.map(stage=>stage.id==='engineering'?{...stage,name:'工程已定档'}:stage);
  const rows=projectSchedule([project],today,config);
  assert.equal(rows.length,1);
  assert.equal(rows[0].stage,'工程已定档');
  assert.equal(projectSchedule([project],today)[0].stage,stageNames().engineering);
  assert.equal(rows[0].owner,'项目甲');
  assert.equal(rows[0].stageOwner,'');
  assert.deepEqual(rows[0].events,[{kind:'start',label:'工程开工',date:'2026-07-02',owner:'张三、李四'}]);
  for(const text of ['项目甲','张三','工程已定档'])assert.deepEqual(matchProjects(rows,text),rows);
  for(const text of ['旧节点','旧计划','节点乙'])assert.deepEqual(matchProjects(rows,text),[]);
  assert.deepEqual(selectPeriod(rows,today,today),[]);
  assert.deepEqual(selectPeriod(rows,scheduleStage.startDate,today),rows);
});

test('接手未排期、已结束、日期无效或其他结项去向均不带回旧日程',()=>{
  const handoff={lifecycle:'completed',scheduleOutcome:'handedOff',scheduleStage};
  const variants=[
    {scheduleStage:undefined},
    {scheduleStage:{...scheduleStage,id:'handoff'}},
    {scheduleStage:{...scheduleStage,id:'ended'}},
    {scheduleStage:{...scheduleStage,startDate:'2026-06-31'}},
    {scheduleOutcome:'research'},
    {lifecycle:'frozen'},
    {lifecycle:'terminated'}
  ];
  assert.deepEqual(projectSchedule(variants.map((fields,i)=>({id:String(i),...handoff,...fields})),today),[]);
});

test('按日、月、跨月近七天筛选开工，保留独立的节点和交付日',()=>{
  const rows=projectSchedule([{
    id:'a',scheduleStage,
    flow:{currentId:'current',nodes:[{id:'current',title:'评审',estimatedDate:today}]},
    planNodes:[{title:'交付',estimatedDate:'2026-07-03',dateConfirmed:true}]
  }],today);
  const kinds=period=>selectPeriod(rows,period,today).flatMap(row=>row.events.map(event=>event.kind));
  assert.deepEqual(kinds('2026-07-02'),['start']);
  assert.deepEqual(kinds('2026-07'),['start','plan']);
  assert.deepEqual(kinds('week'),['node','start']);
  assert.deepEqual(kinds('all'),['node','start','plan']);
});

test('开工日期已过时不改变项目状态，也不产生交付延期',()=>{
  const projects=[{id:'a',scheduleStage:{...scheduleStage,startDate:'2026-06-01'}}];
  const original=structuredClone(projects);
  const [row]=projectSchedule(projects,today);
  assert.equal(row.events[0].kind,'start');
  assert.ok(!row.events[0].late);
  assert.deepEqual(projects,original);
  assert.deepEqual(deliveryCases({projects},{today}),[]);
});
