import test from 'node:test';
import assert from 'node:assert/strict';
import {stages,placeDraft} from '../schedule-stages.js';
import {inspect,transition} from '../pipeline-model.js';
import {cardFlow} from '../card-flow.js';
import {confirmationFields} from '../stage-board.js';
import {quickTransfer} from '../pipeline-quick.js';

const date='2026-12-25',start='2026-12-04';
const board=p=>({projects:[p],scheduleStages:stages,deliveryEvents:[]});
const base=()=>({id:'test',name:'评测',priority:'P0',planNodes:[
  {id:'one',title:'对照实验',owner:'甲',dateConfirmed:true,estimatedDate:'2027-01-05'}
]});
function draft(){
  const p={...base(),researchCycle:{startDate:start}};
  placeDraft(p,{id:'research',owners:[{name:'甲'}]},{date,config:stages});
  return p;
}
const quick=(p,answers={},action='plan')=>quickTransfer(board(p),inspect(p,stages,date),
  {action,track:'algorithm'},answers,date);
const launch=(p,answers)=>transition(board(p),p,'plan',quick(p,answers).values,'编辑',date+'T06:00:00Z').project;

test('已填研发日期只显示一个预填日期，仍需确认，不再报缺项',()=>{
  const p=draft(),before=structuredClone(p);
  const q=quick(p);
  assert.deepEqual(q.fields,[{key:'algorithmStart',label:'开始日期',type:'date',min:start,max:date}]);
  assert.equal(q.values.algorithmStart,start);
  assert.equal(q.direct,false);
  assert.deepEqual(confirmationFields(cardFlow(p,stages,date),board(p),date),[]);
  assert.deepEqual(p,before);
  const saved=launch(p);
  assert.equal(saved.pipeline.algorithmStart,start);
  assert.equal(saved.pipeline.standard,'对照实验');
  assert.equal(saved.planNodes.length,1);
  assert.equal(saved.pipeline.planId,'one');
});

test('算法晚启动不改总周期，复审与算法超月提醒独立计算',()=>{
  const p=draft(),saved=launch(p,{algorithmStart:'2026-12-22'});
  assert.equal(saved.researchCycle.startDate,start);
  assert.equal(saved.pipeline.algorithmStart,'2026-12-22');
  const r=inspect(saved,stages,'2027-01-05');
  assert.equal(r.review,true);
  assert.equal(r.forced,false);
  assert.equal(inspect(saved,stages,'2027-01-23').forced,true);
  for(const algorithmStart of ['2026-12-03','2026-12-26'])
    assert.throws(()=>launch(p,{algorithmStart}),/算法开始日/);
});

test('暂存项目没有起始日时只填一次，默认两个周期同日起算',()=>{
  const p=draft();delete p.researchCycle;
  const q=quick(p);
  assert.deepEqual(q.fields.map(f=>f.key),['algorithmStart']);
  assert.equal(q.values.algorithmStart,'');
  const saved=launch(p,{algorithmStart:start});
  assert.equal(saved.researchCycle.startDate,start);
  assert.equal(saved.pipeline.algorithmStart,start);
});

test('新项目不预设轮次，旧计划和暂存无轮次也能开研',()=>{
  for(const priority of ['P0','P1','P2']){
    const p={...base(),planNodes:[],priority,flow:{currentId:'a',nodes:[{id:'a',title:'开始'}]}};
    assert.equal(quick(p).values.round,'');
    for(const old of [base(),draft()]){
      old.priority=priority;
      assert.ok(!quick(old).fields.some(f=>f.key==='round'));
      assert.equal(launch(old).pipeline.round,'');
      old.planNodes[0].title='第 3 轮对照实验';
      assert.equal(quick(old).values.round,'3');
    }
  }
});

test('多条计划和已移除的计划都需要主动选择，不能自动新建',()=>{
  const p=base();p.planNodes.push({...p.planNodes[0],id:'two'});
  assert.equal(quick(p).choosing,true);
  assert.equal(quick(p,{planId:'two'}).values.planId,'two');
  p.pipeline={planId:'missing'};p.planNodes=[];
  assert.equal(quick(p).choosing,true);
  assert.ok(!quick(p,{planId:'@new'}).choosing);
});

test('验收标准默认跟随下一轮目标，单独约定和补验仍沿用原标准',()=>{
  const p={...base(),pipeline:{step:'next',planId:'one',standard:'上轮目标',expect:'上轮目标'}};
  assert.equal(quick(p,{expect:'本轮交付'},'next').values.standard,'本轮交付');
  p.pipeline.standard='准确率 95%';
  for(const action of ['retry','next'])assert.equal(quick(p,{expect:'本轮交付'},action).values.standard,'准确率 95%');
});
