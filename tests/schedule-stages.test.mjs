import test from 'node:test';
import assert from 'node:assert/strict';
import {projectLifecycle} from '../project-lifecycle.js';
import {
  compareStage,finishOptions,logStage,moveStage,queueAhead,stageKey,stageNames,
  stageOwners,stageSince,stages,validateColumns,validateStage,validWorkLink
} from '../schedule-stages.js';

const yesterday='2026-05-13',today='2026-05-14',tomorrow='2026-05-15';
const actor='小林',owners=[{name:'小禾'}],link='https://work.example.org/task/17';
const research={id:'research',owners:[{name:'小云'}]};
const delivery={id:'delivery',owners:research.owners};
const ready={id:'ready',owners:research.owners,note:'复现实验通过，报告和接入说明见附件'};
const handoff={id:'handoff',owners,link,note:'工程已接手，工作项已建立'};
const plan={id:'engineering',owners,link,startDate:tomorrow};
const start={id:'engineering',owners,link,startDate:today};
const notPlanned={id:'ended',outcome:'notPlanned',note:'工程评审后决定不投入'};
const delivered={id:'ended',outcome:'delivered',note:'工程交付完成'};
const project=(id='a',priority='P1')=>({id,priority});
const move=(p,input,date=today,projects=[p])=>moveStage(projects,p,input,{date,actor});
function waiting(id,priority,since=yesterday){
  const p=project(id,priority);
  move(p,handoff,since);
  return p;
}

function assertHandedOff(p,stage,date=yesterday,result=handoff.note){
  assert.equal(projectLifecycle(p),'completed');
  assert.equal(p.lifecycle,'completed');
  assert.equal(p.closed,true);
  assert.equal(p.closedAt,date);
  assert.equal(p.scheduleOutcome,'handedOff');
  assert.equal(p.result,result);
  assert.equal(stageKey(p),stage);
  assert.equal(p.scheduleStage.id,stage);
  validateStage(p);
}

// Failed transitions must leave the project and its audit trail untouched.
function reject(p,input,projects=[p]){
  const before=structuredClone(projects);
  assert.throws(()=>move(p,input,today,projects),error=>error.constructor===Error);
  assert.deepEqual(projects,before);
}

test('研发完成仍待工程接手，接手即完成落地，排期和开工不重写落地成果',()=>{
  const p=project();
  move(p,research,yesterday);
  reject(p,ready);
  move(p,delivery,yesterday);
  assert.equal(projectLifecycle(p),'active');
  for(const bad of [{note:'  '},{owners:[]}])reject(p,{...ready,...bad});
  move(p,ready,yesterday);
  assert.equal(stageKey(p),'ready');
  assert.equal(projectLifecycle(p),'active');
  assert.equal(p.scheduleStage.note,ready.note);
  for(const bad of [{note:'  '},{owners:[]},{owners:undefined},{link:''},{link:'/relative'}])reject(p,{...handoff,...bad});
  move(p,handoff,yesterday);
  assertHandedOff(p,'handoff');
  const receipt=structuredClone(p.scheduleHistory.at(-1));
  assert.equal(receipt.from,'ready');
  assert.equal(receipt.to,'handoff');
  assert.equal(receipt.outcome,'handedOff');
  assert.equal(receipt.note,handoff.note);
  assert.equal(receipt.link,link);
  assert.equal(receipt.actor,actor);
  assert.equal(receipt.owners,'小禾');
  move(p,plan);
  assert.equal(p.scheduleStage.startDate,tomorrow);
  assertHandedOff(p,'engineering');
  assert.deepEqual(p.scheduleHistory[3],receipt);
  assert.deepEqual(p.scheduleHistory.map(e=>e.to),['research','delivery','ready','handoff','engineering']);
});

test('接手保留已有研究结论和附件，另存交接证据，工程结束不重复结项',()=>{
  const result='已完成对照实验';
  const richText={result:'<p>已完成对照实验</p><a href="https://example.org/report">实验报告</a>'};
  const p={...project(),result,richText:structuredClone(richText)};
  move(p,ready,yesterday);
  move(p,handoff,yesterday);
  assertHandedOff(p,'handoff',yesterday,result);
  assert.equal(p.scheduleHistory.at(-1).note,handoff.note);
  move(p,notPlanned);
  assertHandedOff(p,'ended',yesterday,result);
  assert.deepEqual(p.richText,richText);
  assert.deepEqual(p.lifecycleHistory.map(e=>[e.to,e.date]),[['completed',yesterday]]);
  assert.equal(stageSince(p),today);
});

test('工程尚未接手时可退回研发补验，必须说明原因',()=>{
  const p=project();
  move(p,ready);
  reject(p,{...research,note:'  '});
  move(p,{...research,note:'补做对照实验'});
  assert.equal(stageKey(p),'research');
  assert.equal(p.scheduleHistory.at(-1).note,'补做对照实验');
  assert.equal(projectLifecycle(p),'active');
});

test('已接手待排期先按项目优先级，再按进入时间排序，工程中先看开工日',()=>{
  const a=waiting('a','P0',today),b=waiting('b','P0'),c=waiting('c','P1');
  const list=[waiting('d','长期'),waiting('e','P2'),c,a,b];
  assert.deepEqual(list.sort(compareStage).map(p=>p.id),['b','a','c','e','d']);
  move(a,plan);
  move(c,{...plan,startDate:today});
  assert.deepEqual([a,c].sort(compareStage).map(p=>p.id),['c','a']);
});

test('只有已接手待排期的更高优先级项目触发插队，普通备注不能替代原因',()=>{
  const p=waiting('a','P1'),higher=waiting('b','P0'),peer=waiting('c','P1');
  const pending=project('f','P0'),closed=waiting('g','P0');
  move(pending,ready);
  move(closed,notPlanned);
  const projects=[p,higher,peer,waiting('d','P2'),project('e','P0'),pending,closed,
    ...['frozen','completed','terminated'].map(lifecycle=>({...project(lifecycle,'P0'),lifecycle}))];
  assert.deepEqual(queueAhead(projects,p),[higher]);
  reject(p,{...plan,note:'普通备注',reason:'  '},projects);
  move(p,{...plan,reason:'  需配合联调窗口  '},today,projects);
  assertHandedOff(p,'engineering');
  assert.equal(p.scheduleHistory.at(-1).reason,'需配合联调窗口');
  assert.equal(stageKey(higher),'handoff');
  move(higher,plan,today,projects);
  assert.deepEqual(queueAhead(projects,peer),[]);
  move(peer,plan,today,projects);
});

test('旧优先级两侧的空格不影响排队与插队校验',()=>{
  const p=waiting('a','P1'),higher=waiting('b',' P0 '),projects=[p,higher];
  assert.deepEqual(queueAhead(projects,p),[higher]);
  reject(p,plan,projects);
  move(higher,plan,today,projects);
  assert.equal(stageKey(higher),'engineering');
});

test('首次归类可凭依据补录接手、排期或开工，三者都记录落地成果',()=>{
  const note='已有工程接手记录';
  for(const input of [handoff,plan,start]){
    const p=project();
    reject(p,{...input,note:'  '});
    reject(p,{...input,note,link:''});
    move(p,{...input,note});
    assertHandedOff(p,input.id,today,note);
    assert.equal(p.scheduleHistory[0].from,'inbox');
  }
});

test('归类后不能跳过研发交接、工程接手或排期，接手后不能直接退回研发',()=>{
  const p=project();
  for(const stage of [research,delivery,ready]){
    move(p,stage);
    if(stage!==ready)reject(p,handoff);
    for(const input of [plan,start])reject(p,{...input,note:'有材料'});
    reject(p,delivered);
  }
  move(p,handoff);
  const back={...research,note:'补做对照实验'};
  reject(p,back);
  reject(p,{...start,startDate:''});
  move(p,plan);
  move(p,{...start,note:'提前联调'});
  reject(p,back);
});

test('工程接手后可记录不投入，工程交付只能从工程中确认，均保留落地结论',()=>{
  for(const [path,end] of [[[],notPlanned],[[plan],notPlanned],[[start],notPlanned],[[start],delivered]]){
    const p=waiting('a','P1');
    for(const step of path)move(p,step);
    const from=stageKey(p);
    if(from!=='engineering')reject(p,delivered);
    reject(p,{...end,note:'  '});
    reject(p,{...end,outcome:'unknown'});
    move(p,end);
    assertHandedOff(p,'ended');
    assert.equal(p.scheduleStage.outcome,end.outcome);
    assert.equal(p.scheduleHistory.at(-1).from,from);
    assert.equal(p.scheduleHistory.at(-1).to,'ended');
    assert.equal(p.scheduleHistory.at(-1).note,end.note);
    assert.equal(p.scheduleHistory.at(-1).outcome,end.outcome);
    reject(p,plan);
  }
});

test('排期和开工必须有有效优先级、负责人、日期与工作项',()=>{
  for(const priority of ['','长期','P3','constructor','toString','__proto__']){
    reject(waiting('a',priority),plan);
    reject(project('a',priority),{...start,note:'开工记录'});
  }
  const p=waiting('a','P2');
  for(const bad of [{owners:[]},{owners:[{name:'  '}]},{startDate:'2026-04-31'},{startDate:''},{link:''}]){
    reject(p,{...plan,...bad});
  }
  move(p,plan);
  for(const bad of [{owners:[]},{startDate:'2026-04-31'},{link:'不是链接'}])reject(p,{...start,note:'改期',...bad});
  move(p,{...start,note:'提前联调'});
  assert.equal(stageKey(p),'engineering');
});

test('工作项只接受不含凭据的网页链接',()=>{
  assert.ok(validWorkLink(link));
  for(const url of ['javascript:void(0)','file:///task','/task','https://user:pass@work.example.org/',[link]]){
    assert.equal(validWorkLink(url),false);
  }
});

test('计划日期已过仍停在工程中，改期须说明原因，保留原进入日期和历史依据',()=>{
  const p=waiting('a','P1');
  move(p,{...plan,startDate:yesterday},yesterday);
  const firstPlan=structuredClone(p.scheduleHistory.at(-1));
  assert.equal(stageKey(p),'engineering');
  reject(p,plan);
  move(p,{...plan,owners:[{name:'小雨'}],link:link+'/new',note:'联调延期'});
  assert.equal(stageSince(p),yesterday);
  assert.equal(p.scheduleStage.startDate,tomorrow);
  assert.deepEqual(p.scheduleHistory[1],firstPlan);
  assert.equal(firstPlan.startDate,yesterday);
  assert.equal(firstPlan.link,link);
  assert.equal(firstPlan.owners,'小禾');
  const event=p.scheduleHistory.at(-1);
  assert.equal(event.from,'engineering');
  assert.equal(event.to,'engineering');
  assert.equal(event.date,today);
  assert.equal(event.actor,actor);
  assert.equal(event.priority,'P1');
  assert.equal(event.note,'联调延期');
  assert.equal(event.owners,'小雨');
  validateStage(p);
});

test('撤回排期须说明原因，回到已接手待排期，旧排期仅保留在历史记录中',()=>{
  const p=waiting('a','P1');
  move(p,plan);
  reject(p,{...handoff,note:''});
  move(p,{...handoff,note:'工程资源调整'});
  assertHandedOff(p,'handoff');
  assert.equal(p.scheduleStage.startDate,undefined);
  assert.equal(p.scheduleHistory.at(-2).link,link);
  assert.equal(p.scheduleHistory.at(-1).note,'工程资源调整');
});

test('纯研究可以单独结项，工程接手不能被直接结项代替',()=>{
  const p=project();
  assert.ok(finishOptions(p).includes('research'));
  move(p,research);
  assert.ok(finishOptions(p).includes('research'));
  assert.ok(!finishOptions(p).includes('handedOff'));
  for(const input of [delivery,ready,handoff,plan]){
    move(p,input);
    assert.deepEqual(finishOptions(p),[]);
  }
});

test('冻结、普通研究结项和终止投影到历史列，原阶段不丢失',()=>{
  const p=project();
  move(p,research,yesterday);
  for(const lifecycle of ['frozen','completed','terminated']){
    const frozen=lifecycle==='frozen',to=frozen?'frozen':'ended';
    const item={...structuredClone(p),lifecycle,[frozen?'frozenAt':'closedAt']:today};
    assert.equal(stageKey(item),to);
    assert.equal(stageSince(item),today);
    reject(item,ready);
    logStage(item,'research',{date:today,actor,note:'评审记录'});
    assert.equal(item.scheduleHistory.at(-1).to,to);
    validateStage(item);
    item.lifecycle='active';
    assert.equal(stageKey(item),'research');
    assert.deepEqual(item.scheduleStage,p.scheduleStage);
  }
  assert.equal(stageKey({closed:true}),'ended');
});

test('老项目不自动归类，负责人先取当前节点，再取项目，明确分配后以阶段为准',()=>{
  const p={...project(),assignees:[{name:'小青'}]};
  validateStage(p);
  assert.equal(stageKey(p),'inbox');
  assert.deepEqual(stageOwners(p),p.assignees);
  const node={id:'b',title:'联调准备',closesProject:false,assignees:[{name:'小米'}]};
  p.flow={currentId:'b',nodes:[{id:'a',title:'结项',closesProject:true},node]};
  assert.deepEqual(stageOwners(p),node.assignees);
  move(p,handoff);
  assert.deepEqual(stageOwners(p),owners);
  assert.equal(p.flow.currentId,'a');
  assert.deepEqual(p.flow.nodes[1].assignees,[{name:'小米'}]);
});

test('列改名与重排只改变展示，项目、流转规则和历史使用稳定 ID',()=>{
  const p=waiting('a','P1'),config=structuredClone(stages).reverse();
  config.find(s=>s.id==='handoff').name='等待工程安排';
  validateColumns(config);
  assert.equal(stageNames(config)[stageKey(p)],'等待工程安排');
  assert.deepEqual(Object.keys(stageNames(config)).filter(key=>stages.some(s=>s.id===key)),config.map(s=>s.id));
  reject(p,{...start,startDate:''});
  move(p,plan);
  assert.equal(p.scheduleHistory.at(-1).from,'handoff');
});

test('配置不可缺列、重复 ID、使用空名、重名或占用保留名称',()=>{
  validateColumns(undefined);
  assert.throws(()=>validateColumns(stages.slice(1)));
  for(const bad of [{id:stages[1].id},{id:'extra'},{name:'  '},{name:'字'.repeat(17)},
    {name:' '+stages[1].name},{name:stageNames().inbox},{name:stageNames().frozen}]){
    assert.throws(()=>validateColumns([{...stages[0],...bad},...stages.slice(1)]));
  }
});

test('读取时拒绝无效阶段、日期、负责人、工程信息和流转历史',()=>{
  const p=waiting('a','P2');
  assert.throws(()=>validateStage({...p,scheduleStage:{...p.scheduleStage,link:''}}));
  move(p,plan);
  validateStage(p);
  for(const bad of [{id:'unknown'},{since:'2026-02-29'},{owners:[]},{link:'/relative'},{startDate:''}]){
    assert.throws(()=>validateStage({...p,scheduleStage:{...p.scheduleStage,...bad}}));
  }
  for(const bad of [{from:'unknown'},{to:'unknown'},{date:'bad'},{note:42}]){
    assert.throws(()=>validateStage({...p,scheduleHistory:[{...p.scheduleHistory[0],...bad}]}));
  }
  move(p,notPlanned);
  assert.throws(()=>validateStage({...p,scheduleStage:{...p.scheduleStage,outcome:'unknown'}}));
});
