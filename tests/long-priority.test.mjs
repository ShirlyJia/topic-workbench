import test from 'node:test';
import assert from 'node:assert/strict';
import {cardFlow,checkNativeMove} from '../card-flow.js';
import {moveOnBoard} from '../board-move.js';
import {cardPriorities,priorities,pipelinePriority,pipelineSort,priorityKey,transition} from '../pipeline-model.js';
import {createPipelineEditor} from '../pipeline-editor.js';
import {stages,validateStage} from '../schedule-stages.js';
import {boardRows,inScope,searchProjects} from '../schedule-scope.js';
import {calendarForRows} from '../schedule-model.js';

const today='2026-12-24',owners=[{name:'甲'}];
const original=(id,priority)=>({id,name:id,priority,assignees:owners,planNodes:[
  {id:'one',title:'评估',estimatedDate:'2026-12-23',dateConfirmed:true}
]});
const read=p=>cardFlow(p,stages,today);
const change=(p,key)=>moveOnBoard(read(p),key,'维护人',today);
const state=p=>({projects:[p],scheduleStages:stages});
const scope={view:'all',node:'',query:'',owner:''};

test('日程、流程图、日历按 P0–P2、长期、未定级排序，长期不再匹配未定级',()=>{
  const cards=['','待定','未设置','未填写',' 长期 ','P2','P1','P0'].map((q,i)=>read(original(String(i),q)));
  const calendar=calendarForRows(cards,today,stages);
  const order=['P0','P1','P2','长期','','','',''];
  for(const list of [cards.toSorted(pipelineSort),boardRows(cards,{...scope,owner:'甲'}).rows,calendar])
    assert.deepEqual(list.map(pipelinePriority),order);
  const search=query=>searchProjects(cards,{...scope,query},calendar).map(r=>r.p.id);
  assert.deepEqual(search('长期'),['4']);
  assert.deepEqual(search('未定级'),['0','1','2','3']);
  assert.equal(calendar.find(r=>r.id==='4').events[0].date,'2026-12-23');
});

test('日程优先级可改回长期，不移动卡片，不修改已确认日期、跟踪和阶段记录',()=>{
  assert.deepEqual(cardPriorities,['P0','P1','P2','长期']);
  const key=priorityKey('长期');
  assert.notEqual(key,'long');
  for(const extra of [
    {},{pipeline:{pending:'缺材料',supplier:'甲',supplyDate:'2026-12-22'}},
    {flow:{currentId:'f',nodes:[{id:'f',title:'算法研发'}]}},
    {scheduleStage:{id:'research',owners,since:today}},
    {scheduleDraft:{id:'research',owners,since:today}},
    {closed:true,lifecycle:'completed',scheduleOutcome:'handedOff',
      scheduleStage:{id:'handoff',owners,since:today,link:'https://example.org/receipt'}}
  ]){
    const p={...original('卡片','P2'),...extra};
    const summarize=({lane,node,main,date,late,review})=>({lane,node,main,date,late,review});
    const before=structuredClone(p),position=summarize(read(p));
    assert.equal(change(p,key),'长期');
    assert.equal(change(p,key),undefined);
    change(p,'watch');
    validateStage(p,stages);
    assert.ok(inScope(read(p),'watch'));
    assert.deepEqual(summarize(read(p)),position);
    assert.equal(pipelinePriority(read(p)),'长期');
    const {scheduleHistory,...rest}=p;
    assert.deepEqual(rest,{...before,priority:'长期'});
    assert.equal(scheduleHistory[0].pipelineAction,'调整为 长期');
  }
});

test('长期分组只改位置，优先级控件只改级别，保留原有记录和撤销提示',()=>{
  const p=original('项目','P0');
  change(p,'long');
  assert.equal(read(p).node,'long');
  assert.equal(pipelinePriority(read(p)),'P0');
  change(p,'base');
  const board=state(p),messages=[];
  const open=createPipelineEditor({canMaintain:()=>true,flush:()=>true,getState:()=>board,actor:()=>'甲',
    update:apply=>{apply();return true},showUndo:msg=>messages.push(msg)});
  for(const value of ['长期','P1','长期']){
    open(p.id,'',null,'',{inline:true,zone:priorityKey(value)});
    const next=read(board.projects[0]);
    assert.equal(next.node,'base');
    assert.equal(next.date,'2026-12-23');
    assert.equal(pipelinePriority(next),value);
    assert.equal(messages.at(-1),'已调整为 '+value);
    assert.equal(next.p.pipeline,undefined);
    assert.ok(!inScope(next,'long'));
  }
});

test('正式开研和工程排期仍不接受长期',()=>{
  assert.deepEqual(priorities,['P0','P1','P2']);
  const p=original('项目','P1');
  change(p,priorityKey('长期'));
  assert.throws(()=>checkNativeMove(p,{id:'research',owners},'',stages,today),/定级/);
  const values={priority:'长期',owner:'甲',track:'algorithm'};
  assert.throws(()=>transition(state(p),p,'plan',values),/优先级/);
  const signed={...original('工程','长期'),closed:true,lifecycle:'completed',scheduleOutcome:'handedOff',
    scheduleStage:{id:'handoff',owners,since:today,link:'https://example.org/receipt'}};
  assert.throws(()=>transition(state(signed),signed,'schedule',values),/优先级/);
});

test('优先级为长期的冻结项目保留原级别，不能混入长期跟踪栏或未定级',()=>{
  const ongoing=original('方向','长期');
  const frozen={...original('暂停课题','长期'),lifecycle:'frozen',frozenAt:today};
  const unset=original('立项','');
  const cards=[ongoing,frozen,unset].map(read);
  const before=structuredClone(frozen);
  const {counts}=boardRows(cards,scope);
  assert.deepEqual(counts,{all:3,active:1,long:1,frozen:1,ended:0});
  assert.deepEqual(cards.map(pipelinePriority),['长期','长期','']);
  assert.deepEqual(searchProjects(cards,{...scope,query:'未定级'}).map(row=>row.p.id),[unset.id]);
  assert.deepEqual(frozen,before);
});
