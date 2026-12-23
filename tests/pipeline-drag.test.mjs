import test from 'node:test';
import assert from 'node:assert/strict';
import {dropOptions,forZone} from '../pipeline-drag.js';
import {stages,placeDraft} from '../schedule-stages.js';
import {inspect,transition} from '../pipeline-model.js';

const config=[{id:'lab',phase:'research',name:'基模研发'},...stages];
const today='2026-09-30';
const card=()=>({id:'a',name:'项目',tagIds:[],planNodes:[],materials:[],createdAt:today,closed:false});
const plan={priority:'P0',track:'algorithm',owner:'甲',start:today,algorithmStart:today,ddl:'2026-10-12',expect:'目标',limit:'1',stopRule:'到限停止',dest:'transfer',reviewer:'乙',standard:'标准'};
const advance=(p,k,v)=>transition({projects:[p],scheduleStages:config,deliveryEvents:[]},p,k,v,'管理员',today+'T06:00:00Z').project;
const options=(p,day=today)=>dropOptions(inspect(p,config,day));
test('拖动选择路径但不改卡，未签收时不可跳入工程',()=>{
 const p=card(),before=structuredClone(p);
 const opts=options(p);
 assert.equal(forZone(opts,'base').track,'foundation');
 assert.equal(forZone(opts,'algo').track,'algorithm');
 assert.equal(forZone(opts,'engineering'),undefined);
 assert.equal(forZone(opts,'verify'),undefined);
 assert.deepEqual(p,before);
});
test('开研与提交须分别校验，验收补验限原分支',()=>{
 const p=card();placeDraft(p,{id:'research',owners:[{name:'甲'}]},{date:today,config});
 const path=forZone(options(p),'verify');
 assert.equal(path.action,'plan');assert.equal(path.then,'submit');
 const q=advance(p,path.action,plan);
 assert.throws(()=>advance(q,path.then,{}),/结论/);
 const review=advance(q,path.then,{finding:'阶段结果',evidence:'验证记录'});
 const opts=options(review);
 assert.equal(forZone(opts,'base'),undefined);
 assert.equal(forZone(opts,'algo').decision,'retry');
 assert.equal(forZone(opts,'package').decision,'pass');
 assert.equal(forZone(opts,'accept'),undefined);
 assert.equal(forZone(opts,'engineering'),undefined);
 assert.throws(()=>advance(review,'verify',{decision:'pass',verdict:'达标'}),/交付人/);
});
test('满一个自然月且无结果的次日只显示基模移交',()=>{
 const p=advance(card(),'plan',plan);
 assert.ok(forZone(options(p,'2026-10-30'),'verify'));
 assert.deepEqual(options(p,'2026-10-31').map(x=>x.action),['back']);
});
test('拖入工程必须签收，缺件回交付，有争议回验收',()=>{
 const p=advance(card(),'plan',plan);
 const q=advance(p,'submit',{finding:'结论',evidence:'复核记录'});
 const delivery=advance(q,'verify',{decision:'pass',verdict:'达标',algorithmOwner:'甲',contact:'丙'});
 assert.equal(forZone(options(delivery),'engineering'),undefined);
 const ready=advance(delivery,'prepare',{code:true,repro:true,metrics:true,kit:'https://example.org/k',replyBy:'2026-10-02'});
 const opts=options(ready);
 assert.equal(forZone(opts,'package').action,'missing');
 assert.equal(forZone(opts,'verify').action,'retest');
 assert.equal(forZone(opts,'engineering').action,'receive');
 assert.equal(forZone(opts,'handoff').action,'receive');
 assert.equal(forZone(opts,'ended'),undefined);
});
