import {createScheduleMap,diagramKey,inRoute} from '../schedule-map.js';
import {createStageBoard} from '../stage-board.js';
import {diagramMarkup,mapRoutes,queueKeys} from '../pipeline-map.js';
import {inScope} from '../schedule-scope.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {cardFlow} from '../card-flow.js';
import {calendarForRows,projectSchedule} from '../schedule-model.js';
import {boardRows,schedulePeople,searchProjects} from '../schedule-scope.js';
import {stages} from '../schedule-stages.js';
import {boardDestinations,moveOnBoard} from '../board-move.js';
import {scheduleCardContent} from '../schedule-card-content.js';

const day='2026-12-24';
const scope={query:'',owner:'',view:'all',node:''};
const project=(id,priority='P2')=>({id,name:id,priority,assignees:[{name:'甲'}],planNodes:[]});
const inspect=p=>cardFlow(p,stages,day);
const placed=(id,phase,rank)=>{
  const p=project(id,rank);
  moveOnBoard(inspect(p),phase,'',day);
  return inspect(p);
};
const ids=rows=>rows.map(r=>r.p.id);
const visible=(rows,options={})=>boardRows(rows,{...scope,...options});
const fixture=()=>['inbox','base','algo','choose','package','accept','engineering','long','pause','done'].map(key=>placed(key,key));

test('分图跳转沿用同名节点和搜索条件，常规切页清除节点选择',()=>{
  const filters={...scope,query:'验证',owner:'甲'};
  const panel={scrollTop:80};
  const root={querySelector:key=>key==='.pl-map'?panel:null};
  const map=createScheduleMap(root,filters,()=>{});
  map.handle({plRoute:'rank'});
  const jump=(plAnchor,plJump)=>map.handle({plAnchor,plJump});
  assert.equal(jump('plan-rd','foundation'),true);
  assert.equal(panel.scrollTop,0);
  assert.equal(jump('choose','engine'),false);
  assert.equal(filters.node,'plan-rd');
  assert.equal(jump('choose','routes'),true);
  assert.equal(jump('package','engine'),true);
  assert.equal(jump('choose','routes'),true);
  assert.equal(jump('continue','foundation'),true);
  assert.deepEqual(filters,{...scope,query:'验证',owner:'甲',node:'continue'});
  map.handle({plRoute:'all'});
  assert.equal(filters.node,'');
});

test('流程图选中算法交付后，看板仍按原范围显示，不附加阶段筛选',t=>{
  const events={addEventListener(){}};
  for(const [key,value] of Object.entries({window:events,document:events,cancelAnimationFrame(){}})){
    const old=globalThis[key];
    globalThis[key]=value;
    t.after(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old});
  }
  const body={querySelector:()=>null},pane={...events,scrollTo(){}};
  const root={...events,querySelector:s=>s==='.sb-body'?body:s==='.pl-scroll'?pane:null};
  const filters={...scope,node:'package'},rows=fixture();
  const board=createStageBoard(root,{canMaintain:()=>false,getState:()=>({scheduleStages:stages})},filters);
  for(const [view,count] of [['all',9],['active',7],['long',1],['frozen',1]]){
    filters.view=view;
    board.paint(rows,day,'board',9);
    assert.match(body.innerHTML,/全部<span>9<\/span>/);
    assert.doesNotMatch(body.innerHTML,/已结束|data-pl-view="ended"|data-pl-drop="ended"|data-stage-card="done"/);
    assert.match(body.innerHTML,new RegExp(`data-pl-view="${view}" aria-pressed="true"`));
    assert.match(body.innerHTML,/class="pl-grid"/);
    assert.match(body.innerHTML,/data-pl-focus=/);
    assert.doesNotMatch(body.innerHTML,/class="pl-shelf"/);
    assert.doesNotMatch(body.innerHTML,/pl-crumb|data-pl-reset/);
    assert.equal((body.innerHTML.match(/data-stage-card=/g)||[]).length,count);
    assert.equal(filters.node,'package');
  }
  for(const view of ['all','active','long','frozen']){
    filters.view=view;
    board.paint([placed('交付','package')],day,'board',1);
    const active=['all','active'].includes(view);
    for(const key of ['accept','handoff','engineering']){
      assert.equal(body.innerHTML.includes(`<section data-pl-drop="${key}"`),active);
    }
    assert.doesNotMatch(body.innerHTML,/data-pl-step=|draggable="true"/);
  }
  filters.view='all';
  board.paint([placed('接手','accept'),placed('排期','handoff'),placed('工程','engineering')],day,'board',3);
  assert.equal((body.innerHTML.match(/data-stage-card=/g)||[]).length,3);
  assert.equal((body.innerHTML.match(/data-pl-step=/g)||[]).length,3);
  assert.match(body.innerHTML,/原卡未签收/);
  const frozen=inspect({...project('冻结课题'),lifecycle:'frozen',freezeReason:'等待样本授权',frozenAt:day});
  const moved=placed('仅移动位置','pause');
  board.paint([frozen,moved],day,'board',2);
  assert.match(body.innerHTML,/class="pl-caption"[^>]*>等待样本授权<\/span><span class="pl-title"[^>]*>冻结课题/);
  assert.match(body.innerHTML,/class="pl-title"[^>]*>仅移动位置<\/span>[\s\S]*未冻结/);
});

test('长期和冻结保留全部看板上的阶段标题、卡片顺序和拖放目标',()=>{
  const rows=[...fixture(),placed('长期方向','long'),placed('已暂停','pause'),placed('已交付','done')];
  const all=visible(rows);
  for(const view of ['long','frozen']){
    const result=visible(rows,{view});
    const lane=all.columns.find(c=>c.id===view);
    assert.deepEqual(result.columns,[lane]);
    assert.equal(lane.items.length,all.counts[view]);
    assert.deepEqual(ids(result.rows).sort(),ids(lane.items).sort());
    assert.equal(visible(rows,{view,owner:'甲'}).columns,null);
  }
});

test('看板只统计推进中、长期和冻结，跨列不产生第二份记录',()=>{
  const rows=fixture();
  const {columns,counts}=visible(rows);
  assert.deepEqual(counts,{all:9,active:7,long:1,frozen:1});
  assert.ok(!columns.some(c=>c.id==='ended'));
  assert.deepEqual(ids(columns.flatMap(c=>c.items)),ids(rows).filter(id=>id!=='done'));
  for(const [view,count] of Object.entries(counts))assert.equal(visible(rows,{view}).rows.length,count);
  const source=rows.find(r=>r.p.id==='algo');
  moveOnBoard(source,'frozen','',day);
  const after=visible(rows.map(r=>inspect(r.p)));
  assert.deepEqual(after.counts,{all:9,active:6,long:1,frozen:2});
  assert.equal(new Set(ids(after.columns.flatMap(c=>c.items))).size,9);
});

test('全局搜索跨状态，结果紧凑且按优先级排列，选定列与负责人可叠加',()=>{
  const cards=fixture();
  cards.push(placed('重点','algo','P0'),placed('次要','algo','P1'));
  const original=structuredClone(cards);
  const search=opts=>{
    const filter={...scope,...opts};
    return boardRows(searchProjects(cards,filter),filter);
  };
  const all=search({query:'p2'});
  assert.equal(all.columns,null);
  assert.equal(all.rows.length,9);
  assert.deepEqual(ids(search({query:'P2',view:'frozen'}).rows),['pause']);
  assert.deepEqual(ids(search({node:'algo',owner:'甲'}).rows),['重点','次要','algo']);
  assert.equal(search({query:'done'}).rows.length,0);
  assert.equal(search({owner:'甲'}).counts.all,11);
  assert.equal(search({query:'重点 甲'}).rows.length,1);
  assert.deepEqual(cards,original);
});

test('暂存、自定义研发列及继续研发有唯一归属，列标题聚焦不会遗漏',()=>{
  const generic={...placed('未指定','base'),node:'plan-rd',confirmedTrack:''};
  const again={...placed('继续','algo'),node:'continue',confirmedTrack:'algorithm'};
  const rows=[generic,again,placed('基模','base'),placed('分流','choose'),placed('试用','explore'),placed('接手','handoff')];
  const {columns}=visible(rows);
  assert.deepEqual(ids(columns.find(c=>c.id==='research').items),['未指定']);
  for(const c of columns)assert.deepEqual(ids(visible(rows,{node:c.key}).rows).sort(),ids(c.items).sort(),c.key);
});

test('同一份节点和计划日期可从三种视图搜到，不把后续日期替换为当前日期',()=>{
  const p={...project('有后续日期'),flow:{currentId:'a',nodes:[
    {id:'a',title:'设计',estimatedDate:'2027-01-01'},
    {id:'b',title:'评估',estimatedDate:'2027-01-11'}
  ]}};
  const cards=[inspect(p),inspect(project('无日期'))];
  const calendar=calendarForRows(cards,day,stages);
  assert.deepEqual(calendar,projectSchedule(cards.map(r=>r.p),day,stages));
  assert.deepEqual(ids(searchProjects(cards,{...scope,query:'2027-01-11'},calendar)),[p.id]);
  assert.equal(cards[0].date,'2027-01-01');
});

test('共用检索保留历史结论，修改后立即按新摘要检索',()=>{
  const items=[
    {...project('冻结项目'),lifecycle:'frozen',freezeReason:'等待样本授权',frozenAt:day},
    {...project('完成项目'),lifecycle:'completed',result:'误差下降',closedAt:day},
    {...project('长期方向','长期'),pipeline:{trackOwner:'王工',progress:'新增用户反馈'}}
  ];
  const original=structuredClone(items);
  const find=(query,owner='')=>{
    const cards=items.map(inspect);
    return ids(searchProjects(cards,{query,owner},calendarForRows(cards,day,stages),day));
  };
  assert.deepEqual(find('样本授权'),['冻结项目']);
  assert.deepEqual(find('误差下降'),['完成项目']);
  assert.deepEqual(find('用户反馈','王工'),['长期方向']);
  assert.deepEqual(items,original);
  items[2].pipeline.progress='确认评估窗口';
  assert.deepEqual(find('用户反馈'),[]);
  assert.deepEqual(find('评估窗口'),['长期方向']);
});

test('只在签收记录里的接手人也能从负责人选项或搜索找到，排期后保留实际开工人',()=>{
  const p={...project('已交接'),lifecycle:'completed',scheduleOutcome:'handedOff',
    scheduleStage:{id:'handoff',owners:[],link:'https://example.org/receipt'},
    pipeline:{received:day,receiver:'工程乙'}};
  const cards=[inspect(p)];
  const calendar=calendarForRows(cards,day,stages);
  assert.ok(schedulePeople(cards[0]).includes('工程乙'));
  assert.deepEqual(ids(searchProjects(cards,{query:'',owner:'工程乙'},calendar,day)),[p.id]);
  assert.deepEqual(ids(searchProjects(cards,{query:'工程乙'},calendar,day)),[p.id]);
  assert.equal(calendar[0].stageOwner,'工程乙');
  assert.deepEqual(calendar[0].events,[]);
  p.scheduleStage={...p.scheduleStage,id:'engineering',startDate:day,owners:[{name:'工程丙'}]};
  const [scheduled]=calendarForRows([inspect(p)],day,stages);
  assert.equal(scheduled.stageOwner,'工程丙');
  assert.equal(scheduled.events[0].owner,'工程丙');
});

test('交接双方与具体节点负责人都能筛选，日历只显示已有节点日期',()=>{
  const p={...project('交接项目'),scheduleDraft:{id:'delivery',since:day,
    owners:[{name:'研发甲'}],otherOwners:[{name:'工程乙'}]},
    flow:{currentId:'n',nodes:[{id:'n',title:'核对结果',estimatedDate:day,assignees:[{name:'节点丙'}]}]}};
  const cards=[inspect(p)];
  const calendar=calendarForRows(cards,day,stages);
  for(const owner of ['研发甲','工程乙','节点丙'])
    assert.deepEqual(ids(searchProjects(cards,{query:'核对结果',owner},calendar,day)),[p.id]);
  assert.equal(calendar[0].stageOwner,'研发甲 → 工程乙');
  assert.deepEqual(calendar[0].events.map(e=>[e.kind,e.date,e.owner]),[['node',day,'节点丙']]);
});

test('全图与看板按当前阶段一一对应，分图默认不因优先级或历史签收重复计数',()=>{
  const rows=fixture();
  rows.push(placed('待工程排期','handoff'),placed('有争议','exception'),placed('成果','explore'));
  const done={...placed('已交付','done'),manual:false,node:'engineering'};
  done.p.scheduleHistory.push({outcome:'handedOff'});
  rows.push(done);
  rows.push({...placed('方向未定','base'),node:'plan-rd',confirmedTrack:''});
  for(const row of rows){
    const main=mapRoutes.all.nodes.filter(n=>!queueKeys.includes(n));
    const match=[...main,'unassigned'].filter(n=>inScope(row,diagramKey('all',n)));
    assert.equal(match.length,1,row.p.name);
    assert.equal(['rank','foundation','routes','engine'].filter(k=>inRoute(row,k)).length,
      ['ended','frozen'].includes(row.lane)?0:1,row.p.name);
  }
  assert.equal(inScope(done,'engineering'),false);
  assert.equal(inScope(done,'handoff'),false);
  assert.ok(inScope(done,'done'));
  assert.deepEqual(ids(rows.filter(row=>inRoute(row,'routes'))),['choose','有争议','成果']);
});

test('计划确认和管理员跟踪常驻全图，二者可同时列出同一研发项目，不改变原列和总数',()=>{
  const p=project('draft'),q=project('custom');
  p.scheduleDraft={id:'research',since:day};
  const r=inspect(p);
  moveOnBoard(r,'watch','甲',day);
  const cases=[inspect(p),{...inspect(q),lane:'research',node:'plan-rd',confirmedTrack:''},placed('暂停','pause')];
  const filtered=k=>ids(visible(cases,{node:diagramKey('all',k)}).rows).sort();
  assert.deepEqual(filtered('plan-rd'),['custom','draft']);
  assert.deepEqual(filtered('unassigned'),['custom']);
  assert.deepEqual(filtered('watch'),['draft']);
  assert.deepEqual(filtered('algo'),['draft']);
  assert.deepEqual(visible(cases).counts,{all:3,active:2,long:0,frozen:1});
});

test('工程三步可跳转、原路退回、暂停后恢复，同列不重复落记录，不生成工程签收和开工日',()=>{
  const menu=new Map(boardDestinations);
  for(const compact of [false,true]){
    assert.match(diagramMarkup('all',compact),/>工程跟踪</);
    for(const key of ['accept','handoff','engineering'])
      assert.ok(diagramMarkup('engine',compact).includes('>'+menu.get(key)+'<'));
  }
  const p=project('工程流转');
  const before=structuredClone(p);
  for(const key of ['package','accept','handoff','engineering','handoff','accept','engineering','package']){
    assert.equal(moveOnBoard(inspect(p),key,'甲',day),menu.get(key));
    const row=inspect(structuredClone(p));
    const {columns,counts}=visible([row],{view:'active'});
    assert.equal(columns.find(c=>c.items.length).id,key);
    assert.equal(columns.find(c=>c.items.length).title,menu.get(key));
    assert.deepEqual(ids(columns.flatMap(c=>c.items)),[p.id]);
    assert.equal(counts.active,1);
    assert.ok(inRoute(row,'engine')&&inScope(row,key));
    assert.equal(inScope(row,'group-engineering'),['handoff','engineering'].includes(key));
    assert.deepEqual(calendarForRows([row],day,stages)[0].events,[]);
    assert.equal(moveOnBoard(row,key,'甲',day),undefined);
    assert.deepEqual(row.p,p);
    moveOnBoard(inspect(p),'frozen','甲',day);
    moveOnBoard(inspect(p),'active','甲',day);
    assert.equal(inspect(p).node,key);
  }
  delete p.scheduleHistory;
  assert.deepEqual(p,before);
});

test('旧版工程暂存按结构化阶段展示，名称和备注不触发流转',()=>{
  const rows=['ready','handoff','scheduled','engineering','delivery'].map(id=>{
    const p={...project(id),scheduleDraft:{id,since:day,note:'待工程排期'}};
    const before=structuredClone(p);
    const row=inspect(p);
    assert.deepEqual(p,before);
    assert.equal(row.draft,true);
    assert.equal(row.phase,'inbox');
    return row;
  });
  const buckets=Object.fromEntries(visible(rows).columns.map(c=>[c.id,ids(c.items).sort()]));
  assert.deepEqual(buckets.accept,['ready']);
  assert.deepEqual(buckets.handoff,['handoff']);
  assert.deepEqual(buckets.engineering,['engineering','scheduled']);
  assert.deepEqual(buckets.package,['delivery']);
  assert.deepEqual(visible(rows,{query:'测试'}).columns,null);
  assert.deepEqual(visible([], {view:'active'}).columns.slice(-3).map(c=>c.id),['accept','handoff','engineering']);
});

test('研究完成、终止和工程结束移出看板，流程图保留原卡，工程恢复排期后重新出现',()=>{
  const archived=['completed','terminated'].map(lifecycle=>({...project(lifecycle),lifecycle,closedAt:day}));
  const p={...project('交接'),lifecycle:'completed',scheduleOutcome:'handedOff',pipeline:{received:day,receiver:'工程甲'}};
  for(const id of ['handoff','engineering','ended','handoff']){
    p.scheduleStage={id,since:day,...(id==='ended'?{outcome:'delivered'}:{})};
    const rows=[...archived,p].map(inspect);
    const before=structuredClone(rows);
    const board=visible(rows);
    const ended=id==='ended';
    assert.deepEqual(ids(board.rows),ended?[]:[p.id]);
    assert.equal(board.counts.all,ended?0:1);
    assert.equal(board.counts.active,board.counts.all);
    assert.equal(rows.filter(r=>inScope(r,'done')).length,ended?3:2);
    assert.deepEqual(rows,before);
  }
});

test('已签收项目手动移动不覆盖正式排期，取消排期或交付后按原卡更新',()=>{
  const p={...project('签收'),lifecycle:'completed',scheduleOutcome:'handedOff',
    pipeline:{received:day,receiver:'工程甲'},scheduleStage:{id:'handoff',since:day,link:'https://example.org/work'}};
  assert.equal(inspect(p).lane,'handoff');
  moveOnBoard(inspect(p),'engineering','甲',day);
  assert.equal(scheduleCardContent(inspect(p),day).label,'原卡 · 待排期');
  p.scheduleStage={...p.scheduleStage,id:'engineering',startDate:'2026-12-29'};
  assert.equal(scheduleCardContent(inspect(p),day).label,'已排期');
  moveOnBoard(inspect(p),'handoff','甲',day);
  assert.equal(scheduleCardContent(inspect(p),day).label,'原卡 · 已排期');
  assert.equal(calendarForRows([inspect(p)],day,stages)[0].events[0].date,'2026-12-29');
  p.scheduleStage={id:'handoff',since:day};
  assert.equal(inspect(p).lane,'handoff');
  p.scheduleStage={id:'ended',since:day,outcome:'delivered'};
  assert.equal(inspect(p).lane,'ended');
  assert.equal(visible([inspect(p)]).counts.active,0);
  for(const key of ['accept','handoff','engineering']){
    moveOnBoard(inspect(p),key,'甲',day);
    assert.equal(scheduleCardContent(inspect(p),day).duration,'原卡 · 工程已交付');
  }
});
