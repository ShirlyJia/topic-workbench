import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect,inNode,groupOf,lanes,nextMonth,transition,pipelineSort} from '../pipeline-model.js';
import {mapLabels,mapMarkup,mapRoutes,diagramMarkup} from '../pipeline-map.js';
import {projectSchedule} from '../schedule-model.js';
import {stages,placeDraft,transferred,validateStage} from '../schedule-stages.js';
import {createPersistence} from '../persistence.js';

const config=[{id:'custom-base',phase:'research',name:'基模研发'},...stages];
const d='2026-11-23',one='2026-12-23',over='2026-12-24',due='2026-12-30';
const grade={priority:'P1',owner:'研发甲',round:'2',ddl:due,expect:'提交版本与评测'};
const plan={...grade,start:d,algorithmStart:d,track:'algorithm',standard:'与固定基线对比',reviewer:'评审',
  limit:'1',stopRule:'补验后仍未达标',dest:'transfer'};
const result={finding:'未提升，已定位原因',evidence:'报告及复现记录'};
const pass={decision:'pass',verdict:'对照条件一致',algorithmOwner:'算法甲',contact:'工程乙'};
const kit={algorithmOwner:'算法甲',contact:'工程乙',kit:'https://example.org/kit',replyBy:due,code:true,metrics:true,repro:true,...result};
const receipt={newOwner:kit.contact,confirmed:true,receipt:'https://example.org/sign',note:'版本和交接材料已确认'};
const build={priority:'P1',work:'https://example.org/1',newOwner:'工程丙',startDate:one};
const store=createPersistence();
const fresh=(id='a')=>({id,name:'科学问题',tagIds:[],materials:[],planNodes:[],closed:false,createdAt:'2026-10-10'});
const read=(p,day=d)=>inspect(p,config,day);
function go(p,action,values,date=d,others=[]){
  const state={scheduleStages:config,projects:[p,...others],deliveryEvents:[]};
  const before=structuredClone(p);
  const {project,deliveryEvents}=transition(state,p,action,values,'管理员',date+'T01:00:00Z');
  assert.deepEqual(p,before);
  validateStage(project,config);
  store.validate({schemaVersion:2,scheduleStages:config,projects:[project],deliveryEvents,
    frames:[],relations:[],tags:[],instances:[],view:{x:0,y:0,z:1}});
  const r=read(project,date);
  assert.ok(inNode(r,r.node),r.node);
  assert.ok(mapLabels[r.node]);
  assert.ok([...lanes.map(l=>l[0]),'frozen','ended','long'].includes(groupOf(r)));
  return project;
}
function started(values={},id='a'){
  const p=go(fresh(id),'grade',{...grade,...values});
  return go(p,'plan',{...plan,...values,planId:p.pipeline.planId});
}
const submitted=(values={})=>go(started(values),'submit',result);
const ready=()=>go(go(submitted(),'verify',pass),'prepare',kit);
const signed=()=>go(ready(),'receive',receipt);
test('全图按阶段聚合，横竖版分图均能以键盘访问全部 21 个流转目标',()=>{
  assert.equal(lanes.length,6);
  const ids=svg=>[...svg.matchAll(/data-pl-node="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(ids(mapMarkup),['entry','plan-rd','base','algo','choose','package','accept','engineering','done','long','watch','pause']);
  assert.equal(Object.keys(mapLabels).length,21);
  for(const compact of [false,true]){
    const unique=new Set();
    for(const [name,view] of Object.entries(mapRoutes)){
      const svg=diagramMarkup(name,compact),keys=ids(svg);
      assert.deepEqual(keys,view.nodes);
      assert.equal(new Set(keys).size,keys.length);
      assert.equal((svg.match(/data-pl-node="[^"]+"[^>]*tabindex="0"/g)||[]).length,keys.length);
      assert.equal((svg.match(/class="pl-count"/g)||[]).length,keys.length);
      assert.doesNotMatch(svg,/undefined|NaN| rx=|\dQ\d/);
      for(const [,,,,caption] of view.boxes||[]){
        if(name!=='foundation'||compact)assert.ok(svg.includes('>'+caption+'</text>'));
      }
      assert.doesNotMatch(svg,/class="pm-sub"[^>]*>\d+<\/text>/);
      if(name==='all'||name==='foundation'){
        assert.match(svg,/确认研发计划/);
        assert.match(svg,/管理员跟踪/);
      }
      if(name==='all')assert.match(svg,/无结果.*转回基模/);
      if(name==='foundation'){
        assert.doesNotMatch(svg,/场景明确|转算法|超过 1 个月|无结果转回基模|算法超 1 个月/);
        const [forward,back]=compact?['M234 217H306','M306 250H234']:['M398 118V270','M561 270V118'];
        for(const [path,kind] of [[forward,'main'],[back,'return']]){
          assert.match(svg,new RegExp(`d="${path}"[^>]*marker-end="url\\(#pm-${kind}\\)"`));
        }
      }
      keys.forEach(k=>unique.add(k));
    }
    assert.deepEqual(unique,new Set(Object.keys(mapLabels)));
    assert.equal(ids(diagramMarkup('all',compact)).length,12);
  }
  assert.equal(read(fresh()).node,'source');
  assert.equal(read(go(fresh(),'pending',{pending:'待补证据',supplier:'补充人',supplyDate:one})).node,'pending');
  assert.equal(read(go(fresh(),'long',{trackOwner:'方向负责人',note:'独立课题另拆'})).node,'long');
});
test('横竖版分图的接续箭头均定位到同名节点，结束节点不跨图',()=>{
  const expected={
    all:{},rank:{'plan-rd':'foundation'},foundation:{choose:'routes'},
    routes:{continue:'foundation',package:'engine'},engine:{choose:'routes'}
  };
  for(const compact of [false,true])for(const [view,links] of Object.entries(expected)){
    const svg=diagramMarkup(view,compact);
    const arrows=[...svg.matchAll(/<g class="pm-jump" data-pl-jump="([^"]+)" data-pl-anchor="([^"]+)"([^>]*)>/g)];
    assert.deepEqual(arrows.map(([,target,key])=>[key,target]),Object.entries(links));
    for(const [,target,key,attrs] of arrows){
      assert.ok(mapRoutes[view].nodes.includes(key));
      assert.ok(mapRoutes[target].nodes.includes(key));
      assert.match(attrs,/role="button" tabindex="0"/);
      assert.ok(attrs.includes(mapRoutes[target].title));
    }
  }
});
test('各级正式定级和开研都要求负责人、日期和目标，轮次选填',()=>{
  assert.throws(()=>go(fresh(),'receive',receipt),/不能/);
  for(const priority of ['P0','P1','P2']){
    for(const action of ['grade','plan']){
      for(const field of ['expect','ddl','owner'])
        assert.throws(()=>go(fresh(),action,{...plan,priority,[field]:''}),/填写/);
      for(const round of ['0','-1','1.5','第2轮','10000'])
        assert.throws(()=>go(fresh(),action,{...plan,priority,round}),/正整数/);
    }
    const p=started({priority,round:''});
    assert.ok(inNode(read(p),priority.toLowerCase()));assert.equal(p.planNodes.length,1);
    assert.equal(read(p).main,'submit');assert.equal(p.pipeline.round,'');
    assert.equal(projectSchedule([p],d,config)[0].events[0].date,due);
    p.planNodes[0].title='开始';
    assert.ok(read(p).missing.includes('本轮目标'));assert.equal(read(p).main,'plan');
    delete p.pipeline;
    assert.ok(!read(p).missing.includes('本轮目标'));
  }
});
test('正式改级保留已记录轮次，明确下一轮必须递增',()=>{
  const original=go(fresh(),'grade',grade);
  const p=go(original,'plan',{...plan,priority:'P0',round:undefined,dest:'next'});
  assert.equal(p.pipeline.round,'2');
  const a=go(p,'amend',{...plan,priority:'P2',round:'',reason:'调整优先级',dest:'next'});
  assert.equal(a.pipeline.round,'2');
  const queued=go(go(a,'submit',result),'verify',pass);
  for(const priority of ['P0','P1','P2']){
    assert.throws(()=>go(queued,'next',{...plan,priority,round:'2'}),/大于上一轮/);
    assert.equal(go(queued,'next',{...plan,priority,round:undefined}).pipeline.round,'3');
  }
});
test('正式开研时合并定级与约定，复用原卡并阻止跳过验收',()=>{
  for(const track of ['foundation','algorithm']){
    const p=fresh();
    p.planNodes=[{id:'same',title:grade.expect,estimatedDate:due,owner:grade.owner,dateConfirmed:true}];
    const a=go(p,'plan',{...plan,track});
    assert.equal(a.pipeline.track,track);
    assert.equal(a.pipeline.planId,'same');assert.equal(a.planNodes.length,1);
    assert.equal(a.assignees[0].name,grade.owner);assert.equal(a.priority,'P1');
    for(const action of ['verify','prepare','receive','record'])assert.throws(()=>go(a,action,pass),/不能/);
  }
});
test('基模、算法开研前约定验收标准与去向',()=>{
  for(const track of ['foundation','algorithm'])for(const k of ['standard','dest']){
    assert.throws(()=>started({track,[k]:''}),/填写|选择/);
  }
});
test('开研可暂缺验收人，提交验收须有明确人选，改期与补验沿用已有验收人',()=>{
  for(const track of ['foundation','algorithm']){
    const p=started({track,reviewer:''});
    assert.equal(read(p).main,'submit');
    assert.ok(!p.pipeline.reviewer);
    assert.doesNotMatch(p.scheduleHistory.at(-1).note,/undefined| 验收/);
    for(const reviewer of [undefined,'','待定','甲、乙'])
      assert.throws(()=>go(p,'submit',{...result,reviewer}),/验收人|人员/);
    assert.throws(()=>go(p,'verify',pass),/不能/);
    const v=go(p,'submit',{...result,reviewer:'评审乙'});
    assert.equal(read(v).lead,'评审乙');
    const queued=go(v,'verify',{decision:'retry',verdict:'补验'});
    const w=go(queued,'retry',{...plan,track,reviewer:''});
    assert.equal(w.pipeline.reviewer,'评审乙');
    const a=go(w,'amend',{...plan,track,reviewer:undefined,reason:'更新计划'});
    assert.equal(a.pipeline.reviewer,'评审乙');
    assert.equal(read(go(a,'submit',result)).lead,'评审乙');
  }
});
test('算法超过一个自然月且无结果，唯一动作是原卡转基模，改期不能重置时钟',()=>{
  assert.equal(nextMonth('2028-01-31'),'2028-02-29');
  assert.equal(nextMonth('2026-01-31'),'2026-02-28');
  const a=started(),p=go(a,'amend',{...plan,ddl:'2027-01-05',reason:'资源调整',algorithmStart:one},one);
  assert.equal(p.pipeline.algorithmStart,d);assert.equal(read(p,one).forced,false);
  const r=read(p,over);assert.equal(r.main,'back');assert.deepEqual(r.more,[]);
  assert.ok(r.review&&r.forced);
  for(const k of ['submit','freeze','amend','next','review'])assert.throws(()=>go(p,k,{},over),/必须转回/);
  assert.throws(()=>go(p,'back',{note:'原因',ddl:due},over),/接手人/);
  const base=go(p,'back',{newOwner:'基模乙',note:'保留失败实验，复核预训练',ddl:due},over);
  assert.equal(read(base,over).node,'base');assert.equal(base.scheduleStage.column,'custom-base');
  assert.equal(base.researchCycle.startDate,d);assert.equal(base.planNodes[0].owner,'基模乙');
  assert.equal(base.id,p.id);assert.equal(transferred(base),false);
  const next=go(base,'scene',{newOwner:'算法甲',note:'可用版本',ddl:due},over);
  assert.equal(next.pipeline.algorithmStart,over);assert.equal(next.researchCycle.startDate,d);
});
test('已有可复核负结果不触发算法强退。总周期复审同时覆盖基模和算法',()=>{
  const p=submitted(),b=started({track:'foundation'});
  assert.equal(read(p,over).forced,false);assert.equal(read(p,over).main,'verify');
  for(const x of [p,b])assert.ok(read(x,over).review&&inNode(read(x,over),'watch'));
  const v={lead:'管理员',note:'缺证据',response:'pending',newOwner:'甲',when:due};
  const follow=go(b,'review',v,over);
  assert.ok(read(follow,over).review);assert.equal(read(follow,over).main,'submit');
  assert.ok(projectSchedule([follow],over,config)[0].events.some(x=>x.label==='复审'));
  assert.equal(read(go(follow,'review',{...v,response:'resolved'},over),over).review,false);
});
test('存量算法以已确认阶段进入日计时，改路径、改期、事后提验都不能绕过回流',()=>{
  const old={...fresh(),priority:'P1',researchCycle:{startDate:d},scheduleStage:{
    id:'research',since:d,note:'历史研究说明',owners:[{name:'甲'},{name:'乙'}]}};
  assert.equal(read(old,one).algorithmStart,d);
  assert.equal(read(old,one).forced,false);
  assert.throws(()=>go(old,'plan',{...plan,track:'foundation'},one),/转交/);
  const kept=go(old,'plan',{...plan,algorithmStart:one},one);
  assert.equal(kept.pipeline.algorithmStart,d);
  for(const p of [old,kept]){
    assert.equal(read(p,over).main,'back');
    for(const action of ['plan','submit','verify','amend','freeze','review'])
      assert.throws(()=>go(p,action,{...plan,...result,track:'foundation'},over),/必须转回/);
  }
  const handed=go(old,'back',{newOwner:'基模乙',ddl:due,note:'转交复核'},over);
  assert.deepEqual(handed.scheduleHistory.at(-1).initialStage,old.scheduleStage);
  assert.equal(read(handed,over).node,'base');
  assert.equal(read({...old,result:'没有结果'},over).forced,true);
  assert.equal(read({...old,result:'统计无显著差异'},over).forced,false);
  assert.equal(read({...old,scheduleStage:{...old.scheduleStage,column:'custom-base'}},over).forced,false);
  const custom=[...config,{id:'custom-other',phase:'research',name:'专题研究'}];
  assert.equal(inspect({...old,scheduleStage:{...old.scheduleStage,column:'custom-other'}},custom,over).forced,false);
});
test('算法草稿确认历史起始日后即时判定超月，不允许跟随提交验收越过回流',()=>{
  const draft=fresh();
  placeDraft(draft,{id:'research',owners:[{name:'研发甲'}]},{config,date:d});
  assert.equal(read(draft,over).forced,false);
  const confirmed=go(draft,'plan',plan,over);
  assert.equal(read(confirmed,over).forced,true);
  assert.throws(()=>go(confirmed,'submit',result,over),/必须转回/);
  assert.throws(()=>go(draft,'plan',{...plan,historicalFinding:'暂无结果'},over),/可复核/);
  assert.equal(read(go(draft,'plan',{...plan,historicalFinding:'测试未提升，已定位原因'},over),over).main,'submit');
});
test('P1 补验及下一轮使用新计划，保留历史实际交付日和总研发周期，既往结果不豁免新轮',()=>{
  for(const action of ['retry','next']){
    const submittedCard=submitted({dest:action==='next'?'next':'transfer'});
    const decision=action==='next'?pass:{decision:'retry',verdict:'需补验'};
    const queued=go(submittedCard,'verify',decision,one);
    const round=action==='next'?'3':'2';
    const work=go(queued,action,{...plan,round},one);
    assert.equal(work.pipeline.round,round);
    assert.equal(work.pipeline.algorithmStart,one);assert.equal(work.researchCycle.startDate,d);
    assert.deepEqual(work.planNodes[0],submittedCard.planNodes[0]);
    assert.notEqual(work.pipeline.planId,submittedCard.pipeline.planId);
    assert.equal(read(work,'2027-01-23').forced,false);
    assert.equal(read(work,'2027-01-24').forced,true);
  }
});
test('未约定上限时可以继续补验，明确设为零则不可补验',()=>{
  const retry={decision:'retry',verdict:'补齐对照实验'};
  const open={...plan,limit:'',stopRule:''};
  let p=submitted(open);
  for(let n=1;n<=2;n++){
    p=go(p,'verify',retry);
    assert.equal(p.pipeline.used,n);
    assert.equal(p.pipeline.limit,undefined);
    assert.equal(p.pipeline.stopRule,undefined);
    p=go(go(p,'retry',open),'submit',result);
  }
  const none=submitted({limit:'0',stopRule:''});
  assert.throws(()=>go(none,'verify',retry),/上限/);
});
test('旧卡的空白补验上限与未设置一致，退回研发保留验收人',()=>{
  const v=submitted();v.pipeline.limit='';
  const r=go(v,'verify',{decision:'retry',verdict:'补充对照'});
  assert.equal(go(r,'retry',{...plan,limit:''}).pipeline.limit,undefined);
  const draft=fresh();placeDraft(draft,{id:'delivery',owners:[{name:'研发甲'}]},{config,date:d});
  const prev={...result,priority:'P1',reviewer:'验收人',algorithmOwner:'算法甲',contact:'工程乙'};
  assert.throws(()=>go(draft,'record',{...prev,reviewer:'甲、乙'}),/验收人/);
  const old=go(draft,'record',prev);
  const data={note:'疑点',owner:'算法甲'};
  assert.equal(go(old,'retest',data).pipeline.reviewer,'验收人');
  assert.equal(go(old,'retest',{...data,reviewer:'验收乙'}).pipeline.reviewer,'验收乙');
});
test('按约定补验，到限不得再续。分歧由管理者裁决',()=>{
  const r=go(submitted(),'verify',{decision:'retry',verdict:'待补验'});
  assert.equal(read(r).node,'continue');
  assert.throws(()=>go(r,'retry',{...plan,standard:'放宽标准'}),/沿用/);
  const retry=go(go(r,'retry',plan),'submit',result);
  assert.throws(()=>go(retry,'verify',{decision:'retry',verdict:'再试'}),/上限/);
  const dispute=go(retry,'verify',{decision:'dispute',verdict:'有分歧'});
  assert.equal(read(dispute).node,'exception');
  assert.throws(()=>go(dispute,'resolve',pass),/管理者/);
  assert.equal(read(go(dispute,'resolve',{...pass,lead:'管理者'})).node,'package');
});
test('交接要求两方人员、三项材料和签收凭据，退补与退验分别回到正确节点',()=>{
  const p=go(submitted(),'verify',pass);
  for(const missing of ['algorithmOwner','contact','code','metrics','repro','kit','replyBy','finding'])
    assert.throws(()=>go(p,'prepare',{...kit,[missing]:''}),/填写|确认/);
  assert.throws(()=>go(p,'prepare',{...kit,contact:kit.algorithmOwner}),/分别/);
  assert.throws(()=>go(p,'receive',receipt),/不能/);
  const a=go(p,'prepare',kit);assert.equal(transferred(a),false);
  assert.equal(read(go(a,'missing',{note:'缺件'})).node,'package');
  assert.equal(read(go(a,'retest',{note:'疑点',owner:'甲',reviewer:'乙'})).node,'choose');
  for(const k of ['confirmed','receipt','newOwner','note'])assert.throws(()=>go(a,'receive',{...receipt,[k]:''}),/填写|签收/);
});
test('验收、裁决、核实原结论均在进入算法交付时确认不同的两人，交接只需补未有的信息',()=>{
  const draft=fresh();placeDraft(draft,{id:'delivery',owners:[{name:'算法甲'}]},{config,date:d});
  const task=submitted(),dispute=go(task,'verify',{decision:'dispute',verdict:'验收口径有分歧'});
  for(const [card,action,fields] of [[task,'verify',pass],[dispute,'resolve',{...pass,lead:'管理者'}],
    [draft,'record',{...result,priority:'P1',reviewer:'验收人',algorithmOwner:'算法甲',contact:'工程乙'}]]){
    for(const name of ['algorithmOwner','contact']){
      assert.throws(()=>go(card,action,{...fields,[name]:''}),/填写/);
    }
    assert.throws(()=>go(card,action,{...fields,contact:'算 法甲'}),/分别/);
    const prepared=go(card,action,fields);
    assert.equal(read(prepared).node,'package');
    assert.deepEqual(prepared.scheduleStage.owners.map(o=>o.name),['算法甲','工程乙']);
    const {algorithmOwner,contact,...materials}=kit;
    const accepted=go(prepared,'prepare',materials);
    assert.equal(accepted.pipeline.algorithmOwner,algorithmOwner);assert.equal(accepted.pipeline.contact,contact);
    assert.equal(read(accepted).main,'receive');assert.equal(transferred(accepted),false);
  }
});
test('签收只计一次，越级和同级插队需原因，停投或恢复不重写成果',()=>{
  const a=signed(),older=structuredClone(a);older.id='b';older.scheduleStage.since='2026-11-22';
  assert.ok(transferred(a));assert.ok(inNode(read(a),'handoff'));
  for(const level of ['P1','P0']){
    older.priority=level;
    assert.ok(pipelineSort(read(older),read(a))<0);
    assert.throws(()=>go(a,'schedule',build,one,[older]),/越级/);
  }
  const b=go(a,'schedule',{...build,reason:'紧急交付'},one,[older]);
  const queue=go(b,'cancel',{note:'取消'},one),stop=go(queue,'stop',{note:'不开发'},one);
  assert.equal(read(stop).node,'done');
  const again=go(stop,'requeue',{note:'恢复'},over);
  for(const p of [b,queue,stop,again]){
    assert.equal(p.closedAt,a.closedAt);assert.equal(p.result,a.result);
    assert.equal(p.scheduleHistory.filter(e=>e.outcome==='handedOff').length,1);
  }
});
test('论文与产品在成果交回后再次验收，纯研究完成或终止不计工程落地',()=>{
  for(const dest of ['paper','product']){
    const p=go(submitted({dest}),'verify',{...pass,writer:'成果负责人',writerDate:one,after:'finish'});
    assert.equal(read(p).node,'explore');
    const v=go(p,'publish',result,one);
    assert.equal(read(v).node,'choose');
    const done=go(v,'verify',pass,one);assert.equal(read(done).node,'done');assert.equal(transferred(done),false);
  }
});
test('旧看板草稿保留拟去向和人员，无时间证据不推断超期，不自动认定已接手',()=>{
  for(const id of ['custom-base','research','delivery','ready','handoff','engineering']){
    const p=fresh();placeDraft(p,{id,owners:[{name:'原负责人'}]},{config,date:d});
    const previous=JSON.stringify(p),r=read(p,over);
    assert.equal(groupOf(r),['custom-base','research'].includes(id)?'research':id==='delivery'?'package':id==='ready'?'accept':'engineering');
    assert.ok(r.draft&&!r.forced&&!transferred(p));
    assert.ok(inNode(r,r.node)&&!inNode(r,'handoff'));
    const reverted=go(p,'withdraw',{note:'原归类存疑'},over);
    assert.equal(groupOf(read(reverted,over)),'inbox');assert.deepEqual(reverted.scheduleHistory.at(-1).initialDraft,p.scheduleDraft);
    assert.ok(r.label.includes(config.find(s=>s.id===id).name));
    assert.equal(JSON.stringify(p),previous);
    assert.throws(()=>go(p,'receive',receipt,over),/不能/);
  }
});

test('横竖版全图及各分图都有进出箭头，拆出的子课题回立项，验收冻结重启到下一轮',()=>{
  const branches={
    all:[['entry','long','entry'],['active','watch','active'],['active','pause','active']],
    rank:[['entry','long','entry']],
    foundation:[['active','watch','active']],
    routes:[['choose','pause','continue']]
  };
  for(const compact of [true,false]){
    for(const [view,paths] of Object.entries(branches)){
      const svg=diagramMarkup(view,compact);
      const arrows=Array.from(svg.matchAll(/<path [^>]*data-from="([^"]+)" data-to="([^"]+)" marker-end="url\(#pm-(main|return)\)"/g),m=>m.slice(1));
      for(const [from,key,to] of paths){
        if(view==='foundation')assert.match(svg,/class="pm-frame"/);
        for(const step of [[from,key,'main'],[key,to,'return']]){
          assert.ok(arrows.some(edge=>edge.every((v,i)=>v===step[i])),view+' '+step.join(' '));
        }
      }
    }
  }
});

test('普通冻结恢复原研发方向，验收暂缓后重启下一轮，未决争议仍回裁决',()=>{
  const resume=card=>go(go(card,'freeze',{note:'暂缓',restart:'数据到齐'}),'resume',{note:'已到齐'});
  for(const track of ['algorithm','foundation']){
    const card=started({track});
    assert.equal(read(resume(card)).node,read(card).node);
  }
  const paused=go(submitted(),'verify',{decision:'freeze',verdict:'暂缓',restart:'准备完毕'});
  const continued=read(go(paused,'resume',{note:'已准备完毕'}));
  assert.equal(continued.node,'continue');assert.equal(continued.main,'next');
  const disputed=go(submitted(),'verify',{decision:'dispute',verdict:'待裁决'});
  assert.equal(read(resume(disputed)).node,'exception');
});

test('全图从立项开始，三个管理分支在交付主线下方，短箭头与各自节点相接',()=>{
  for(const compact of [false,true]){
    const svg=diagramMarkup('all',compact);
    assert.doesNotMatch(svg,/class="pm-frame"/);
    assert.match(svg,compact?/dr-mobile-lane/:/dr-lane/);
    assert.equal((svg.match(/class="dr-port"/g)||[]).length,compact?6:10);
    assert.match(svg,/data-from="algo" data-to="base" marker-end="url\(#pm-return\)"/);
    assert.match(svg,/data-from="accept" data-to="package" marker-end="url\(#pm-return\)"/);
    assert.match(svg,/data-from="choose" data-to="plan-rd" marker-end="url\(#pm-return\)"/);
    const bounds=new Map([...svg.matchAll(/data-pl-node="([^"]+)"[^>]+translate\((\d+) (\d+)\)"[^>]*>\s*<rect width="(\d+)" height="(\d+)"/g)]
      .map(([,key,x,y,w,h])=>[key,{x:+x,y:+y,right:+x + +w,bottom:+y + +h}]));
    assert.equal(bounds.size,12);
    const end=Math.max(...['package','accept','engineering','done'].map(k=>bounds.get(k).bottom));
    for(const k of ['watch','pause','long']){
      const box=bounds.get(k);
      assert.ok(box.y>end);
      const edges=[...svg.matchAll(/d="M(\d+) (\d+)H(\d+)" data-from="([^"]+)" data-to="([^"]+)"/g)];
      const incoming=edges.find(m=>m[5]===k),outgoing=edges.find(m=>m[4]===k);
      assert.equal(+incoming[3],box.x);
      assert.equal(+outgoing[1],compact?box.right:box.x);
      assert.ok(+incoming[1]<box.x);
      assert.ok(compact?+outgoing[3]>box.right:+outgoing[3]<box.x);
      for(const edge of [incoming,outgoing])assert.ok(+edge[2]>box.y&&+edge[2]<box.bottom);
    }
  }
});

test('全图以泳道呈现立项、研发和交付，待办不作为独立阶段',()=>{
  for(const compact of [true,false]){
    const svg=diagramMarkup('all',compact);
    const queues=Array.from(svg.matchAll(/data-pl-node="([^"]+)" data-counter="queue"/g),m=>m[1]);
    assert.deepEqual(queues,['plan-rd','watch']);
    assert.equal((svg.match(/data-counter="stage"/g)||[]).length,10);
    assert.match(svg,/data-when="base algo choose"/);
    assert.match(svg,/签收前由算法方跟进/);
    assert.match(svg,/算法交付人 ＋ 工程对接人/);
    assert.doesNotMatch(svg,/dr-road|dr-mobile-road/);
  }
  for(const detail of ['P0','P1','P2','超 1 个月无结果','签收后由工程方负责','月末复查重启条件'])
    assert.ok(mapMarkup.includes(detail),detail);
});
