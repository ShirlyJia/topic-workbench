import test from 'node:test';
import assert from 'node:assert/strict';
import {cardFlow,watchReason} from '../card-flow.js';
import {moveOnBoard} from '../board-move.js';
import {transition} from '../pipeline-model.js';
import {stages} from '../schedule-stages.js';
import {inScope} from '../schedule-scope.js';

const config=[...stages,{id:'custom-b',name:'基模研发',phase:'research'},{id:'custom-x',name:'专题探索',phase:'research'}];
const today='2026-12-24',start='2026-11-22',due='2026-12-31';
const project=()=>({id:'one',name:'课题',priority:'P1',closed:false,planNodes:[]});
const row=(p,day=today)=>cardFlow(p,config,day);
const move=(p,id,date=today)=>moveOnBoard(row(p,date),id,'管理员',date);
const go=(p,key,data,date=today)=>transition({projects:[p],scheduleStages:config},p,key,data,'管理员',date+'T06:00:00Z').project;
const grade={owner:'甲',priority:'P1',round:'1',ddl:due,expect:'提交报告'};
const plan={...grade,track:'foundation',standard:'复核通过',dest:'transfer',start,algorithmStart:start};
const review={lead:'管理员',note:'补充依据',response:'pending',newOwner:'乙',when:due};
const research=(track='foundation')=>go(project(),'plan',{...plan,track},start);
const check=p=>inScope(row(p),'watch');

test('手动跟踪跨正式动作与原卡更新保留，取消一次有效，兼容旧取消事件',()=>{
  const a=project();move(a,'watch',start);
  const b=go(a,'grade',grade,start),c=go(b,'plan',{...plan,start:today},today);
  c.flow={currentId:'new',nodes:[{id:'new',title:'当前阶段'}]};
  const copy=structuredClone(c);
  assert.equal(watchReason(row(c)),'手动跟踪');
  assert.equal(move(c,'watch'),undefined);
  assert.deepEqual(c,copy);
  assert.equal(move(c,'unwatch'),'已取消跟踪');
  assert.equal(c.scheduleHistory.at(-1).placement.watch,false);
  assert.equal(check(c),false);
  delete c.scheduleHistory.at(-1).placement.watch;
  const d=go(c,'submit',{finding:'复核通过',evidence:'报告',reviewer:'验收人'});
  assert.equal(check(d),false);
  move(d,'watch');move(d,'package');move(d,'p2');
  assert.equal(row(d).watched,true);
  move(d,'unwatch');assert.equal(check(d),false);
});

test('算法超月看实际开研，拖到交付、基模或取消手动跟踪均不能移出正式待办',()=>{
  const p=research('algorithm');
  assert.equal(row(p,'2026-12-22').forced,false);
  assert.equal(row(p,'2026-12-23').forced,true);
  for(const target of ['package','base','watch','unwatch']){
    move(p,target);
    assert.ok(row(p).forced&&check(p));
    assert.match(watchReason(row(p)),/转回基模/);
    assert.equal(row(p).main,'back');
  }
  const back=go(p,'back',{newOwner:'基模乙',note:'复核实验',ddl:due});
  assert.equal(row(back).forced,false);
  assert.equal(watchReason(row(back)),'本周复审');
  const visual=project();move(visual,'algo',start);
  assert.equal(check(visual),false);assert.equal(visual.researchCycle,undefined);
});

test('复审未决显示负责人和日期；解决后本周移出，保留其他信号，下周重新纳入',()=>{
  const p=research(),q=go(p,'review',review);
  assert.match(watchReason(row(q)),/复审未决.*乙.*2026-12-31/);
  move(q,'watch');move(q,'package');
  assert.ok(row(q).review);
  const done=go(q,'review',{...review,response:'resolved'});
  assert.equal(watchReason(row(done)),'手动跟踪');
  move(done,'unwatch');
  assert.equal(check(done),false);
  assert.equal(watchReason(row(done,'2026-12-28')),'本周复审');
  const old={...project(),result:'既有结论',researchCycle:{startDate:start},
    scheduleStage:{id:'research',since:start,owners:[{name:'甲'}]}};
  assert.ok(check(old));
  const reviewed=go(old,'review',{...review,response:'resolved'});
  assert.equal(check(reviewed),false);
  assert.equal(row(reviewed).more.includes('review'),false);
});

test('按承诺日后的首个工作日跟进，使用实际延期计划并保持原重点，不覆盖其他信号',()=>{
  const p=project();
  const item=(id,date,title)=>({id,title,estimatedDate:date,dateConfirmed:true,owner:'甲'});
  p.planNodes=[{...item('focus',due,'当期计划'),focus:true},item('late','2026-12-18','旧版验收')];
  assert.equal(inScope(row(p,'2026-12-20'),'watch'),false);
  assert.equal(watchReason(row(p,'2026-12-21')),'逾期 2026-12-18 · 旧版验收');
  assert.equal(row(p).plan.id,'focus');assert.equal(row(p).date,due);
  p.planNodes.push(item('earlier','2026-12-15','第一项'));
  const before=structuredClone(p);
  assert.deepEqual(row(p).overduePlans.map(x=>x.id),['earlier','late']);
  assert.match(watchReason(row(p)),/第一项.*2 项/);assert.deepEqual(p,before);
  move(p,'watch');move(p,'unwatch');assert.ok(check(p));
  p.planNodes.at(-1).delivery={completed:true,completedAt:today};
  assert.match(watchReason(row(p)),/旧版验收/);
  p.planNodes[1].delivery={completed:true,completedAt:today};
  assert.equal(check(p),false);
});

test('确认研发计划包含未定方向、暂存跨列、待补计划、补验及下轮，不改变实际列归属',()=>{
  const match=p=>inScope(row(p),'plan-rd');
  const open=project();
  assert.equal(match(open),false);
  assert.equal(match(go(open,'grade',grade)),true);
  for(const node of ['base','algo']){
    const fresh=project();move(fresh,node);
    assert.equal(match(fresh),true);
    assert.ok(inScope(row(fresh),node));
    assert.equal(fresh.researchCycle,undefined);
  }
  const draft={...project(),scheduleDraft:{id:'custom-x',since:today}};
  assert.equal(match(draft),true);
  for(const [id,target] of [['research','base'],['custom-b','algo']]){
    const p={...project(),scheduleDraft:{id,since:today}};
    assert.equal(match(p),true);
    move(p,target);
    assert.equal(match(p),true);assert.ok(inScope(row(p),target));
    move(p,'package');assert.equal(match(p),false);
  }
  const native={...project(),scheduleStage:{id:'research',since:today,owners:[{name:'甲'}]}};
  assert.equal(row(native).main,'plan');assert.equal(match(native),true);
  const started=research();
  assert.equal(match(started),false);
  for(const step of ['next','retry']){
    const p=structuredClone(started);p.pipeline.step=step;
    assert.equal(match(p),true);
    move(p,'algo');
    assert.equal(match(p),true);assert.equal(inScope(row(p),'algo'),true);
  }
});

test('没有总开研日的原生研发阶段可按已确认的阶段起点复审，暂存日期不能启用复审',()=>{
  const p={...project(),result:'已复核',scheduleStage:{id:'research',column:'custom-b',since:start,owners:[{name:'研发甲'}]}};
  assert.ok(check(p)&&row(p).more.includes('review'));
  const closed=go(p,'review',{...review,response:'resolved'});
  assert.ok(!check(closed));
  assert.ok(!check({...project(),scheduleDraft:{id:'custom-b',since:start}}));
});

test('旧卡只有研发起点也可跟踪和解除本周复审，不推断算法起点',()=>{
  const p={...project(),researchCycle:{startDate:start}};
  assert.ok(row(p).review&&row(p).more.includes('review'));
  assert.ok(!row(p).forced&&check(p));
  assert.ok(!check(go(p,'review',{...review,response:'resolved'})));
  assert.ok(!check({...p,scheduleDraft:{id:'research',since:start}}));
  assert.ok(!check({...p,priority:'长期'}));
});
