import test from 'node:test';
import assert from 'node:assert/strict';
import {stages,placeDraft} from '../schedule-stages.js';
import {inspect,transition} from '../pipeline-model.js';
import {dropOptions} from '../pipeline-drag.js';
import {quickTransfer} from '../pipeline-quick.js';

const date='2026-11-12',due='2026-11-24',now=date+'T06:00:00Z';
const plan={id:'one',title:'交付报告',dateConfirmed:true,estimatedDate:due,owner:'甲'};
const terms={reviewer:'乙',dest:'transfer',standard:'按目标验收',limit:1,stopRule:'到限冻结'};
const base=()=>({id:'item',name:'课题',tagIds:[],priority:'P0',planNodes:[{...plan}],pipeline:{...terms},closed:false});
const board=p=>({projects:[p],scheduleStages:stages,deliveryEvents:[]});
const get=p=>inspect(p,stages,date);
function quick(p,zone,answers={},action){
  const r=get(p);
  const intent=dropOptions(r).find(x=>x.zone===zone&&(!action||x.action===action));
  assert.ok(intent,zone);
  const before=structuredClone(p);
  const preflight=quickTransfer(board(p),r,intent,answers,date);
  assert.deepEqual(p,before);
  return preflight;
}
const keys=q=>q.fields.map(f=>f.key);
const apply=(p,action,values)=>transition(board(p),p,action,values,'操作人',now).project;
test('已确认的计划直接开研，沿用原计划与验收约定',()=>{
  for(const zone of ['base','algo']){
    const p=base(),q=quick(p,zone);
    assert.equal(q.direct,true);assert.deepEqual(keys(q),[]);
    const next=apply(p,'plan',q.values);
    assert.equal(next.pipeline.planId,'one');
    assert.equal(next.pipeline.track,zone==='base'?'foundation':'algorithm');
    assert.equal(next.planNodes.length,1);assert.equal(next.pipeline.reviewer,'乙');
    assert.equal(next.planNodes[0].owner,'甲');
  }
});
test('只缺验收人时只问验收人。原有多人需点选，不能静默代选',()=>{
  const p=base();delete p.pipeline.reviewer;
  assert.deepEqual(keys(quick(p,'base')),['reviewer']);
  p.planNodes[0].owner='甲、乙';
  p.planNodes[0].followUps=[{name:'甲'},{name:'乙'}];
  const q=quick(p,'base');
  assert.deepEqual(keys(q),['owner','reviewer']);
  assert.deepEqual(q.fields[0].picks,[['甲','甲'],['乙','乙']]);
});
test('优先级与轮次跟随原计划，有歧义或缺失才询问',()=>{
  const p=base();p.priority='P1';
  assert.deepEqual(keys(quick(p,'algo')),['round']);
  p.planNodes[0].note='第十二轮';
  const q=quick(p,'algo');assert.equal(q.values.round,'12');assert.equal(q.direct,true);
  p.planNodes[0].note='第二轮复盘，第三轮计划';
  assert.deepEqual(keys(quick(p,'algo')),['round']);
  p.priority='P2';assert.deepEqual(keys(quick(p,'base')),[]);
});
test('有多个未指定重点的计划时先选计划，预计日只确认一次',()=>{
  const p=base();p.planNodes.push({...plan,id:'two',title:'新计划',dateConfirmed:false});
  const first=quick(p,'base');assert.equal(first.direct,false);assert.deepEqual(keys(first),['planId']);
  const second=quick(p,'base',{planId:'two'});
  assert.equal(second.values.expect,'新计划');assert.equal(second.values.ddl,due);
  assert.equal(second.confirmations.length,1);assert.equal(second.direct,false);
  assert.equal(p.planNodes[1].dateConfirmed,false);
  assert.equal(apply(p,'plan',second.values).pipeline.planId,'two');
});
test('暂存撤回直接记原始放置。提验不能根据总研发时间猜算法起点或冒认成果',()=>{
  const p=base();p.researchCycle={startDate:'2026-10-01'};
  placeDraft(p,{id:'research',owners:[{name:'甲'}]},{date,config:stages});
  const back=quick(p,'inbox');assert.equal(back.direct,true);
  assert.deepEqual(apply(p,'withdraw',back.values).scheduleHistory.at(-1).initialDraft,p.scheduleDraft);
  const q=quick(p,'verify');assert.deepEqual(keys(q),['algorithmStart','finding','evidence']);
  const next=apply(p,'plan',{...q.values,algorithmStart:'2026-10-01'});
  assert.equal(get(next).forced,true);
  assert.throws(()=>apply(next,'submit',{finding:'结论',evidence:'报告'}),/转回基模/);
});
test('未确认角色或签收不能由拖拽推断，资料链接仅供引用',()=>{
  let p=base();p.materials=[{url:'https://example.org/item',title:'资料'}];
  p=apply(p,'plan',quick(p,'algo').values);
  assert.deepEqual(keys(quick(p,'verify')),['finding','evidence']);
  p=apply(p,'submit',{finding:'结论',evidence:'报告'});
  let q=quick(p,'package');assert.deepEqual(keys(q),['contact','verdict']);
  p=apply(p,'verify',{...q.values,verdict:'达标',contact:'丙'});
  q=quick(p,'accept');assert.deepEqual(keys(q),['kit','replyBy','materials']);
  assert.throws(()=>apply(p,'prepare',q.values),/齐备/);
  const kit=quick(p,'accept',{materials:true,replyBy:due,kit:'https://example.org/k'});
  p=apply(p,'prepare',kit.values);
  q=quick(p,'engineering');
  assert.equal(q.direct,false);assert.equal(q.values.newOwner,'丙');
  assert.deepEqual(keys(q),['receipt','confirmed']);
  assert.throws(()=>apply(p,'receive',{...q.values,receipt:'https://example.org/r'}),/签收/);
  const receipt=quick(p,'engineering',{receipt:'https://example.org/r',confirmed:true});
  p=apply(p,'receive',receipt.values);
  assert.equal(p.pipeline.receiver,'丙');
});
