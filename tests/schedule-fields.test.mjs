import assert from 'node:assert/strict';
import test from 'node:test';
import {cardFlow} from '../card-flow.js';
import {moveOnBoard} from '../board-move.js';
import {openScheduleField,scheduleFields} from '../schedule-fields.js';

const date='2027-04-04',owners=[{name:'甲'},{name:'乙'}];
const flow=(...nodes)=>({currentId:'a',nodes});
const plan={id:'plan',title:'验证',estimatedDate:date,owner:'丙'};
const make=values=>({id:'p',name:'项目',planNodes:[],...values});
const fields=p=>scheduleFields(cardFlow(p));

test('项目、流程节点与计划负责人按卡面来源精确定位，显示名称相同也不串改',()=>{
  const p=make({assignees:owners});
  assert.equal(fields(p).owner.source,'project');
  assert.equal(fields(p).date,null);
  p.planNodes.push({...plan,owner:'甲'});
  assert.equal(fields(p).owner.source,'plan');
  p.flow=flow({id:'a',title:'准备',assignees:owners});
  assert.equal(fields(p).owner.source,'flow');
  p.scheduleDraft={id:'research',since:'2026-12-03',owners};
  assert.equal(fields(p).owner,null);
  assert.equal(fields(p).date.source,'plan');
  delete p.scheduleDraft;
  p.scheduleStage={id:'research',since:'2026-12-03',owners};
  assert.equal(fields(p).owner,null);
});

test('同日多节点选择原卡当前节点或其后第一个非结束节点，不把计划期望日当成交付日',()=>{
  const p=make({flow:flow({id:'before',title:'早期',estimatedDate:date},{id:'a',title:'当前'},
    {id:'closing',title:'完成',closesProject:true,estimatedDate:date},
    {id:'next',title:'下一项',estimatedDate:date},{id:'last',title:'最后一项',estimatedDate:date})});
  assert.equal(fields(p).date.id,'next');
  p.planNodes=[{...plan,estimatedDate:'',targetDate:date}];
  assert.equal(fields(p).date.label,'修改期望日期');
  p.flow.nodes[1].estimatedDate=date;
  assert.equal(fields(p).date.id,'a');
  p.planNodes[0].estimatedDate=date;
  assert.equal(fields(p).date.id,plan.id);
});

test('不为多义、隐藏或已结束的计划、交接双方、手动归档和冻结项目猜测编辑入口',()=>{
  const p=make({planNodes:[plan,{...plan,id:'second'}]});
  assert.deepEqual(fields(p),{date:null,owner:null});
  p.planNodes[1].focus=true;
  assert.equal(fields(p).owner.id,'second');
  p.detailLayout={hidden:['plans']};
  assert.deepEqual(fields(p),{date:null,owner:null});
  delete p.detailLayout;
  p.pipeline={algorithmOwner:'甲',contact:'乙'};
  moveOnBoard(cardFlow(p),'accept');
  assert.equal(fields(p).owner,null);
  moveOnBoard(cardFlow(p),'done');
  assert.deepEqual(fields(p),{date:null,owner:null});
  assert.deepEqual(fields(make({lifecycle:'frozen',assignees:owners})),{date:null,owner:null});
});

test('改期仅调用原交付编辑器，刷新后改期目标变化、未保存或没有权限均停止',()=>{
  const p=make({planNodes:[plan]}),before=structuredClone(p);
  const row=cardFlow(p),calls=[];
  const api={getState:()=>({projects:[p]}),flush:()=>true,canMaintain:()=>true,
    editDelivery:(...args)=>calls.push(args)};
  assert.ok(openScheduleField(row,'date',api));
  assert.deepEqual(p,before);
  assert.equal(openScheduleField(row,'date',{...api,flush:()=>false}),false);
  assert.equal(openScheduleField(row,'date',{...api,canMaintain:()=>false}),false);
  assert.equal(openScheduleField(row,'invalid',api),false);
  p.planNodes=[{...plan,id:'changed'}];
  assert.equal(openScheduleField(row,'date',api),false);
  assert.deepEqual(calls,[['p','plan']]);
});

test('原卡选人只触发当前节点的已有控件，不直接写入任何字段',t=>{
  const p=make({flow:flow({id:'a',title:'当前',assignees:owners})});
  const clicks=[],before=structuredClone(p);
  const root=globalThis.document;
  t.after(()=>{if(root)globalThis.document=root;else delete globalThis.document;});
  globalThis.document={querySelectorAll:selector=>{
    assert.equal(selector,'#detailBody button[data-flow-assignee]');
    return ['previous','a'].map(id=>({getAttribute:()=>id,scrollIntoView(){},focus(){},click:()=>clicks.push(id)}));
  }};
  const api={canMaintain:()=>true,flush:()=>true,getState:()=>({projects:[p]}),
    openProject:id=>id===p.id};
  assert.ok(openScheduleField(cardFlow(p),'owner',api));
  assert.deepEqual(clicks,['a']);
  assert.deepEqual(p,before);
});
