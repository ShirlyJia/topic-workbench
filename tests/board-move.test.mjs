import test from 'node:test';
import assert from 'node:assert/strict';
import {boardChanges,reverseChanges} from '../board-changes.js';
import {moveOnBoard} from '../board-move.js';
import {cardFlow,onDiagram} from '../card-flow.js';
import {mapLabels} from '../pipeline-map.js';
import {stages,validateStage,logStage,transferred} from '../schedule-stages.js';
import {stageDetail} from '../stage-editor.js';
import {projectSchedule} from '../schedule-model.js';

const day='2026-12-24';
const fresh=()=>({id:'a',name:'项目',planNodes:[],closed:false});
const row=p=>cardFlow(p,stages,day);
function move(p,zone){
  moveOnBoard(row(p),zone,'管理者',day);
  validateStage(p,stages);
  return row(JSON.parse(JSON.stringify(p)));
}
test('任意阶段可直接互转，原卡无负责人、日期、优先级也可跳过中间列',()=>{
  const nodes=Object.keys(mapLabels).filter(key=>!['p0','p1','p2','watch'].includes(key));
  for(const from of nodes){
    for(const to of nodes){
      const p=fresh();
      assert.equal(move(p,from).node,from);
      const old=structuredClone(p);
      const r=move(p,to);
      assert.equal(r.node,to,from+' → '+to);
      assert.ok(onDiagram(r,to));
      if(from===to)assert.deepEqual(p,old);
      delete p.scheduleHistory;
      assert.deepEqual(p,fresh());
    }
  }
});
test('跨列、撤销与原卡同步都不改交付、签收、排期或项目生命周期',()=>{
  const p={...fresh(),planNodes:[{id:'x',title:'实验',owner:'甲',dateConfirmed:true,estimatedDate:'2026-12-30'}]};
  const before={projects:[structuredClone(p)]};
  const r=move(p,'engineering');
  assert.equal(r.label,'工程跟踪');
  assert.ok(!transferred(p)&&!onDiagram(r,'handoff'));
  assert.equal(p.scheduleHistory.at(-1).actor,'管理者');
  assert.equal(projectSchedule([p],day,stages)[0].stage,r.label);
  assert.ok(stageDetail(p,stages,true).includes('工程跟踪'));
  const after={projects:[structuredClone(p)]};
  assert.deepEqual(reverseChanges(after,boardChanges(before,after)),before);
  p.planNodes[0].owner='乙';
  assert.deepEqual(row(p).displayNames,['乙']);
  assert.equal(move(p,'frozen').lane,'frozen');
  assert.equal(projectSchedule([p],day,stages).length,0);
  assert.equal(move(p,'ended').lane,'ended');
  assert.equal(move(p,'active').node,'engineering');
  assert.equal(p.closed,false);
  assert.equal(p.planNodes[0].estimatedDate,'2026-12-30');
  assert.ok(!p.planNodes[0].delivery);
  logStage(p,'inbox',{config:stages,date:day,note:'原卡已确认'});
  assert.ok(!row(p).manual);
});
test('暂存的自定义研发卡回到推进中时恢复原分支，空投和同列不写记录',()=>{
  const config=[...stages,{id:'custom-b',phase:'research',name:'专题探索'}];
  const p={...fresh(),scheduleDraft:{id:'custom-b',since:day}};
  const read=()=>cardFlow(p,config,day);
  const send=zone=>moveOnBoard(read(),zone,'',day);
  send('active');send('不存在');
  assert.equal(p.scheduleHistory,undefined);
  send('frozen');send('ended');send('active');
  assert.equal(read().lane,'research');assert.equal(read().draft,true);
  assert.equal(read().label,'专题探索');
  validateStage(p,config);
});
test('改级与跟踪独立于阶段，跨列跟踪可取消',()=>{
  for(const p of [fresh(),{...fresh(),priority:'长期'},
    {...fresh(),priority:'长期',pipeline:{trackOwner:'甲'}},
    {...fresh(),priority:'长期',pipeline:{trackOwner:'甲'},scheduleStage:{id:'research',since:day,owners:[{name:'甲'}]}}]){
    const startLane=row(p).lane;
    const start=row(p).node;
    for(const k of ['p2','watch','p1','p0']){
      const r=move(p,k);
      assert.equal(r.node,start);
      assert.equal(r.lane,startLane);
      assert.ok(onDiagram(r,k));
    }
    assert.ok(onDiagram(move(p,'base'),'watch'));
    assert.equal(move(p,'unwatch').node,'base');
    assert.ok(!onDiagram(row(p),'watch'));
  }
});
test('算法超月提醒仍在，手动跨列不受正式动作限制，已签收卡保留原结论',()=>{
  const p={...fresh(),scheduleStage:{id:'research',since:'2026-10-02',owners:[{name:'甲'}]},
    pipeline:{track:'algorithm',step:'work',algorithmStart:'2026-10-02'}};
  assert.ok(row(p).forced);
  assert.equal(move(p,'accept').node,'accept');
  assert.equal(move(p,'verify').node,'choose');
  assert.equal(move(p,'base').warning,'');
  const signed={...fresh(),lifecycle:'completed',closed:true,scheduleOutcome:'handedOff',
    scheduleStage:{id:'handoff',since:day,owners:[{name:'乙'}],link:'https://example.org/task'}};
  const after=move(signed,'algo');
  assert.ok(transferred(signed));
  assert.ok(!onDiagram(after,'handoff')&&!onDiagram(after,'engineering'));
  assert.equal(signed.scheduleStage.id,'handoff');
  assert.equal(signed.scheduleStage.link,'https://example.org/task');
});
