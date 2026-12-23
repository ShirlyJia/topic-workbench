import test from 'node:test';
import assert from 'node:assert/strict';
import {createPersistence} from '../persistence.js';
import {stages,placeDraft,stageKey,boardLane,boardOwners,moveStage,validateColumns,
  laneProjects,queueAhead,stageChoices,arrangeCard,stageRule} from '../schedule-stages.js';
import {projectSchedule} from '../schedule-model.js';
import {stageDetail,stageVersion} from '../stage-editor.js';

const date='2026-12-23',startDate='2027-01-07';
const config=[...stages,{id:'custom-test',name:'复核',phase:'research',
  rule:{enter:'复核结果',leave:'交接',owner:false,note:true,exitNote:true}}];
const owners=[{name:'研发'}],receivers=[{name:'工程'}],link='https://example.org/task/1';
const project=(id='a')=>({id,name:id,tagIds:[],planNodes:[],materials:[]});
const store=createPersistence();
function roundTrip(p,scheduleStages=config){
  const data={schemaVersion:2,scheduleStages,projects:[p],frames:[],relations:[],tags:[],instances:[],view:{x:0,y:0,z:1}};
  assert.ok(store.validate(data));
  const copy=JSON.parse(JSON.stringify(data));
  assert.deepEqual(copy,data);
  assert.ok(store.validate(copy));
  return copy.projects[0];
}
const park=(p,id,extra={})=>placeDraft(p,{id,...extra},{config,date});
const confirm=(p,id,extra={})=>moveStage([p],p,{id,...extra},{config,date});

test('没有负责人、日期和链接也能先放入任一工作阶段，不创建接手、成果或排期',()=>{
  for(const {id} of config.filter(c=>c.id!=='ended')){
    const p=project(),old=stageVersion({scheduleStages:config},p);
    park(p,id);
    const saved=roundTrip(p);
    assert.notEqual(old,stageVersion({scheduleStages:config},saved));
    assert.equal(boardLane(saved),id);
    assert.equal(stageKey(saved),'inbox');
    assert.match(stageDetail(saved,config,false),/待补充/);
    assert.deepEqual(projectSchedule([saved],date,config)[0].events,[]);
    assert.deepEqual(stageChoices(saved,config),stageChoices(project(),config));
    delete saved.scheduleDraft;
    assert.deepEqual(saved,project());
  }
});
test('重新归类保留暂存信息，分别记录研发和工程联系人，移回待归类会清空暂存',()=>{
  const p=project();
  park(p,'ready',{owners,note:'材料未齐'});
  park(p,'engineering');
  assert.deepEqual(boardOwners(p),[]);
  park(p,'engineering',{owners:receivers,startDate,link});
  park(p,'research');
  assert.deepEqual(boardOwners(roundTrip(p)),owners);
  park(p,'handoff');
  assert.deepEqual(boardOwners(roundTrip(p)),receivers);
  assert.equal(p.scheduleDraft.startDate,startDate);
  park(p,'inbox');
  assert.deepEqual(p,project());
});
test('暂存不能触发或绕过插队校验，正式确认失败时保留草稿，成功只记录一次',()=>{
  const p={...project(),priority:'P1'},other={...project('b'),priority:'P0'};
  park(other,'handoff');
  assert.deepEqual(queueAhead([p,other],p),[]);
  confirm(other,'handoff',{owners:receivers,note:'接手',link});
  park(p,'engineering',{note:'拟接手',startDate});
  assert.deepEqual(projectSchedule([p],date)[0].events,[]);
  const before=structuredClone(p),input={id:'engineering',owners:receivers,note:'接手',link,startDate};
  assert.throws(()=>moveStage([p,other],p,input,{date,config}),/更高优先级/);
  assert.deepEqual(p,before);
  moveStage([p,other],p,{...input,reason:'联调'},{date,config});
  assert.equal(p.scheduleDraft,undefined);
  assert.equal(p.scheduleOutcome,'handedOff');
  assert.equal(p.scheduleHistory.length,1);
  assert.equal(p.scheduleHistory[0].from,'inbox');
  assert.equal(projectSchedule([roundTrip(p)],date)[0].events[0].date,startDate);
  assert.throws(()=>park(p,'research'));
});
test('混合工程列中手动排序可读回，跨列清理旧位置',()=>{
  const a=project(),b={...project('b'),priority:'P0'};
  park(a,'engineering');
  confirm(b,'engineering',{owners:receivers,note:'确认',startDate,link});
  assert.deepEqual(laneProjects([a,b],'engineering'),[b,a]);
  assert.ok(arrangeCard([a,b],'engineering','a','b'));
  assert.deepEqual(laneProjects([b,roundTrip(a)],'engineering'),[a,b]);
  park(a,'delivery');
  assert.equal(a.scheduleRank,undefined);
});
test('自定义规则可以放宽负责人、要求进入和转出说明，后续改规则不影响已确认记录',()=>{
  const p=project();
  park(p,'custom-test');
  assert.throws(()=>confirm(p,'custom-test'),/进入阶段/);
  confirm(p,'custom-test',{note:'已复核'});
  assert.deepEqual(roundTrip(p).scheduleStage.owners,[]);
  assert.ok(roundTrip(p,config.map(c=>({...c,rule:{}}))));
  assert.throws(()=>confirm(p,'delivery',{owners}),/转出说明/);
  confirm(p,'delivery',{owners,note:'已对齐'});
  assert.equal(stageKey(p),'delivery');
});
test('默认设置不变，既有列也能单独调节说明和负责人条件',()=>{
  assert.equal(stageRule('ready').note,true);
  const settings=stages.map(c=>c.id==='ready'?{...c,rule:{note:false,owner:false}}:c);
  const p=project();
  moveStage([p],p,{id:'ready'},{config:settings,date});
  assert.equal(stageKey(roundTrip(p,settings)),'ready');
  assert.throws(()=>confirm(p,'handoff'),/接手人/);
  assert.throws(()=>confirm(p,'handoff',{owners,note:'已接手'}),/链接/);
});
test('不能暂放到终态，不能删除被占用的阶段，错误配置不会取消接手检查',()=>{
  const p=project();
  for(const id of ['ended','frozen','custom-missing','scheduled'])assert.throws(()=>park(p,id));
  park(p,'custom-test');
  assert.throws(()=>roundTrip(p,stages));
  for(const rule of [{owner:false},{enter:2},{leave:'x'.repeat(601)},{note:'no'},{unknown:true}]){
    assert.throws(()=>validateColumns(stages.map(c=>c.id==='handoff'?{...c,rule}:c)));
  }
});
