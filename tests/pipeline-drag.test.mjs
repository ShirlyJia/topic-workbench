import test from 'node:test';
import assert from 'node:assert/strict';
import {mountStageDrag} from '../pipeline-drag.js';
import {mapLabels} from '../pipeline-map.js';

// Exercise the event handlers with no editor, business rules or destination palette.
function fixture(t){
  const handlers={},moves=[],notices=[];
  const events={addEventListener:(name,fn)=>{handlers[name]=fn}};
  const element=dataset=>{
    const classes=new Set();
    return {dataset,classes,classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},
      closest(){return this},contains(node){return this===node},isConnected:true};
  };
  const card=element({stageCard:'a'}),root={...events,...element({}),contains:el=>!!el,querySelector:()=>null};
  const state={projects:[{id:'a',name:'原项目'}]},api={getState:()=>state,canMaintain:()=>true,notify:text=>notices.push(text)};
  let hit=null;
  const globals={document:{...events,elementFromPoint:()=>hit},window:events,requestAnimationFrame:()=>1,cancelAnimationFrame:()=>{}};
  for(const [name,value] of Object.entries(globals)){
    const previous=globalThis[name];
    globalThis[name]=value;
    t.after(()=>{if(previous===undefined)delete globalThis[name];else globalThis[name]=previous});
  }
  mountStageDrag(root,api,(id,intent)=>moves.push({id,...intent}));
  const event={target:card,preventDefault(){this.prevented=true},stopPropagation(){},dataTransfer:{setData(){}}};
  const begin=()=>handlers.dragstart(event);
  const over=(el,x=0)=>{hit=el;handlers.dragover({...event,clientX:x})};
  const drop=(x=0)=>handlers.drop({...event,clientX:x});
  return {element,root,card,api,state,handlers,moves,notices,event,begin,over,drop};
}

test('跨列、四个主视图及全部图节点直接传递落点，不附加正式动作或写原卡',t=>{
  const {begin,over,drop,element,state,moves,notices}=fixture(t);
  const original=structuredClone(state);
  for(const [key,zones] of [
    ['plDrop',['inbox','base','algo','verify','package','accept','handoff','engineering']],
    ['plView',['active','long','frozen','ended']],
    ['plNode',Object.keys(mapLabels)]
  ]){
    for(const zone of zones){
      const target=element({[key]:zone});
      begin();over(target);
      assert.ok(target.classes.has('pl-over'));
      drop();
      assert.deepEqual(moves.pop(),{id:'a',drag:true,zone});
      assert.ok(!target.classes.has('pl-over'));
    }
  }
  assert.deepEqual(state,original);
  assert.deepEqual(notices,[]);
});
test('研发列上方及空白处根据左右位置分支，只有当前目标高亮',t=>{
  const {begin,over,drop,element,moves}=fixture(t);
  const lane=element({plDrop:'research'}),base=element({plDrop:'base'}),algo=element({plDrop:'algo'});
  lane.getBoundingClientRect=()=>({left:100,width:400});
  lane.querySelector=selector=>selector.includes('base')?base:algo;
  begin();over(lane,150);
  assert.ok(base.classes.has('pl-over'));
  over(lane,350);
  assert.ok(!base.classes.has('pl-over')&&algo.classes.has('pl-over'));
  drop(350);
  assert.equal(moves[0].zone,'algo');
});
test('拖回原卡、拖出区域、Esc 和项目变动不产生移动，只读不能发起',t=>{
  const {begin,over,drop,card,element,api,event,state,handlers,moves,notices}=fixture(t);
  const target=element({plDrop:'engineering'});
  begin();over(card);drop();
  begin();over(null);drop();
  begin();over(target);handlers.keydown({key:'Escape'});drop();
  begin();over(target);state.projects[0].name='已更改';drop();
  assert.equal(notices.length,1);
  api.canMaintain=()=>false;
  begin();assert.equal(event.prevented,true);
  over(target);drop();
  assert.deepEqual(moves,[]);
});
