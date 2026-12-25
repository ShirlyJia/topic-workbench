import test from 'node:test';
import assert from 'node:assert/strict';
import {cardFlow} from '../card-flow.js';
import {moveOnBoard} from '../board-move.js';
import {stages} from '../schedule-stages.js';
import {scheduleCardContent} from '../schedule-card-content.js';
import {scheduleFields} from '../schedule-fields.js';
import {searchProjects} from '../schedule-scope.js';

const today='2026-12-25';
const row=p=>cardFlow(p,stages,today);
const card=p=>scheduleCardContent(row(p),today);
const project=extra=>({id:'p',name:'推理加速',description:'需求背景：减少首屏等待',planNodes:[],...extra});
const flow=title=>({currentId:'a',nodes:[{id:'a',title,assignees:[{name:'甲'}]}]});
const stage=(id,extra)=>({id,owners:[{name:'甲'}],since:'2026-12-18',...extra});

test('立项取用户问题，研发随原卡节点和本轮计划变化，编辑仍指向原记录',()=>{
  const p=project({flow:flow('评估延迟'),createdAt:'2024-03-01'});
  assert.equal(card(p).summary,'减少首屏等待');
  moveOnBoard(row(p),'base','甲',today);
  assert.equal(card(p).summary,'评估延迟');
  assert.equal(card(p).duration,'');
  p.researchCycle={startDate:'2026-12-10'};
  p.flow.nodes[0].title='双版本验证';
  p.flow.nodes[0].estimatedDate='2026-12-27';
  const before=structuredClone(p);
  assert.equal(card(p).summary,'双版本验证');
  assert.equal(card(p).duration,'研发 15 天');
  assert.equal(card(p).when,'节点');
  assert.equal(card(p).owner,'甲');
  assert.equal(scheduleFields(row(p)).date.id,'a');
  assert.deepEqual(p,before);

  p.flow.nodes[0].title='进行中';
  p.planNodes=[{id:'b',title:'压测',estimatedDate:'2027-01-15',focus:true},{id:'c',title:'另一个计划'}];
  assert.equal(card(p).summary,'压测');
  assert.equal(card(p).when,'预计');
  assert.equal(scheduleFields(row(p)).date.id,'b');
  p.planNodes[0].focus=false;
  assert.doesNotMatch(card(p).summary,/压测|另一个计划/);
  assert.equal(card(p).date,'2026-12-27');
  p.researchCycle.startDate='2027-01-10';
  assert.equal(card(p).duration,'');
});

test('验收看证据，交付显示双方和缺件，正式提交才开始计等待天数',()=>{
  const p=project({scheduleStage:stage('research'),flow:flow('旧节点'),pipeline:{
    step:'verify',reviewer:'乙',submitted:'2026-12-24',finding:'延迟降至 50ms'
  }});
  assert.equal(card(p).summary,'延迟降至 50ms');
  assert.equal(card(p).owner,'乙');
  assert.equal(card(p).when,'提交');
  p.scheduleStage=stage('delivery');
  Object.assign(p.pipeline,{step:'delivery',algorithmOwner:'甲',contact:'丙',feedback:'缺测试集'});
  assert.equal(card(p).owner,'甲 → 丙');
  assert.equal(card(p).summary,'待补件 · 缺测试集');
  p.pipeline.feedback='';
  moveOnBoard(row(p),'accept','甲',today);
  assert.equal(card(p).duration,'');
  p.scheduleStage=stage('ready');
  p.pipeline.replyBy='2026-12-27';
  assert.equal(card(p).duration,'已等 7 天');
  assert.equal(card(p).owner,'丙');
  assert.equal(card(p).when,'答复');
  assert.equal(card(p).date,'2026-12-27');
});

test('工程签收只进入排期队列，改期、复验和结束取各自的最新记录',()=>{
  const p=project({lifecycle:'completed',scheduleOutcome:'handedOff',result:'算法可用',
    scheduleStage:stage('handoff'),pipeline:{received:'2026-12-01',receiver:'甲',finding:'算法可用'}});
  assert.equal(card(p).duration,'已等 7 天');
  assert.equal(card(p).when,'入队');
  p.scheduleStage=stage('scheduled',{startDate:'2026-12-31',owners:[{name:'工程乙'}],note:'确认工程排期'});
  assert.equal(card(p).date,'2026-12-31');
  assert.equal(card(p).owner,'工程乙');
  assert.equal(card(p).duration,'');
  assert.equal(card(p).summary,'算法可用');
  p.pipeline.test='复验通过';
  assert.equal(card(p).summary,'复验通过');
  p.scheduleStage=stage('ended',{outcome:'notPlanned',note:'窗口已过，取消开发'});
  assert.equal(card(p).summary,'窗口已过，取消开发');
  assert.equal(p.result,'算法可用');
});

test('长期跟进看最新进展；清空记录后回到当前方向，不猜测评论的含义',()=>{
  const p=project({priority:'长期',comments:[{body:'尚未确认'}],pipeline:{trackOwner:'乙',progress:'跟进大批量延迟'}});
  assert.equal(card(p).summary,'跟进大批量延迟');
  assert.equal(card(p).owner,'乙');
  assert.equal(card(p).date,'');
  p.pipeline.progress='';
  assert.equal(card(p).summary,'减少首屏等待');
  assert.equal(searchProjects([row(p)],{query:'跟进大批量',owner:''},[],today).length,0);
});

test('冻结说明兼容旧记录，清空后不会复现历史字段，终止与完成分别取原结论',()=>{
  const p=project({lifecycle:'frozen',freezeReason:'测试资源不足',resumeCondition:'机器就绪',frozenAt:'2026-12-10'});
  assert.match([card(p).summary,card(p).supplement].join(' '),/机器就绪/);
  Object.assign(p,{freezeReason:'',frozenNoteVersion:1,stageRestart:'拿到新数据'});
  assert.equal(card(p).summary,'');
  assert.match(card(p).supplement,/拿到新数据/);
  assert.equal(searchProjects([row(p)],{query:'机器就绪',owner:''},[],today).length,0);
  Object.assign(p,{lifecycle:'terminated',terminationReason:'方向调整',result:'旧结论'});
  assert.equal(card(p).summary,'方向调整');
  p.terminationReason='';
  assert.equal(card(p).summary,'');
  p.lifecycle='completed';
  p.result='已发布新版本';
  assert.equal(card(p).summary,'已发布新版本');
});

test('仅改变展示列不伪造工程接手、冻结原因或结项日期',()=>{
  const p=project({result:'历史成果',freezeReason:'旧原因',flow:flow('评测')});
  moveOnBoard(row(p),'engineering','甲',today);
  assert.equal(card(p).duration,'待签收');
  assert.equal(card(p).date,'');
  for(const node of ['pause','done']){
    moveOnBoard(row(p),node,'甲',today);
    assert.equal(card(p).when,'移入');
    assert.equal(card(p).summary,'评测');
    assert.equal(p.lifecycle,undefined);
  }
});
