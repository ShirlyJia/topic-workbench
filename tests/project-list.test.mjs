import test from 'node:test';
import assert from 'node:assert/strict';
import {listPreferences,projectListAreas,projectListRows,reorderProjectList} from '../project-list-model.js';

const data={
  projects:['A','B','C','D'].map((id,i)=>({id,name:id,priority:['P2','P0','P1','长期'][i]})),
  instances:[
    {id:'a',pid:'A',x:20,y:20},{id:'c',pid:'C',x:20,y:60},
    {id:'b',pid:'B',x:20,y:130},{id:'again',pid:'A',x:20,y:165},
    {id:'also',pid:'A',x:500,y:20}
  ],
  frames:[
    {id:'one',name:'一组',x:10,y:10,w:200,h:90,members:['a','c']},
    {id:'two',name:'二组',x:10,y:120,w:200,h:90,members:['b','again']},
    {id:'empty',name:'空组',x:10,y:240,w:200,h:40,members:[]}
  ],
  canvasItems:[
    {type:'outline',title:'基模关注',x:0,y:0,w:320,h:320},
    {type:'outline',title:'算法关注',x:410,y:0,w:320,h:320}
  ]
};
const rows=(options={},id='foundation',board=data)=>{
  const prefs=listPreferences(options);
  const area=projectListAreas(board,prefs).find(area=>area.id===id);
  return projectListRows(area,prefs);
};
const ids=items=>items.map(row=>row.project.id);

test('旧折叠状态不隐藏卡片，同一关注区去重，按分组筛选时保留对应位置',()=>{
  assert.deepEqual(ids(rows({collapsed:['one','two']})),['A','C','B']);
  assert.deepEqual(rows({groupId:'two'}).map(r=>r.instance.id),['b','again']);
  assert.deepEqual(rows({},'algorithm').map(r=>r.instance.id),['also']);
  assert.deepEqual(ids(rows({},'other')),['D']);
  assert.deepEqual(rows({groupId:'empty'}),[]);
});

test('优先级、项目名称对整个关注区排序，旧手动顺序仍可用',()=>{
  assert.deepEqual(ids(rows({sort:'priority'})),['B','C','A']);
  assert.deepEqual(ids(rows({sort:'name',descending:true})),['C','B','A']);
  assert.deepEqual(ids(rows({sort:'manual',groupOrder:['two','one'],projectOrder:{two:['A','B']}})),['A','B','C']);
});

test('跨组拖动和筛选中调整项目顺序不会修改画板、丢失其他卡片或跨区移动',()=>{
  const original=structuredClone(data);
  const base=listPreferences({areaId:'foundation'});
  const moved=reorderProjectList(data,base,'foundation','B','A','before');
  assert.deepEqual(ids(rows(moved)),['B','A','C']);
  const filtered=reorderProjectList(data,{...moved,groupId:'one'},'foundation','C','A','before');
  assert.deepEqual(ids(rows(filtered)),['B','C','A']);
  assert.deepEqual(ids(rows(filtered,'algorithm')),['A']);
  assert.deepEqual(data,original);
});

test('没有关注区标记时仍平铺所有项目，支持未分组筛选',()=>{
  const noAreas={...data,canvasItems:[]};
  assert.deepEqual(ids(rows({},'',noAreas)),['A','C','B','D']);
  assert.deepEqual(ids(rows({groupId:'__ungrouped__'},'',noAreas)),['D']);
});
