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

test('立项开研一步完成，保留单独定级。退回核验与直接补验按证据区别命名',()=>{
  const actions=menu('grade',['plan','pending','long','freeze']);
  assert.deepEqual(actions.slice(0,2),[{key:'plan',title:'立项并开研'},{key:'grade',title:'仅定级'}]);
  assert.equal(menu('receive',['retest'],{standard:'要求',finding:'结果',evidence:'证据'})[1].title,'退回核验');
  assert.equal(menu('receive',['retest'])[1].title,'退回补验');
  assert.equal(actionsFor({manual:true,node:'base',main:'submit',more:['back','freeze'],p:{}})[0].key,'back');
});
