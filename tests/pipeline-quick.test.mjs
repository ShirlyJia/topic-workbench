import test from 'node:test';
import assert from 'node:assert/strict';
import {stages,placeDraft} from '../schedule-stages.js';
import {inspect,transition} from '../pipeline-model.js';
import {quickTransfer} from '../pipeline-quick.js';

const date='2026-11-12',due='2026-11-24',now=date+'T06:00:00Z';
const plan={id:'one',title:'交付报告',dateConfirmed:true,estimatedDate:due,owner:'甲'};
const terms={reviewer:'乙',dest:'transfer',standard:'按目标验收',limit:1,stopRule:'到限冻结'};
const base=()=>({id:'item',name:'课题',tagIds:[],priority:'P0',planNodes:[{...plan}],pipeline:{...terms},closed:false});
const board=p=>({projects:[p],scheduleStages:stages,deliveryEvents:[]});
const get=p=>inspect(p,stages,date);
const foundation={action:'plan',track:'foundation'},algorithm={action:'plan',track:'algorithm'};
const submitDraft={...algorithm,then:'submit'};
function quick(p,intent,answers={}){
  const r=get(p);
  assert.ok([r.main,...r.more].includes(intent.action));
  const before=structuredClone(p);
  const preflight=quickTransfer(board(p),r,intent,answers,date);
  assert.deepEqual(p,before);
  return preflight;
}
const keys=q=>q.fields.map(f=>f.key);
const apply=(p,action,values)=>transition(board(p),p,action,values,'操作人',now).project;
test('开研不会自动添加补验限制，原有零次约定仍有效',()=>{
  for(const limit of [undefined,0]){
    const p=base();p.pipeline={reviewer:'乙',limit};
    const q=quick(p,foundation);
    assert.ok(q.direct);
    const w=apply(p,'plan',q.values);
    assert.equal(w.pipeline.limit,limit);
    assert.equal(w.pipeline.stopRule,undefined);
    const v=apply(w,'submit',{finding:'对照实验',evidence:'报告'});
    const r=get(v);
    const form=quickTransfer(board(v),r,{action:'verify'});
    assert.equal('retry' in form.fields.find(f=>f.key==='decision').options,limit==null);
  }
});
test('已确认的计划直接开研，沿用原计划与验收约定',()=>{
  for(const intent of [foundation,algorithm]){
    const p=base(),q=quick(p,intent);
    assert.equal(q.direct,true);assert.deepEqual(keys(q),[]);
    const next=apply(p,'plan',q.values);
    assert.equal(next.pipeline.planId,'one');
    assert.equal(next.pipeline.track,intent.track);
    assert.equal(next.planNodes.length,1);assert.equal(next.pipeline.reviewer,'乙');
    assert.equal(next.planNodes[0].owner,'甲');
  }
});
test('基模与算法可先开研，提交验收才补人选，不默认指定负责人',()=>{
  for(const intent of [foundation,algorithm]){
    const p=base();delete p.pipeline.reviewer;
    const q=quick(p,intent);
    assert.ok(q.direct);
    const w=apply(p,'plan',q.values);
    assert.ok(!w.pipeline.reviewer);
    assert.deepEqual(keys(quick(w,{action:'submit'})),['reviewer','finding','evidence']);
    const submit=quick(w,{action:'submit'},{reviewer:'丙',finding:'结论',evidence:'报告'});
    const v=apply(w,'submit',submit.values);
    assert.equal(get(v).lead,'丙');
  }
});
test('从暂存一步提交验收，仍需补齐验收人且只问一次',()=>{
  const p=base();delete p.pipeline.reviewer;
  p.researchCycle={startDate:date};
  placeDraft(p,{id:'research',owners:[{name:'甲'}]},{date,config:stages});
  const data={algorithmStart:date,finding:'结论',evidence:'报告'};
  const q=quick(p,submitDraft,data);
  assert.deepEqual(keys(q),['algorithmStart','reviewer','finding','evidence']);
  assert.throws(()=>apply(apply(p,'plan',q.values),'submit',q.values),/验收人/);
  const {values}=quick(p,submitDraft,{...data,reviewer:'丙'});
  const v=apply(apply(p,'plan',values),'submit',values);
  assert.equal(get(v).lead,'丙');
});
test('原有多人需点选负责人，不能静默代选',()=>{
  const p=base();delete p.pipeline.reviewer;
  p.planNodes[0].owner='甲、乙';
  p.planNodes[0].followUps=[{name:'甲'},{name:'乙'}];
  const q=quick(p,foundation);
  assert.deepEqual(keys(q),['owner']);
  assert.deepEqual(q.fields[0].picks,[['甲','甲'],['乙','乙']]);
});
test('各级快捷开研均可不填轮次，沿用明确轮次，不猜测多轮历史',()=>{
  for(const priority of ['P0','P1','P2']){
    const p={...base(),priority};
    assert.deepEqual(keys(quick(p,algorithm)),[]);
    p.planNodes[0].note='第十二轮';
    const q=quick(p,algorithm);assert.equal(q.values.round,'12');assert.equal(q.direct,true);
    assert.equal(apply(p,'plan',q.values).pipeline.round,'12');
    p.planNodes[0].note='第二轮复盘，第三轮计划';
    const unknown=quick(p,foundation);
    assert.deepEqual(keys(unknown),[]);assert.equal(unknown.values.round,'');
    assert.equal(quick(p,foundation,{round:'3'}).values.round,'3');
  }
});
test('有多个未指定重点的计划时先选计划，预计日只确认一次',()=>{
  const p=base();p.planNodes.push({...plan,id:'two',title:'新计划',dateConfirmed:false});
  const first=quick(p,foundation);assert.equal(first.direct,false);assert.deepEqual(keys(first),['planId']);
  const second=quick(p,foundation,{planId:'two'});
  assert.equal(second.values.expect,'新计划');assert.equal(second.values.ddl,due);
  assert.equal(second.confirmations.length,1);assert.equal(second.direct,false);
  assert.equal(p.planNodes[1].dateConfirmed,false);
  assert.equal(apply(p,'plan',second.values).pipeline.planId,'two');
});
test('暂存撤回直接记原始放置。提验不能根据总研发时间猜算法起点或冒认成果',()=>{
  const p=base();p.researchCycle={startDate:'2026-10-01'};
  placeDraft(p,{id:'research',owners:[{name:'甲'}]},{date,config:stages});
  const back=quick(p,{action:'withdraw'});assert.equal(back.direct,true);
  assert.deepEqual(apply(p,'withdraw',back.values).scheduleHistory.at(-1).initialDraft,p.scheduleDraft);
  const q=quick(p,submitDraft);assert.deepEqual(keys(q),['algorithmStart','finding','evidence']);
  const next=apply(p,'plan',{...q.values,algorithmStart:'2026-10-01'});
  assert.equal(get(next).forced,true);
  assert.throws(()=>apply(next,'submit',{finding:'结论',evidence:'报告'}),/转回基模/);
});
test('未确认角色或签收不能由原卡推断，资料链接仅供引用',()=>{
  let p=base();p.materials=[{url:'https://example.org/item',title:'资料'}];
  p=apply(p,'plan',quick(p,algorithm).values);
  assert.deepEqual(keys(quick(p,{action:'submit'})),['finding','evidence']);
  p=apply(p,'submit',{finding:'结论',evidence:'报告'});
  let q=quick(p,{action:'verify',decision:'pass'});assert.deepEqual(keys(q),['contact','verdict']);
  p=apply(p,'verify',{...q.values,verdict:'达标',contact:'丙'});
  q=quick(p,{action:'prepare'});assert.deepEqual(keys(q),['kit','replyBy','materials']);
  assert.throws(()=>apply(p,'prepare',q.values),/齐备/);
  const kit=quick(p,{action:'prepare'},{materials:true,replyBy:due,kit:'https://example.org/k'});
  p=apply(p,'prepare',kit.values);
  q=quick(p,{action:'receive'});
  assert.equal(q.direct,false);assert.equal(q.values.newOwner,'丙');
  assert.deepEqual(keys(q),['receipt','confirmed']);
  assert.throws(()=>apply(p,'receive',{...q.values,receipt:'https://example.org/r'}),/签收/);
  const receipt=quick(p,{action:'receive'},{receipt:'https://example.org/r',confirmed:true});
  p=apply(p,'receive',receipt.values);
  assert.equal(p.pipeline.receiver,'丙');
});
