import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect,transition} from '../pipeline-model.js';
import {planDefaults,references,syncCardLead} from '../pipeline-reuse.js';
import {assignPlanPeople,planPeople,validatePlanPeople} from '../plan-follow-up.js';
import {projectSchedule} from '../schedule-model.js';
import {stages,placeDraft,validateStage} from '../schedule-stages.js';
import {updateDelivery,validateDelivery} from '../delivery-model.js';

const today='2026-12-23',tomorrow='2026-12-24',due='2026-12-30';
const basic={priority:'P0',owner:'甲',ddl:due,expect:'输出固定评测集的指标对比'};
const terms={...basic,track:'algorithm',start:today,algorithmStart:today,reviewer:'乙',standard:'验证集误差降低',dest:'transfer',limit:'1',stopRule:'补验后不达标则终止'};
const result={finding:'已完成对照',evidence:'https://example.org/report'};
const base=()=>({id:'a',name:'跨域验证',createdAt:'2026-10-10',priority:'P0',assignees:[{name:'甲'}],planNodes:[],materials:[],closed:false});
const item=(id,extra={})=>({id,owner:'甲',title:basic.expect,estimatedDate:due,dateConfirmed:true,...extra});
const info=p=>inspect(p,stages,today);
function go(p,action,values,date=today){
  const before=structuredClone(p);
  const r=transition({projects:[p],scheduleStages:stages},p,action,values,'维护人',date+'T02:00:00Z');
  assert.deepEqual(p,before);
  validateStage(r.project,stages);
  validateDelivery({projects:[r.project],deliveryEvents:r.deliveryEvents});
  return r.project;
}
const start=p=>go(go(p,'grade',basic),'plan',terms);
test('优先复用已关联或唯一关注的计划，不因其他计划改期或被关注而串卡',()=>{
  const p=base();p.planNodes=[item('early',{estimatedDate:tomorrow}),item('focus',{focus:true})];
  assert.equal(info(p).plan.id,'focus');
  const a=start(p);
  assert.equal(a.planNodes.length,2);
  assert.equal(a.pipeline.planId,'focus');
  assert.equal(a.pipeline.ddl,undefined);
  assert.equal(a.pipeline.expect,undefined);
  a.planNodes[0].focus=true;a.planNodes[1].focus=false;a.planNodes[1].title='原卡已调整的目标';
  assignPlanPeople(a.planNodes[1],[{name:'新跟进人'}]);
  updateDelivery({projects:[a],deliveryEvents:[]},'a','focus',{estimatedDate:tomorrow},{reason:'提前',now:today+'T01:00:00Z'});
  assert.equal(info(a).lead,'新跟进人');assert.equal(info(a).description,'原卡已调整的目标');
  assert.equal(info(a).date,tomorrow);assert.equal(info(a).plan.id,'focus');
  const submit=go(a,'submit',result);assert.equal(submit.pipeline.owner,'新跟进人');
  assert.equal(submit.pipeline.expect,'原卡已调整的目标');
  assert.equal(submit.planNodes[0].delivery,undefined);
});
test('多条待办无明确重点时需选一次，次轮可用原卡已建的下一条',()=>{
  const p=base();p.planNodes=[item('a1'),item('a2',{dateConfirmed:false})];
  assert.ok(info(p).info.plans.choose);assert.equal(info(p).plan,null);
  assert.throws(()=>go(p,'grade',basic),/请选择本轮/);
  const a=go(p,'grade',{...basic,planId:'a1'});
  const b=go(a,'plan',{...terms,dest:'next'});
  const c=go(go(b,'submit',result),'verify',{decision:'pass',verdict:'进入下一轮'});
  assert.equal(info(c).plan.id,'a2');
  const d=go(c,'next',terms);
  assert.equal(d.pipeline.planId,'a2');assert.equal(d.planNodes.length,2);
});
test('预计日、期望日不等于承诺。原计划草稿只在确认时更新',()=>{
  const p=base();p.planNodes=[item('draft',{estimatedDate:'',targetDate:tomorrow,dateConfirmed:false})];
  assert.equal(planDefaults(info(p),'grade').ddl,'');assert.equal(info(p).date,'');
  p.planNodes[0].estimatedDate='2026-12-16';
  assert.equal(info(p).late,false);assert.equal(info(p).when,'预计');
  const q=go(p,'grade',basic);assert.equal(q.planNodes.length,1);
  assert.equal(q.planNodes[0].dateConfirmed,true);
  assert.equal(q.planNodes[0].targetDate,tomorrow);
  assert.equal(p.planNodes[0].dateConfirmed,false);
});
test('流程节点日期和第几轮可建议，泛化占位词不可作目标，交期同名同日只列一次',()=>{
  const p=base();p.priority='P1';p.flow={currentId:'n1',nodes:[{id:'n1',title:'开始',estimatedDate:due,closesProject:false},{id:'later',title:'别的事项',estimatedDate:due,closesProject:false}]};
  assert.equal(info(p).when,'节点');assert.equal(planDefaults(info(p),'grade').expect,'');
  p.flow.nodes[0].title='第 3 轮验证';
  const v=planDefaults(info(p),'grade');assert.equal(v.round,'3');assert.equal(v.ddl,due);
  const a=go(p,'grade',{...v,priority:'P1'});const rows=projectSchedule([a],today,stages);
  assert.deepEqual(rows[0].events.map(e=>e.title).sort(),['第 3 轮验证','别的事项'].sort());
});
test('原卡多人跟进、成员标识、目录限制及提醒在开研和转基模后保持原样',()=>{
  const p=base(),n=item('a1');p.planNodes=[n];
  assignPlanPeople(n,[{name:'丙',ref:'x'.repeat(43)},{name:'丁',ref:'y'.repeat(43),directoryOnly:true}],true);
  const a=start(p),b=go(a,'back',{newOwner:'基模戊',ddl:due,note:'转交对照记录'});
  for(const x of [a,b]){
    const row=x.planNodes[0];validatePlanPeople(row);
    assert.deepEqual(planPeople(row),planPeople(n));assert.deepEqual(row.assignmentReminder,n.assignmentReminder);
    assert.deepEqual(row.directoryOnlyRefs,n.directoryOnlyRefs);assert.equal(row.owner,'丙、丁');
  }
  assert.equal(info(b).lead,'基模戊');
});
test('原卡已交付，隔日提验沿用实际交付日。保留原结论、富文本和交付记录',()=>{
  const p=go(go(base(),'grade',basic),'plan',{...terms,dest:'finish'});
  p.result='原始结论';p.richText={result:'<strong>原始结论</strong>'};
  updateDelivery({projects:[p],deliveryEvents:[]},'a',p.pipeline.planId,{completedAt:today},{now:today+'T06:00:00Z'});
  const a=go(p,'submit',result,tomorrow);
  assert.deepEqual(a.planNodes,p.planNodes);assert.equal(a.pipeline.submitted,tomorrow);
  const b=go(a,'verify',{decision:'pass',verdict:'已核验'},tomorrow);
  assert.equal(b.result,p.result);assert.deepEqual(b.richText,p.richText);assert.equal(b.pipeline.finding,result.finding);
});
test('已删关联计划不会悄悄换绑另一条或沿用旧日期',()=>{
  const p=start(base());p.planNodes=[item('other')];
  const r=info(p);assert.equal(r.date,'');assert.ok(r.info.plans.broken&&r.info.plans.choose);
  assert.throws(()=>go(p,'submit',result),/不能/);
  const b=go(p,'plan',{...terms,planId:'other'});assert.equal(b.pipeline.planId,'other');
});
test('工程草稿中的人员和工作项只归工程侧，原卡资料只能按需引用',()=>{
  const p=base();
  placeDraft(p,{id:'engineering',owners:[{name:'原工程'}],otherOwners:[{name:'原算法'}],link:'https://example.org/t',startDate:due},{date:today,config:stages});
  p.materials=[{title:'评测',url:'https://example.org/doc'},{title:'重复',url:'https://example.org/doc'},{title:'无效',url:'javascript:alert(1)'}];
  let r=info(p);assert.equal(r.info.contact,'原工程');assert.equal(r.info.algorithmOwner,'原算法');
  assert.equal(r.info.work,p.scheduleDraft.link);assert.equal(r.info.startDate,due);
  assert.deepEqual(references(p,'receipt'),[{title:'评测',url:'https://example.org/doc'}]);
  delete p.scheduleDraft.otherOwners;r=info(p);assert.equal(r.info.algorithmOwner,'');
  const a=go(p,'record',{...result,priority:'P0',algorithmOwner:'研发方',contact:'原工程',reviewer:'验收人'});
  assert.equal(info(a).info.contact,'原工程');assert.equal(info(a).main,'prepare');
  assert.equal(a.pipeline.receipt,undefined);
});
test('已验收结论可直接沿用，不得在备交付时换结论，撤排后复用原工作项',()=>{
  const a=go(go(start(base()),'submit',result),'verify',{decision:'pass',verdict:'同意',algorithmOwner:'甲',contact:'工程丙'});
  const kit={algorithmOwner:'甲',contact:'工程丙',kit:'https://example.org/kit',replyBy:due,code:true,metrics:true,repro:true};
  assert.throws(()=>go(a,'prepare',{...kit,finding:'另一结论'}),/退回验收/);
  const b=go(a,'prepare',kit);
  assert.equal(b.pipeline.finding,result.finding);
  const c=go(b,'receive',{newOwner:'工程丙',receipt:'https://example.org/sign',note:'工程已接手',confirmed:true});
  assert.equal(info(c).info.work,'');assert.equal(references(c,'work')[0].url,c.pipeline.receipt);
  const d=go(c,'schedule',{priority:'P0',newOwner:'工程丙',work:'https://example.org/task',startDate:due});
  const e=go(d,'cancel',{note:'开工日变更'});
  assert.equal(info(e).info.work,'https://example.org/task');
  assert.equal(info(e).info.startDate,'');
});
test('原卡变更单人负责人只联动由项目自动生成的计划，独立指定跟进人后不再跟随',()=>{
  const a=start(base());
  a.assignees=[{name:'新的负责人'}];syncCardLead(a,'project','甲');
  assert.equal(a.planNodes[0].owner,'新的负责人');
  assert.equal(info(a).lead,'新的负责人');
  assert.equal(a.scheduleStage.owners[0].name,'新的负责人');
  assignPlanPeople(a.planNodes[0],[{name:'独立跟进人',ref:'b'.repeat(43)}]);
  syncCardLead(a,a.pipeline.planId,'新的负责人');
  a.assignees=[{name:'三号负责人'}];syncCardLead(a,'project','新的负责人');
  assert.equal(info(a).lead,'独立跟进人');
  assert.equal(planPeople(a.planNodes[0])[0].ref,'b'.repeat(43));
  const p=base();p.planNodes=[item('old')];
  const original=start(p);original.assignees=[{name:'项目负责人'}];
  syncCardLead(original,'project','甲');assert.equal(original.planNodes[0].owner,'甲');
});
test('未确认的开始、进行中和多人姓名不当作个人和交付结论',()=>{
  const p=base();delete p.assignees;
  p.planNodes=[item('draft',{title:'进行中',owner:'赵甲、钱乙'})];
  assert.equal(info(p).lead,'');assert.equal(info(p).info.expect,'');
  assert.throws(()=>go(p,'grade',{...basic,expect:'开始'}),/目标/);
  assert.throws(()=>go(start(base()),'submit',{...result,finding:'待定'}),/结论/);
});

test('原卡提前记录交付后，补录开研条件与提验均不覆盖该次交付',()=>{
  const p=go(base(),'grade',basic);
  updateDelivery({projects:[p],deliveryEvents:[]},'a',p.pipeline.planId,{completedAt:today},{now:today+'T04:00:00Z'});
  const research=go(p,'plan',terms,tomorrow);
  const verify=go(research,'submit',result,tomorrow);
  assert.deepEqual(verify.planNodes,p.planNodes);assert.equal(verify.pipeline.submitted,tomorrow);
});
