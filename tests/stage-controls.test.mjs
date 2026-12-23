import test from 'node:test';
import assert from 'node:assert/strict';
import {arrangeCard,stageColumns,stageChoices,stagePhase,stageKey,stages,validateColumns,validateStage,
  moveStage,queueAhead,laneProjects,finishOptions,stageNames} from '../schedule-stages.js';
import {projectSchedule} from '../schedule-model.js';
import {stageDetail} from '../stage-editor.js';

const columns=[
  ...stages,
  {id:'custom-peer',name:'复核算法',phase:'research'},
  {id:'custom-test',name:'集成测试',phase:'engineering'},
  {id:'custom-hold',name:'暂缓排期',phase:'handoff'}
];
const owners=[{name:'测试成员'}],date='2026-12-23',link='https://example.org/work';
const add=(id,priority='P1')=>({id,name:id,priority});
function go(p,id,more={},projects=[p]){
  moveStage(projects,p,{id,owners,...more},{date,config:columns});
  validateStage(p,columns);
}

test('旧有名称冲突时保留既有命名并生成唯一交付列名，不自动写入配置',()=>{
  const legacy=stages.filter(s=>s.id!=='delivery').map(s=>s.id==='ready'?{...s,name:'算法交付'}:s);
  legacy.push({id:'scheduled',name:'待开工'});
  const prev=structuredClone(legacy);
  validateColumns(legacy);
  const display=stageColumns(legacy);
  validateColumns(display);
  assert.deepEqual(legacy,prev);
  assert.equal(display[1].name,'算法交付 2');
  assert.equal(stageNames(legacy).scheduled,'待开工');
});
test('自定义列要有稳定标识和有效规则，不能覆盖内置列或指向结束',()=>{
  validateColumns(columns);
  for(const c of [{id:'custom-peer',phase:'delivery'},{id:'inbox',phase:'research'},
      {id:'custom-more',phase:'ended'},{id:'custom-bad"',phase:'research'},{id:'custom-free'}])
    assert.throws(()=>validateColumns([...columns,{...c,name:'补充'}]));
  assert.throws(()=>validateColumns(stages.map(c=>c.id==='research'?{...c,phase:'ready'}:c)));
});
test('自定义研发列可以横移与交付，改名或删除空列后仍能读历史',()=>{
  const p=add('a');
  go(p,'research');
  assert.ok(stageChoices(p,columns).includes('custom-peer'));
  go(p,'custom-peer');
  assert.equal(stageKey(p),'custom-peer');
  assert.equal(stagePhase(p),'research');
  assert.ok(finishOptions(p).includes('research'));
  assert.throws(()=>validateStage(p,stages));
  assert.throws(()=>go(p,'custom-test',{link,startDate:date,note:'不应直接进入'}));
  go(p,'delivery');
  assert.equal(stageKey(p),'delivery');
  validateStage(p,stages);
  assert.match(stageDetail(p,stages,false),/复核算法/);
  assert.equal(p.scheduleHistory.at(-1).fromName,'复核算法');
});
test('自定义待排期和工程列受相同规则约束，不得绕过优先级、日期、交接或结项',()=>{
  const a=add('a'),b=add('b','P0');
  assert.throws(()=>go(a,'custom-hold'));
  go(b,'custom-hold',{link,note:'已确认'});
  go(a,'handoff',{link,note:'已确认'});
  assert.deepEqual(queueAhead([a,b],a),[b]);
  assert.throws(()=>go(a,'custom-test',{startDate:date,link},[a,b]));
  assert.throws(()=>go(a,'custom-test',{reason:'排期沟通'},[a,b]));
  go(a,'custom-test',{link,startDate:date,reason:'复用联调窗口'},[a,b]);
  assert.equal(stageKey(a),'custom-test');
  assert.ok(stageChoices(a,columns).includes('custom-test'));
  go(a,'custom-test',{startDate:'2026-12-27',note:'调整开工日'});
  assert.equal(a.scheduleStage.startDate,'2026-12-27');
  assert.equal(projectSchedule([a],date,columns)[0].stage,'集成测试');
  assert.throws(()=>go(a,'engineering',{startDate:'2027-01-15'}));
  go(a,'engineering',{startDate:'2026-12-27'});
  go(a,'ended',{outcome:'delivered',note:'验收通过'});
  assert.equal(a.result,'已确认');
  assert.equal(a.closedAt,date);
});
test('卡片手动排序仅作用于本列，重载可还原，跨列时自动清理原位置',()=>{
  const a=add('a'),b=add('b','P0'),c=add('c','P2'),d=add('d');
  const list=[a,b,c,d];
  [a,b,c].forEach(p=>go(p,'research'));
  go(d,'ready',{note:'材料'});
  const order=items=>laneProjects(items,'research').map(p=>p.id);
  assert.deepEqual(order(list),['b','a','c']);
  assert.equal(arrangeCard(list,'research','c','b'),true);
  assert.equal(arrangeCard(list,'research','b',null),true);
  assert.equal(arrangeCard(list,'research','d','a'),false);
  assert.deepEqual(order(JSON.parse(JSON.stringify(list))),['c','a','b']);
  assert.equal(d.scheduleRank,undefined);
  assert.equal(c.scheduleHistory.length,1);
  go(c,'delivery');
  assert.equal(c.scheduleRank,undefined);
  assert.deepEqual(order(list),['a','b']);
});
