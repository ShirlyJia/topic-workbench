import test from 'node:test';
import assert from 'node:assert/strict';
import {enrichWorkbench} from '../workbench-model.js';
import {applyProfessionalColors} from '../color-presets.js';
import {buildSearchIndex,searchIndex} from '../global-search.js';

function sample(){
  const source={name:'原有分组',projectIds:['p'],emphasisIds:[],contexts:{p:'独立备注'},color:'#e0e9f1'};
  return {schemaVersion:2,projects:[{id:'p',name:'项目甲'}],tags:[],
    instances:[{id:'i',pid:'p',context:'位置说明'}],frames:[{id:'f',name:'现有分组',members:['i']}],
    quickBoards:[{...source,id:'b',sourceFrameId:'f',notes:'独立说明',frameSync:structuredClone(source)}]};
}

test('保留旧看板关联和备注，改名、删除画框或重新加载都不再同步到旧看板',()=>{
  const data=sample(),stored=structuredClone(data.quickBoards);
  for(const frames of [data.frames,[]]){
    const loaded=applyProfessionalColors(enrichWorkbench({...data,frames}));
    assert.deepEqual(loaded.quickBoards,stored);
    assert.deepEqual(loaded.projects,data.projects);
    assert.deepEqual(loaded.instances,data.instances);
  }
  delete data.quickBoards;
  assert.equal(Object.hasOwn(enrichWorkbench(data),'quickBoards'),false);
});

test('搜索只显示当前项目和画板内容，旧看板名称、说明与成员备注不可命中',()=>{
  const index=buildSearchIndex(sample());
  for(const query of ['独立说明','独立备注','原有分组'])assert.deepEqual(searchIndex(index,query),[]);
  assert.deepEqual(searchIndex(index,'现有分组').map(row=>row.id).sort(),['f','p']);
  assert.deepEqual(searchIndex(index,'位置说明').map(row=>row.id),['p']);
});
