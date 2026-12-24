import test from 'node:test';
import assert from 'node:assert/strict';
import {actionsFor} from '../stage-board.js';
import {actionNames} from '../pipeline-model.js';

const menu=(main,more=[],pipeline={})=>actionsFor({main,more,p:{pipeline},action:actionNames[main]});
test('卡片菜单保留主操作、撤回和恢复路径，归档仅由卡片打开',()=>{
  for(const [main,more,expected] of [
    ['plan',['freeze','withdraw'],['plan','freeze','withdraw']],
    ['back',[],['back']],
    ['receive',['missing','retest','freeze'],['receive','missing','retest','freeze']],
    ['ship',['cancel','reschedule'],['ship','cancel','reschedule']],
    ['archive',['requeue','extend'],['requeue','extend']],
    ['archive',['resume','extend'],['resume','extend']],
    ['resume',[],['resume']]
  ]){
    const items=menu(main,more);
    assert.deepEqual(items.map(item=>item.key),expected);
    assert.ok(items.every(item=>item.title));
  }
});
test('验收与裁决的退回操作遵循项目自己的补验约定',()=>{
  for(const main of ['verify','resolve']){
    for(const [limit,used,available] of [[undefined,2,true],[0,0,false],[2,1,true],[2,2,false]]){
      const items=menu(main,['freeze'],{limit,used});
      assert.equal(items[0].key,main);
      assert.equal(items[0].decision,undefined);
      const retry=items.find(item=>item.decision==='retry');
      assert.equal(!!retry,available);
      if(retry)assert.equal(retry.key,main);
    }
  }
});
