import test from 'node:test';
import assert from 'node:assert/strict';
import {pipelinePriority,pipelineSort,inNode,researchBranch} from '../pipeline-model.js';

const order=rows=>[...rows].sort(pipelineSort).map(row=>row.id);
const first='2026-12-03',last='2027-01-01';

test('按卡面优先级排序，暂存、延期和流转提示都不能跨级置顶',()=>{
  const rows=[
    {id:'unknown',priority:'待定',late:true,forced:true,date:first},
    {id:'low',p:{priority:' p2 '},late:true,date:first},
    {id:'mid',priority:'p1',p:{priority:'P0'},forced:true,warning:'转回基模',date:first},
    {id:'top',priority:' P0 ',p:{priority:'P2'},draft:true}
  ];
  assert.deepEqual(rows.map(pipelinePriority),['','P2','P1','P0']);
  for(const lane of ['inbox','research','verify','transfer','handoff','engineering','long','ended','frozen']){
    assert.deepEqual(order(rows.map(row=>({...row,lane}))),['top','mid','low','unknown']);
  }
});

test('同级推进项日期从早到晚，历史项从晚到早，无日期排最后，相同值保留原序',()=>{
  const rows=[
    {id:'none',priority:'P1'},
    {id:'later',priority:'P1',date:last},
    {id:'early',priority:'P1',date:first,draft:true},
    {id:'same',priority:'P1',date:first,forced:true},
    {id:'blank',priority:'P1',date:''}
  ];
  for(const lane of ['research','handoff','engineering']){
    assert.deepEqual(order(rows.map(row=>({...row,lane}))),['early','same','later','none','blank']);
  }
  for(const lane of ['frozen','ended']){
    assert.deepEqual(order(rows.map(row=>({...row,lane}))),['later','early','same','none','blank']);
  }
});

test('流程图混合阶段保持统一优先级，比较顺序满足反对称和传递性',()=>{
  const rows=[
    {id:'closed',lane:'ended',priority:'P1',date:first},
    {id:'queued',lane:'handoff',priority:'P1',date:last},
    {id:'frozen',lane:'frozen',priority:'P1',date:last},
    {id:'working',lane:'engineering',priority:'P1',date:first},
    {id:'urgent',lane:'research',priority:'P0'},
    {id:'undated',lane:'research',priority:'P1'},
    {id:'other',lane:'inbox'}
  ];
  assert.deepEqual(order(rows),['urgent','working','queued','frozen','closed','undated','other']);
  for(const a of rows)for(const b of rows){
    assert.equal(Math.sign(pipelineSort(a,b))+Math.sign(pipelineSort(b,a)),0);
    for(const c of rows){
      if(pipelineSort(a,b)<=0&&pipelineSort(b,c)<=0)assert.ok(pipelineSort(a,c)<=0);
    }
  }
});

test('继续研发同时属于原路径，未明确的项目不自动归入算法',()=>{
  for(const [confirmedTrack,branch] of [['foundation','base'],['algorithm','algo'],['','research']]){
    const row={node:'continue',lane:'research',confirmedTrack};
    assert.equal(researchBranch(row),branch);
    assert.ok(inNode(row,'continue'));
    for(const node of ['base','algo'])assert.equal(inNode(row,node),branch===node);
  }
});
