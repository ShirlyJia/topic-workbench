import test from 'node:test';
import assert from 'node:assert/strict';
import {detailNavigationMarkup} from '../detail-navigation.js';
import {deliveryPageMarkup} from '../delivery-view.js';
import {resultsTimelineMarkup} from '../results-timeline.js';

test('空栏目仍能从项目顶部添加，有内容时才提供跳转',()=>{
  const detail={children:[],sectionKeys:['description','comments'],planCount:0,materialCount:0};
  const editor=detailNavigationMarkup({...detail,maintainer:true});
  for(const action of ['section-add','child-create','relation-add-main','material-add','inline-node-add']){
    assert.equal(editor.split('data-action="'+action+'"').length,2);
  }
  assert.doesNotMatch(editor,/data-detail-jump/);
  const reader=detailNavigationMarkup({...detail,sectionKeys:['materials','plans'],planCount:1,materialCount:1,maintainer:false});
  assert.match(reader,/data-detail-jump="materials"/);
  assert.match(reader,/data-detail-jump="plans"/);
  assert.doesNotMatch(reader,/data-action=/);
});

test('历史默认包含三种状态，保留结论和折叠的问题陈述，按权限提供编辑',()=>{
  const projects=['completed','terminated','frozen','active'].map(id=>({id,name:id,lifecycle:id}));
  Object.assign(projects[0],{description:'用户需求',result:'验证完成',impact:'覆盖三种场景'});
  const board={projects,relations:[]};
  const html=resultsTimelineMarkup(board);
  for(const id of ['completed','terminated','frozen'])assert.match(html,new RegExp('data-project-open="'+id+'"'));
  assert.doesNotMatch(html,/data-project-open="active"|data-reopen-project|data-inline=|data-edit-teams/);
  assert.match(html,/验证完成[\s\S]*覆盖三种场景[\s\S]*<details class="result-context">[\s\S]*用户需求/);
  const filtered=resultsTimelineMarkup(board,()=>true,'completed',{editable:true});
  assert.match(filtered,/data-reopen-project="completed"/);
  assert.doesNotMatch(filtered,/data-project-open="(terminated|frozen)"/);
});

test('延期只对比不同的日期，同时保留记录和编辑权限边界',()=>{
  const today='2026-12-24';
  const node={id:'n',title:'场景评测',dateConfirmed:true,estimatedDate:'2026-12-15'};
  const board={projects:[{id:'p',name:'验证项目',planNodes:[node]}]};
  const html=deliveryPageMarkup(board,{today});
  assert.equal(html.match(/datetime="2026-12-15"/g)?.length,1);
  assert.match(html,/data-delivery-open="p"/);
  assert.doesNotMatch(html,/首次预计完成日期|data-delivery-edit|data-delivery-complete|0 条记录/);
  node.delivery={baselineDate:'2026-12-10',committedDate:node.estimatedDate};
  board.deliveryEvents=[{id:'e',projectId:'p',nodeId:'n',at:'2026-12-09',kind:'rescheduled',reason:'增加对照实验'}];
  const updated=deliveryPageMarkup(board,{today,editable:true,query:'对照实验'});
  assert.match(updated,/首次预计完成日期/);
  assert.match(updated,/data-delivery-event="e"/);
  assert.match(updated,/data-delivery-edit="n"/);
  assert.match(updated,/data-delivery-complete="n"/);
});
