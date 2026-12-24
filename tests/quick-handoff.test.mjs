import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect,transition} from '../pipeline-model.js';
import {quickTransfer} from '../pipeline-quick.js';
import {quickEditor} from '../pipeline-quick-form.js';
import {stages} from '../schedule-stages.js';

const today='2026-12-24',due='2026-12-26',kit='https://example.org/kit?v=1&lang=zh',receipt='https://example.org/ticket';
const board=p=>({projects:[p],scheduleStages:stages,deliveryEvents:[]});
const info=p=>inspect(p,stages,today);
const form=(p,action,edits={},intent={})=>quickTransfer(board(p),info(p),{action,...intent},edits,today);
const picks=(q,key)=>q.fields.find(x=>x.key===key).picks;
function go(p,action,edits={}){
  const q=form(p,action,edits);
  return transition(board(p),p,action,q.values,'管理',today+'T06:00:00Z').project;
}
const project=()=>({id:'one',name:'课题',priority:'P1',closed:false,tagIds:[],planNodes:[]});
const start=(track='algorithm')=>go(go(project(),'grade',{owner:'甲',round:'1',ddl:due,expect:'指标达标'}),'plan',{track});
const verify=()=>go(start(),'submit',{reviewer:'乙',finding:'通过回放',evidence:'https://example.org/report'});
const pass={decision:'pass',verdict:'通过',contact:'丙'};
const ready=()=>go(go(verify(),'verify',pass),'prepare',{kit,materials:true,replyBy:due});

test('立项并开研明确选路径，后续节点日期只供选择，已有开始日仍可复用历史日期',()=>{
  const p=project();
  p.flow={currentId:'start',nodes:[
    {id:'before',title:'前序',estimatedDate:due},
    {id:'start',title:'开始'},
    {id:'other',title:'过期',estimatedDate:'2026-12-05'},
    {id:'next',title:'验收节点',estimatedDate:due},
    {id:'end',title:'结束',closesProject:true,estimatedDate:'2026-12-30'}
  ]};
  const original=structuredClone(p),intent={fromIntake:true};
  const q=form(p,'plan',{},intent);
  assert.equal(q.values.ddl,'');assert.equal(q.values.track,'');
  assert.deepEqual(Object.keys(q.fields.find(x=>x.key==='track').options),['foundation','algorithm']);
  assert.deepEqual(picks(q,'ddl'),[[due,due+' · 节点 验收节点']]);
  const chosen=form(p,'plan',{owner:'负责人',ddl:due,track:'algorithm',round:'3'},intent);
  assert.equal(chosen.values.owner,'负责人');assert.equal(chosen.values.round,'3');
  assert.equal(chosen.values.ddl,due);assert.equal(chosen.values.track,'algorithm');
  assert.deepEqual(p,original);
  p.researchCycle={startDate:'2026-11-01'};
  p.flow.nodes[1].estimatedDate='2026-12-01';
  assert.equal(form(p,'plan').values.ddl,'2026-12-01');
});
test('跨轨仅推荐最近一次正式单人负责人，手动拖动与多人不代选',()=>{
  const algo=go(start('foundation'),'scene',{newOwner:'丁',note:'请验证'});
  const back=form(algo,'back');
  assert.equal(back.values.newOwner,'');
  assert.deepEqual(picks(back,'newOwner')[0],['甲','上次基模 · 甲']);
  const base=go(algo,'back',{newOwner:'戊',note:'复核'});
  base.scheduleHistory.push({toNode:'algo',owners:'己',note:'手动移动'});
  assert.deepEqual(picks(form(base,'scene'),'newOwner')[0],['丁','上次算法 · 丁']);
  base.scheduleHistory.findLast(e=>e.toNode==='algo'&&e.pipelineAction).owners='丁、乙';
  assert.ok(!picks(form(base,'scene'),'newOwner').some(([,label])=>label.includes('上次算法')));
});
test('退回补件可核对反馈及上次材料，仍须明确选择链接、确认齐备和签收',()=>{
  const a=ready(),note='缺少复现说明';
  const b=go(a,'missing',{note}),q=form(b,'prepare');
  assert.ok(q.context.some(x=>x.text===note));assert.ok(q.context.some(x=>x.text===kit));
  assert.equal(q.values.kit,'');assert.deepEqual(picks(q,'kit')[0],[kit,'沿用上次交接材料']);
  assert.throws(()=>go(b,'prepare',{kit}),/齐备/);
  const c=go(b,'prepare',{kit,materials:true});
  const receive=form(c,'receive');
  assert.ok(receive.context.some(x=>x.text===kit));assert.ok(!receive.context.some(x=>x.text===note));
  assert.throws(()=>go(c,'receive',{receipt}),/签收/);
  const d=go(c,'receive',{receipt,confirmed:true});
  const schedule=form(d,'schedule');
  assert.equal(schedule.values.work,'');assert.deepEqual(picks(schedule,'work')[0],[receipt,'用签收链接作工作项']);
  assert.equal(go(d,'schedule',{work:receipt,startDate:due}).scheduleStage.link,receipt);
});
test('复验显示标准、疑点和证据，明确退回才可采用工程意见',()=>{
  const note='复现不一致',p=go(ready(),'retest',{note});
  const q=form(p,'verify');
  assert.deepEqual(q.context.map(x=>x.text),[note,'指标达标','通过回放',kit,'https://example.org/report']);
  assert.deepEqual(picks(q,'verdict'),[]);
  const retry=form(p,'verify',{decision:'retry'});
  assert.equal(retry.values.verdict,'');assert.equal(picks(retry,'verdict')[0][0],note);
  const again=go(p,'verify',pass);
  assert.equal(picks(form(again,'prepare'),'kit')[0][0],kit);
});
test('不从任意记录补全材料，危险链接与混合文本均不能作为交接候选',()=>{
  const p=go(ready(),'missing',{note:'见 https://example.org/other'});
  const e=p.scheduleHistory.at(-2),prefix='甲 交付给 丙 · 结论 · ';
  for(const url of ['javascript:alert(1)','https://name:pass@example.org/','https://example.org/ 说明']){
    e.note=prefix+url;
    assert.ok(!picks(form(p,'prepare'),'kit').some(([,s])=>s.includes('上次')));
  }
  e.note=prefix+kit;e.pipelineAction='提交验收';
  assert.ok(!picks(form(p,'prepare'),'kit').some(([url])=>url===kit));
});
test('快捷表单原位展示安全链接，转义自由文本，立项入口使用统一标题',()=>{
  const show=(p,intent)=>{
    let shown;
    const halt=new Error('capture');
    const api={editor(title,html){shown={title,html};throw halt}};
    assert.throws(()=>quickEditor({api,state:board(p),r:info(p),intent}),e=>e===halt);
    return shown;
  };
  assert.equal(show(project(),{action:'plan',fromIntake:true}).title,'立项并开研');
  const p=ready();p.pipeline.evidence='javascript:alert(1)';p.pipeline.finding='<img src=x onerror=alert(1)>';
  const {html}=show(p,{action:'receive'});
  assert.match(html,/href="https:\/\/example.org\/kit\?v=1&amp;lang=zh" target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(html,/href="javascript:|<img src=x/);
});
