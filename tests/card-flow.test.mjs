import test from 'node:test';
import assert from 'node:assert/strict';
import {cardFlow,onDiagram,checkNativeMove} from '../card-flow.js';
import {stageDetail} from '../stage-editor.js';
import {stages,moveStage,stagePhase,placeDraft} from '../schedule-stages.js';
import {groupOf} from '../pipeline-model.js';
const config=[...stages,{id:'custom-a',phase:'research',name:'基模实验'},{id:'custom-b',phase:'research',name:'专题探索'}];
const now='2026-12-23',one=[{name:'甲'}],two=[...one,{name:'乙'}];
const p0=()=>({id:crypto.randomUUID(),name:'新项目',priority:'P0',planNodes:[],assignees:one});
const map=p=>cardFlow(p,config,now);
const flow=(title,extra={})=>({currentId:'a',nodes:[{id:'a',title,...extra}]});
const plan=(id,extra={})=>({id,title:'用基准集验证效果',estimatedDate:'2026-12-30',dateConfirmed:true,...extra});
test('无原数据不虚构分路、交期、人员或结论，改名换 ID 后仍读同一规则',()=>{
 for(let i=0;i<90;i++){
  const p={id:crypto.randomUUID(),name:'算法交付'+i};
  assert.equal(map(p).node,'source');assert.equal(map(p).date,'');
  p.participatingTeams=['foundation'];assert.equal(map(p).node,'source');
  p.priority='长期';assert.equal(map(p).node,'long');
  p.priority='P2';assert.equal(map(p).node,'entry');
  p.flow=flow('基模研发');assert.equal(map(p).node,'base');
  p.flow=flow('待验收');assert.equal(map(p).node,'choose');
  p.flow=flow('工程确认接手');assert.ok(!onDiagram(map(p),'handoff'));
 }
});
test('已确定的关闭、冻结状态覆盖历史暂存，方向卡的明确暂存优先，未知阶段不强行归算法',()=>{
 const p={...p0(),kind:'direction',scheduleDraft:{id:'custom-a',since:'2025-01-01'}};
 const before=structuredClone(p);assert.equal(map(p).node,'base');assert.deepEqual(p,before);
 p.scheduleDraft.id='custom-b';assert.equal(map(p).lane,'research');assert.ok(!onDiagram(map(p),'algo'));
 p.scheduleDraft.id='custom-deleted';assert.equal(map(p).node,'pending');
 p.lifecycle='frozen';assert.equal(map(p).node,'pause');
 p.lifecycle='completed';assert.equal(map(p).node,'done');
});
test('同一原卡的多人和计划改动即时可见，节点日期、计划、后续日互不覆盖',()=>{
 const p={...p0(),flow:flow('验证',{assignees:two,estimatedDate:'2026-12-25'}),planNodes:[plan('p')]};
 const before=structuredClone(p);
 const r=map(p);assert.deepEqual(r.displayNames,['甲','乙']);assert.ok(!r.missing.includes('负责人'));
 assert.equal(r.when,'交付');assert.equal(r.date,'2026-12-30');assert.deepEqual(p,before);
 p.planNodes[0].dateConfirmed=false;assert.equal(map(p).when,'预计');
 p.planNodes=[];assert.equal(map(p).when,'节点');
 delete p.flow.nodes[0].estimatedDate;p.flow.nodes.push({id:'b',estimatedDate:'2027-01-30',assignees:[{name:'丙'}]});
 assert.equal(map(p).when,'后续');assert.ok(!map(p).people.includes('丙'));
});
test('多计划未选重点时不擅自选取，其他计划已逾期时仍提示',()=>{
 const p={...p0(),planNodes:[plan('late',{estimatedDate:'2026-12-14'}),plan('new')]};
 assert.equal(map(p).plan,null);assert.ok(map(p).late);
 p.planNodes[1].focus=true;const r=map(p);
 assert.equal(r.plan.id,'new');assert.equal(r.date,'2026-12-30');assert.ok(r.late);
});
test('暂存、总研发日和普通项目日期不能触发超月回流。确认阶段满一个月当天仍可研发',()=>{
 const p={...p0(),researchCycle:{startDate:'2026-10-01'},scheduleDraft:{id:'research',since:'2026-11-01'}};
 assert.ok(!map(p).algorithmCheck&&!map(p).forced);
 delete p.scheduleDraft;p.scheduleStage={id:'research',owners:one,since:'2026-11-23'};
 assert.ok(!map(p).algorithmCheck);p.scheduleStage.since='2026-11-22';
 assert.ok(map(p).algorithmCheck);assert.ok(onDiagram(map(p),'watch'));
 p.result='已得到负结果';assert.ok(!map(p).algorithmCheck);
 delete p.result;p.scheduleStage.column='custom-a';assert.ok(!map(p).algorithmCheck);
});
test('各级原卡只读明确轮次，版本号和多轮历史不构成轮次要求',()=>{
 for(const priority of ['P0','P1','P2']){
  const p={...p0(),priority,planNodes:[plan('one',{title:'优化 v2.0'})]};
  const check=()=>checkNativeMove(p,{id:'research',owners:one},'',config,now);
  check();assert.equal(map(p).round,'');assert.deepEqual(map(p).missing,[]);
  p.planNodes[0].note='第二轮验证';const before=structuredClone(p);
  check();assert.equal(map(p).round,'2');assert.deepEqual(p,before);
  p.planNodes[0].note='第一轮复盘，第二轮计划';
  assert.equal(map(p).round,'');
  p.planNodes[0].title='开始';check();assert.deepEqual(map(p).missing,[]);
  p.planNodes[0].dateConfirmed=false;
  if(priority==='P2')check();else assert.throws(check,/日期/);
 }
});
test('P2 可先沿用节点日期，缺日期仍需补齐',()=>{
 const p={...p0(),priority:'P2',flow:flow('验证',{estimatedDate:'2026-12-30'})};
 const check=()=>checkNativeMove(p,{id:'research',owners:one},'',config,now);
 check();assert.equal(map(p).when,'节点');
 delete p.flow.nodes[0].estimatedDate;
 assert.throws(check,/日期/);
});
test('工程草稿不等于签收；原卡流转只使用已有阶段人员与交接记录',()=>{
 const p={...p0(),planNodes:[plan('a')]};
 placeDraft(p,{id:'handoff'},{config,date:now});
 assert.equal(groupOf(map(p)),'engineering');assert.ok(!onDiagram(map(p),'handoff'));
 const check=(id,owners,note='')=>checkNativeMove(p,{id,owners,note},'',config,now);
 assert.throws(()=>check('delivery',one),/工程对接/);
 for(const id of ['delivery','ready','handoff']){
  const owners=id==='handoff'?one:two,note='验证报告与交接记录';
  check(id,owners,note);moveStage([p],p,{id,owners,link:'https://example.org/1',note},{date:now,config});
 }
 assert.ok(onDiagram(map(p),'handoff'));assert.equal(stagePhase(p),'handoff');
 assert.equal(p.pipeline,undefined);assert.equal(p.scheduleHistory.length,3);
});
test('原卡详情沿用既有记录，查看时不写原卡，不重复生成约定区',()=>{
 const p={...p0(),flow:flow('算法研发')};
 const original=structuredClone(p);const s=stageDetail(p,config,false);
 assert.match(s,/算法研发/);assert.doesNotMatch(s,/本卡约定|data-stage-edit|<input|核对/);assert.deepEqual(p,original);
});
