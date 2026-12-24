import {confirmationFields} from '../stage-board.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {stages,placeDraft} from '../schedule-stages.js';
import {cardFlow} from '../card-flow.js';
import {moveOnBoard} from '../board-move.js';
import {inspect,transition} from '../pipeline-model.js';
import {planIntent} from '../pipeline-editor.js';
import {quickTransfer} from '../pipeline-quick.js';

const config=[...stages,{id:'custom-base',phase:'research',name:'基模研发'}];
const date='2026-12-24',now=date+'T03:00:00Z';
const fresh=()=>({id:'one',name:'研究项目',priority:'P2',planNodes:[
  {id:'plan',title:'提交实验报告',owner:'甲',dateConfirmed:true,estimatedDate:'2026-12-31'}
]});
const board=p=>({projects:[p],scheduleStages:config,deliveryEvents:[]});
const read=p=>inspect(p,config,date);
const move=(p,to)=>moveOnBoard(cardFlow(p,config,date),to,'管理者',date);
const intent=p=>planIntent(read(p),config,{action:'plan'});
const save=(p,action,values)=>transition(board(p),p,action,values,'管理者',now).project;

test('暂存研发卡跨列后，开研沿用最新位置、原计划与负责人，拖动本身不启动研发',()=>{
  for(const [id,to,track] of [['research','base','foundation'],['custom-base','algo','algorithm']]){
    const p=fresh();
    placeDraft(p,{id,owners:[{name:'甲'}]},{date,config});
    move(p,to);
    move(p,'watch');
    assert.equal(read(p).confirmedTrack,'');
    assert.equal(p.researchCycle,undefined);
    assert.equal(p.scheduleDraft.id,id);
    const before=structuredClone(p);
    const q=quickTransfer(board(p),read(p),intent(p),{},date);
    assert.deepEqual(p,before);
    assert.equal(q.values.track,track);
    assert.deepEqual(q.fields.map(f=>f.key),[track==='foundation'?'start':'algorithmStart']);
    const values=quickTransfer(board(p),read(p),intent(p),{start:date,algorithmStart:date},date).values;
    const opened=save(p,'plan',values);
    assert.equal(read(opened).confirmedTrack,track);
    assert.equal(cardFlow(opened,config,date).node,to);
    assert.equal(opened.pipeline.planId,'plan');
    assert.equal(opened.planNodes[0].owner,'甲');
    assert.equal(opened.planNodes.length,1);
  }
});

test('直接立项并开研不代选路径，调整可覆盖建议，已定级后只开研',()=>{
  const p=fresh();
  assert.equal(intent(p).fromIntake,true);
  assert.ok(quickTransfer(board(p),read(p),intent(p),{},date).fields.some(f=>f.key==='track'));
  move(p,'base');
  assert.equal(intent(p).track,'foundation');
  const q=quickTransfer(board(p),read(p),intent(p),{track:'algorithm'},date);
  assert.equal(read(save(p,'plan',q.values)).confirmedTrack,'algorithm');
  const graded=save(p,'grade',q.values);
  assert.equal(intent(graded).fromIntake,false);
  assert.ok(!intent(graded).track);
});

test('正式算法研发卡拖到基模后补计划仍锁定算法，跨轨必须正式转交',()=>{
  const p=fresh();
  p.scheduleStage={id:'research',owners:[{name:'甲'}],since:date};
  move(p,'base');
  assert.equal(read(p).main,'plan');
  assert.equal(intent(p).track,'algorithm');
  assert.equal(intent(p).fromIntake,false);
  const q=quickTransfer(board(p),read(p),intent(p),{start:date},date);
  assert.equal(read(save(p,'plan',q.values)).confirmedTrack,'algorithm');
  assert.throws(()=>save(p,'plan',{...q.values,track:'foundation'}),/转交/);
});

test('一步立项可指定研究结项，也能在转交后找回原研发负责人',()=>{
  const p=fresh();
  const q=quickTransfer(board(p),read(p),intent(p),{track:'foundation',dest:'finish'},date);
  const start=save(p,'plan',q.values);
  assert.equal(start.pipeline.dest,'finish');
  assert.equal(start.scheduleHistory[0].pipelineAction,'立项并开研');
  const algo=save(start,'scene',{note:'验证场景',newOwner:'乙',ddl:'2026-12-31'});
  const back=quickTransfer(board(algo),read(algo),{action:'back'},{},date);
  assert.equal(back.fields.find(f=>f.key==='newOwner').picks[0][1],'上次基模 · 甲');
});

test('计划列表只提示正式开研编辑器需要填写的字段，已有日期和责任人不重复要求',()=>{
  const p=fresh();
  placeDraft(p,{id:'research',owners:[{name:'甲'}]},{date,config});
  const view=()=>confirmationFields(cardFlow(p,config,date),board(p),date);
  assert.deepEqual(view(),['算法开始日']);
  move(p,'base');
  assert.deepEqual(view(),['研发开始日']);
});
