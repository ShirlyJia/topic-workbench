import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect,transition} from '../pipeline-model.js';
import {quickTransfer} from '../pipeline-quick.js';
import {stages} from '../schedule-stages.js';

const today='2026-12-24',due='2026-12-29',now=today+'T02:00:00Z';
const board=p=>({projects:[p],scheduleStages:stages,deliveryEvents:[]});
const info=p=>inspect(p,stages,today);
const quick=(p,action,edits={})=>quickTransfer(board(p),info(p),{action},edits,today);
const apply=(p,action,values)=>transition(board(p),p,action,values,'维护人',now).project;
const go=(p,action,edits={})=>apply(p,action,quick(p,action,edits).values);
const finding={reviewer:'验收人',finding:'复现通过',evidence:'https://example.org/report'};
const pass={decision:'pass',contact:'工程',verdict:'通过复验'};
const kit={materials:true,kit:'https://example.org/kit1',replyBy:due};
const retry={decision:'retry',verdict:'需复核误差'};
const plan={id:'two',title:'第二轮对照',estimatedDate:due,dateConfirmed:true,owner:'二轮负责人',focus:true};
function work(track='algorithm',dest='transfer'){
  const p={id:'one',name:'验证对照',priority:'P1',tagIds:[],closed:false,planNodes:[]};
  return go(go(p,'grade',{owner:'甲',round:'1',expect:'完成验证',ddl:due}),'plan',{track,dest});
}
function retest(owner='甲',track='algorithm',sender='甲'){
  const v=go(work(track),'submit',finding);
  const ready=go(go(v,'verify',{...pass,algorithmOwner:sender}),'prepare',kit);
  return go(ready,'retest',{owner,note:'原版复现差异'});
}

test('退回指定的研发负责人接续补验，旧疑点留历史，不再占用当前补件栏',()=>{
  const a=retest('丁'),original=structuredClone(a.planNodes[0]);
  assert.equal(a.pipeline.question,'原版复现差异');
  const b=go(a,'verify',retry);
  assert.equal(info(b).lead,'丁');
  assert.equal(quick(b,'retry').values.owner,'丁');
  assert.deepEqual(quick(b,'retry').fields.map(f=>f.key),['ddl']);
  const c=go(b,'retry',{ddl:due});
  assert.equal(info(c).plan.owner,'丁');assert.deepEqual(c.planNodes[0],original);
  const v=go(c,'submit',finding);
  assert.equal(v.pipeline.reviewer,'验收人');
  v.pipeline.feedback='原版复现差异'; // A pre-fix card still carrying the old field.
  const d=go(v,'verify',pass);
  assert.equal(d.pipeline.algorithmOwner,'丁');
  assert.ok(!d.pipeline.feedback&&!d.pipeline.question);
  assert.ok(d.scheduleHistory.some(e=>e.note==='原版复现差异'));
  assert.ok(!quick(d,'prepare').context.some(x=>x.text==='原版复现差异'));
  const second={...kit,kit:'https://example.org/kit2'};
  const back=go(go(d,'prepare',second),'missing',{note:'缺少第二版说明'});
  const q=quick(back,'prepare');
  assert.equal(q.values.kit,'');
  assert.equal(q.fields.find(f=>f.key==='kit').picks[0][0],second.kit);
  assert.equal(back.pipeline.feedback,'缺少第二版说明');
  const ready=go(back,'prepare',second);
  assert.throws(()=>go(ready,'receive',{receipt:'https://example.org/receipt'}),/签收/);
  const signed=go(ready,'receive',{receipt:'https://example.org/receipt',confirmed:true});
  assert.ok(!signed.pipeline.feedback&&!signed.pipeline.question);
  assert.equal(signed.pipeline.kit,second.kit);
});

test('补验有其他计划时必须明确选择；新建补验不占用第二轮或改写已交记录',()=>{
  const p=go(retest('丁'),'verify',retry);
  const defaults=quick(p,'retry',{ddl:due}).values;
  p.planNodes.push({...plan});
  const old=structuredClone(p.planNodes);
  assert.equal(quick(p,'retry').choosing,true);assert.equal(info(p).plan,null);
  delete defaults.planId;
  assert.throws(()=>apply(p,'retry',defaults),/请选择本轮/);
  const separate=go(p,'retry',{planId:'@new',ddl:due});
  assert.equal(separate.pipeline.round,'1');
  assert.deepEqual(go(separate,'submit',finding).planNodes.slice(0,2),old);
  const selected=go(p,'retry',{planId:plan.id});
  assert.equal(info(selected).lead,'丁');assert.equal(info(selected).plan.owner,plan.owner);
  assert.deepEqual(p.planNodes,old);
});

test('新轮次只沿用匹配的轮次及新目标，不带入上一轮材料或答复日',()=>{
  const retrying=go(retest(),'verify',retry);
  const c=go(retrying,'retry',{ddl:due,dest:'next'});
  const next=go(go(c,'submit',finding),'verify',pass);
  next.planNodes.push({...plan});
  const q=quick(next,'next',{dest:'transfer'});
  assert.equal(q.values.round,'2');assert.equal(q.values.owner,plan.owner);
  assert.equal(q.values.standard,plan.title);assert.equal(q.values.dest,'transfer');
  const second=apply(next,'next',q.values);
  const approved=go(go(second,'submit',finding),'verify',pass);
  assert.equal(approved.pipeline.algorithmOwner,plan.owner);
  const prepare=quick(approved,'prepare');
  assert.equal(prepare.values.replyBy,'');
  assert.ok(!prepare.fields.find(f=>f.key==='kit').picks.some(([url])=>url===kit.kit));
  next.planNodes.at(-1).title='第三轮新任务';
  assert.equal(quick(next,'next').choosing,true);
  assert.equal(quick(next,'next',{planId:plan.id}).values.round,'3');
  next.planNodes.at(-1).title='第一轮旧任务';
  const conflict=quick(next,'next',{planId:plan.id,priority:'P2'});
  assert.equal(conflict.direct,false);
  assert.ok(conflict.fields.some(f=>f.key==='round'));
  assert.throws(()=>apply(next,'next',{...conflict.values,round:'1'}),/大于上一轮/);
  assert.equal(apply(next,'next',{...conflict.values,round:'2'}).pipeline.round,'2');
});

test('跨轨清理原算法负责人，基模不得自动充当算法交付；独立指定交付人继续有效',()=>{
  for(const sender of ['甲','独立交付人']){
    const r=go(go(retest('甲','algorithm',sender),'verify',retry),'retry',{ddl:due});
    const base=go(r,'back',{newOwner:'基模乙',note:'研究对照'});
    assert.equal(info(base).lead,'基模乙');assert.equal(info(base).plan.owner,'基模乙');
    const v=go(base,'submit',finding),q=quick(v,'verify',pass);
    assert.equal(q.values.algorithmOwner,sender==='甲'?'':sender);
    if(sender==='甲')assert.throws(()=>apply(v,'verify',q.values),/算法交付人/);
    assert.equal(quick(base,'scene').values.newOwner,'');
    const algo=go(base,'scene',{newOwner:'算法丙',note:'验证新方案'});
    assert.equal(info(algo).plan.owner,'算法丙');
    assert.equal(go(go(algo,'submit',finding),'verify',pass).pipeline.algorithmOwner,sender==='甲'?'算法丙':sender);
  }
});
