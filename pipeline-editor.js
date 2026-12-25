import {moveOnBoard} from './board-move.js';
import {cardFlow} from './card-flow.js';
import {quickEditor,checkStart,startWarning} from './pipeline-quick-form.js';
import {inspect,targets,tracks,priorities,priorityForZone,canRetry,hasRetryLimit,reviewerOf,actionNames,launchLabel,laneNames,groupOf,stageFields,waitingBefore,transition} from './pipeline-model.js';
import {esc} from './stage-settings.js';
import {mapLabels} from './pipeline-map.js';
import {planDefaults,planDates,savedStandard,meaningful,references} from './pipeline-reuse.js';
import {todayDate} from './delivery-model.js';
import {stageOwners,transferred,validWorkLink} from './schedule-stages.js';
import {projectAssignees} from './project-assignee.js';
import {createChildRelation} from './child-projects.js';

const priorityOptions=Object.fromEntries(priorities.map(k=>[k,k]));
const empty='请选择';
const grid=(...parts)=>'<div class="form-grid">'+parts.join('')+'</div>';
const hint=t=>'<div class="pl-hint">'+esc(t)+'</div>';
const tick=(k,t)=>'<label class="check-field"><input type="checkbox" name="'+k+'" value="yes">'+t+'</label>';
function select(k,title,values,initial){
  return '<label class="form-field"><span>'+esc(title)+'</span><select name="'+k+'">'+Object.entries(values).map(([id,name])=>
    '<option value="'+esc(id)+'"'+(id===initial?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>';
}
const planned=['grade','plan','amend','next','retry'];
// An active placement is a suggestion for the first plan. Only a formal
// handover can switch a confirmed track, even if the card has been moved.
export function planIntent(r,config,intent={},projected){
  let track=r.confirmedTrack||intent.track;
  if(!track){
    const row=projected||cardFlow(r.p,config);
    if(row.manual)track={base:'foundation',algo:'algorithm'}[row.node];
  }
  return {...intent,track,fromIntake:r.main==='grade'};
}
function content(api,action,r,intent={}){
  const {p,info}=r,m=p.pipeline||{},s=p.scheduleStage||{},today=todayDate();
  const reviewer=reviewerOf(m);
  const person=(k,title=stageFields[k],v='')=>api.field(k,title,v,'text','autocomplete="off" data-pl-person list="pl-people" maxlength="80" placeholder="选择或输入姓名"');
  const text=(k,title=stageFields[k],v='',ph='')=>api.field(k,title,v,'text','maxlength="2000" placeholder="'+esc(ph)+'"');
  const note=(k,t,v='')=>api.area(k,t,v,2);
  const day=(k,t=stageFields[k],v='')=>api.field(k,t,v,'date');
  const choices=(field,items)=>{
    const available=items.filter(([v])=>v);
    if(!available.length)return '';
    const buttons=available.map(([v,label])=>'<button type="button" data-borrow="'+field+'" data-value="'+esc(v)+'" title="'+esc(label)+'">'+esc(label)+'</button>').join('');
    return '<div class="pl-references">'+(available.length>3?'<details><summary>从原卡选择 · '+available.length+'</summary>'+buttons+'</details>':'<span>引用</span>'+buttons)+'</div>';
  };
  const links=k=>choices(k,references(p,k).map(x=>[x.url,x.title]));
  const conclusions=()=>choices('finding',[[meaningful(p.result),'卡片结论'],[meaningful(r.plan?.note),'本轮计划备注']]);
  const priority=()=>select('priority','优先级',{'':empty,...priorityOptions},r.priority);
  const dates=planDates(r,action,today);
  const start=dates.existing?'':api.field('start','开始日期',dates.start,'date','max="'+esc(dates.askAlgorithm?today:r.algorithmStart||today)+'"');
  const contacts=()=>grid(person('algorithmOwner','算法交付人',info.algorithmOwner||(r.track==='algorithm'?m.owner||'':'')),person('contact','工程对接人',info.contact));
  const proof=()=>note('finding','可复核结论')+conclusions()+text('evidence','证据或报告链接')+links('evidence');
  const materials=()=>text('kit','交接材料链接',m.kit,'https://…')+links('kit')+day('replyBy','工程答复日',m.replyBy)+
      '<div class="pl-checks">'+tick('code','代码或模型版本')+tick('metrics','评测结果')+tick('repro','复现说明')+'</div>'+hint('材料齐备后提交，工程签收后才计入落地。');
  if(['register','split','extend'].includes(action)){
    return text('name',action==='split'?'子课题名称':'科学问题','','写清要解决的问题')+
      grid(person('owner','牵头人（可后补）',action==='split'?r.lead:''),select('priority','拟定优先级',{'':'待定',...priorityOptions,'长期':'长期'},''))+
      hint('新问题先登记。负责人和计划齐备后才能开研。');
  }
  if(planned.includes(action)){
    const {plans}=info,grade=action==='grade',retry=action==='retry';
    const choosePlan=plans.choose||plans.broken;
    const plan=r.plan,canChoose=!plans.linked&&(choosePlan||plans.open.length>0);
    const getLabel=n=>[meaningful(n.title)||'未命名计划',n.estimatedDate||'未定日期',n.focus?'重点':''].filter(Boolean).join(' · ');
    const selector=canChoose?select('planId','原卡交付计划',Object.fromEntries([
      ...(choosePlan?[['@choose','请选择本轮计划']]:[]),...plans.open.map(n=>[n.id,getLabel(n)]),['','另建一条计划']
    ]),plan?.id||'@choose'):'<input type="hidden" name="planId" value="'+esc(plan?.id)+'">';
    const values=planDefaults(r,action);
    const caseFields='<div class="pl-reused" hidden><div><strong>沿用原卡</strong><button type="button" data-change-card>修改</button></div><div data-reused></div><div data-goal></div></div>'+
      '<div class="pl-entry-fields">'+person('owner',grade?'牵头人':'研发负责人',values.owner)+priority()+
      text('round','当前轮次',values.round,'例如 2')+day('ddl','预计完成日期',values.ddl)+
      text('expect','本轮目标',values.expect,'希望交付什么结果')+'</div>'+
      '<div data-date-source hidden></div>'+
      text('reason',action==='amend'?'变更原因':'改期原因');
    const switcher=canChoose?
      '<details class="pl-switch" data-plan-picker '+(choosePlan?'open':'')+'><summary>'+(choosePlan?'选择本轮计划':'更换交付计划')+'</summary>'+selector+'</details>':selector;
    const entry=(plans.broken?hint('原计划已移除，请重新关联。'):'')+switcher+caseFields;
    if(grade)return entry;
    const fixedTrack=r.confirmedTrack||(r.phase==='research'&&m.track)||'';
    const preferred=intent.track||(action!=='plan'||r.draft||m.track?r.track:'');
    const route=fixedTrack?'<input name="track" type="hidden" value="'+esc(fixedTrack)+'">':
      select('track','研发方向',preferred?tracks:{'':empty,...tracks},preferred);
    const algorithmDay=dates.askAlgorithm?api.field('algorithmStart',dates.existing?'算法开始日期':'算法开始日期（选填）',
      dates.existing,'date','max="'+today+'" min="'+esc(dates.start)+'"'):'';
    const startFields='<div class="pl-entry-fields">'+route+start+
      (dates.existing&&algorithmDay?'<div data-algo>'+algorithmDay+'</div>':'')+'</div>'+
      (!dates.existing&&algorithmDay?'<details class="pl-switch" data-algo data-separate-start><summary>算法启动得更晚</summary>'+algorithmDay+'</details>':'')+
      (dates.askAlgorithm&&action==='plan'?startWarning+'<details class="pl-switch" data-algo><summary>已有研究结论</summary>'+text('historicalFinding','可复核的结论')+'</details>':'');
    const terms=grid(person('reviewer',intent.then==='submit'?'验收人':'验收人（可后补）',reviewer),select('dest','达标去向',targets,m.dest))+
      (retry&&m.standard?'<input name="standard" type="hidden" value="'+esc(m.standard)+'">'+hint('沿用原标准 · '+m.standard):text('standard','验收标准',savedStandard(m,action),'留空则按本轮目标验收'))+
      '<details class="pl-switch"><summary>补验与停止条件（选填）</summary>'+
      grid(api.field('limit','最多补验次数',String(m.limit??''),'number','min="0" max="999" step="1" placeholder="不限"'),text('stopRule','停止条件',m.stopRule||''))+'</details>';
    return entry+startFields+'<details class="pl-terms" '+(intent.then==='submit'&&!reviewer?'open':'')+'><summary>验收设置 · <span data-destination></span></summary>'+terms+'</details>'+
      (intent.then==='submit'?'<h4>提交验收</h4>'+proof()+hint('今天记为实际交付日。'):'' );
  }
  switch(action){
    case 'withdraw':return hint('撤回拟定去向，原项目信息和暂存记录保留。')+note('note','撤回原因');
    case 'pending':return text('pending','信息缺口',m.pending)+grid(person('supplier','补充人',m.supplier||r.lead),day('supplyDate','补齐日',m.supplyDate));
    case 'long':case 'updateLong':return person('trackOwner','方向负责人',m.trackOwner||r.lead)+note('note','研究方向或阶段进展',m.progress)+hint('长期方向可不设固定日期。能够独立得出结论的问题，另拆子课题。');
    case 'record':return hint('仅用于已有阶段草稿。按证据补录，不会直接签收或排期。')+grid(priority(),person('reviewer','原验收人',reviewer))+contacts()+note('finding','已验收结论')+conclusions()+text('evidence','验收凭据或报告')+links('evidence')+(intent.then==='prepare'?'<h4>提交交接</h4>'+materials():'');
    case 'submit':case 'publish':return hint((info.expect||'本轮成果')+' · '+(reviewer?'由 '+reviewer+' ':'')+'对照「'+m.standard+'」验收')+
      (reviewer?'':person('reviewer','验收人'))+proof()+
      hint(r.delivery?.kind==='delivered'?'沿用原交付记录 '+(r.delivery.completedAt||'')+'，本次只提交验收。':'今天记为实际交付日，验收人按约定核验。');
    case 'back':case 'scene':return hint(r.forced?'算法侧超过一个月仍无可复核结果，先移交基模研究，不等待复审。':'原卡移交，总研发起算日不变。')+
      grid(person('newOwner',action==='back'?'基模接手人':'算法验证人'),day('ddl','下次交付日',r.delivery?.kind!=='delivered'&&r.delivery?.date>=today?r.delivery.date:''))+start+note('note','移交材料、已做实验和未决问题')+choices('note',[[meaningful(r.plan?.note),'本轮计划备注']]);
    case 'review':return hint('复审起算日 '+(p.researchCycle?.startDate||p.scheduleStage?.since||'待确认')+' · 管理员、项目负责人和相关协作方参加。')+
      grid(person('lead','参会管理员',m.reviewLead),select('response','复审结果',{'':'请选择',resolved:'去向已确认',pending:'仍缺证据'},''))+
      note('note','复审结论、分工或待补证据')+'<div data-unresolved>'+grid(person('newOwner','跟进人',m.reviewOwner||r.lead),day('when','下次复审日',m.reviewDate))+'</div>';
    case 'verify':case 'resolve':{
      const options={pass:'达标 → '+(targets[m.dest]||'原定去向'),...(canRetry(m)?{retry:'未达标 → 安排补验'}:{}),freeze:'冻结',stop:'终止',...(action==='verify'?{dispute:'分歧未解 → 裁决'}:{})};
      return (m.question?hint('工程退回　'+m.question):'')+hint('验收人　'+m.reviewer+'　·　'+m.standard)+
        '<div class="pl-proof">'+esc(m.finding)+'<br>'+esc(m.evidence)+'</div>'+
        (m.used||hasRetryLimit(m)||m.stopRule?hint(['已补验 '+(m.used||0)+(hasRetryLimit(m)?' / '+m.limit:'')+' 次',m.stopRule].filter(Boolean).join('　·　')):'')+
        (action==='resolve'?hint('管理者与双方负责人共同裁决。原分歧　'+m.verdict)+person('lead','裁决人'):'')+
        select('decision','按原约定判定',{'':'选择验收结果',...options},intent.decision||'')+
        (m.dest==='transfer'?'<div data-conversion>'+contacts()+'</div>':'')+
        note('verdict',action==='resolve'?'裁决、证据与下一步分工':'判定依据或分歧')+
        '<div data-paused>'+text('restart','可核验的重启条件')+'</div>'+
        (['paper','product'].includes(m.dest)?'<div data-conversion>'+grid(person('writer',m.dest==='paper'?'主笔':'产品负责人'),day('writerDate'))+
        select('after','验证通过后',{finish:'研究结项',transfer:'交给工程'},'finish')+'</div>':'');
    }
    case 'prepare':return (m.feedback?hint('工程退回　'+m.feedback):'')+contacts()+
      (m.finding?'<div class="pl-proof">已验收 · '+esc(m.finding)+'</div>':note('finding','已验收的研发结论')+conclusions())+materials();
    case 'receive':return hint(m.algorithmOwner+' → '+m.contact+'　·　'+m.finding)+
      (validWorkLink(m.kit)?'<a class="pl-kit" href="'+esc(m.kit)+'" target="_blank" rel="noreferrer noopener">核对交接材料 ↗</a>':'')+person('newOwner','工程接手人',m.contact)+text('receipt','交接记录或工作项链接','','https://…')+links('receipt')+note('note','确认接手的依据')+tick('confirmed','工程方已明确签收，确认后落地侧结项，转入待排期');
    case 'missing':return note('note','缺件清单、补件人和期限');
    case 'retest':return grid(person('reviewer',m.standard&&m.finding&&m.evidence?'验收人':'验收人（可后补）',reviewer),person('owner','研发负责人',m.owner||m.algorithmOwner||r.lead))+note('note','复现偏差与补验要求')+hint('结论存疑时退回验收分流。存量项目缺少验收约定的，先补齐计划。');
    case 'schedule':case 'reschedule':{
      const ahead=waitingBefore(api.getState().projects,p);
      return grid(priority(),person('newOwner','工程负责人',r.lead))+text('work','工程工作项链接',s.id==='handoff'?info.work:s.link,'https://…')+links('work')+day('startDate','开工日',s.startDate||(!m.received?info.startDate:''))+
        (action==='reschedule'?note('note','排期调整原因'):(ahead.length?hint('队列中还有 '+ahead.length+' 个项目在前，越级需要留原因。'):'')+text('reason','越级排期或改优先级的原因'));
    }
    case 'cancel':case 'requeue':return note('note',action==='cancel'?'撤销本次排期的原因':'恢复投入的原因')+hint('回到待排期，保留原接手记录。');
    case 'ship':return note('note','交付版本和验收结果');
    case 'stop':return note('note','不开发或停止投入的原因')+hint('保留工程接手时的落地成果。');
    case 'logTest':return note('note','偏差、研究方补验人和复验记录')+hint('结论留在原卡。请由工程负责人同步到对应工作项。');
    case 'freeze':return note('note','冻结原因')+text('restart','重启条件')+hint('暂停排期，保留原阶段。月末复查重启条件。');
    case 'resume':return hint('重启条件　'+(p.stageRestart||'确认原结论和新安排'))+note('note','已满足的条件和后续安排');
    default:throw Error('没有可用的操作');
  }
}

function setupFields(root,state,api,r,action){
  const form=root.querySelector('.pl-form');
  const el=name=>form.querySelector('[name="'+name+'"]');
  const linked=form.querySelector('.pl-reused'),hiddenKeys=new Set(),edited=new Set();
  let chosen=r.plan,expanded=action==='amend'||!!r.priorityChange;
  function projectFields(reset=false){
    if(!linked)return;
    const selecting=el('planId').value==='@choose';
    const defaults=planDefaults(r,action,chosen);
    const known={...defaults,priority:r.priority};
    const ready=['owner','priority','round','ddl','expect'];
    const picker=form.querySelector('[data-plan-picker]');
    if(picker&&!selecting){
      picker.querySelector('summary').textContent=chosen?'更换交付计划':'另建计划 · 重新选择';
      if(reset)picker.open=false;
    }
    if(reset){
      for(const key of ready)if(!edited.has(key)&&key!=='priority')el(key).value=selecting?'':known[key]||'';
      hiddenKeys.clear();
      for(const key of ready)if(!edited.has(key)&&!selecting&&el(key).value)hiddenKeys.add(key);
      if(defaults.fromFlow||!chosen?.dateConfirmed)hiddenKeys.delete('ddl');
      if(!r.p.pipeline?.round&&defaults.round&&!['next','retry'].includes(action))hiddenKeys.delete('round');
      if(!chosen&&defaults.expect)hiddenKeys.delete('expect');
    }
    const level=el('priority').value;
    const use=k=>hiddenKeys.has(k)&&!expanded&&(k!=='round'||level==='P1');
    const carried=[use('owner')&&el('owner').value,use('priority')&&level,
      use('round')&&'第 '+el('round').value+' 轮',use('ddl')&&el('ddl').value].filter(Boolean);
    linked.hidden=!carried.length&&!use('expect');
    linked.querySelector('strong').textContent=chosen?.focus?'沿用原卡 · 重点计划':'沿用原卡';
    linked.querySelector('[data-reused]').textContent=carried.join('　·　');
    linked.querySelector('[data-goal]').textContent=use('expect')?el('expect').value:'';
    for(const key of ready)el(key).closest('label').hidden=selecting||use(key)||(key==='round'&&level!=='P1');
    const reason=action==='amend'||!!chosen?.dateConfirmed&&chosen.estimatedDate!==el('ddl').value;
    el('reason').closest('label').hidden=!reason;el('reason').disabled=!reason;
    const hint=form.querySelector('[data-date-source]');
    let note='';
    if(!selecting&&!reason){
      if(chosen?.estimatedDate&&!chosen.dateConfirmed)note='沿用原计划预计日，提交后确认交期';
      else if(defaults.fromFlow)note='已带入当前节点日期，提交后确认交期';
      else if(chosen?.targetDate&&!chosen.estimatedDate)note='原卡期望日 '+chosen.targetDate+'，请另确认交期';
      else if(!chosen&&r.info.plans.open.length)note='本次将新增交付计划';
    }
    hint.hidden=!note;hint.textContent=note;
    if(chosen?.targetDate&&!chosen.estimatedDate){
      const btn=document.createElement('button');btn.type='button';btn.textContent='采用期望日';
      btn.onclick=()=>{el('ddl').value=chosen.targetDate;edited.add('ddl');hint.hidden=true};
      hint.append(btn);
    }
  }
  projectFields(true);
  form.querySelector('[data-change-card]')?.addEventListener('click',()=>{
    expanded=true;refresh();
  });
  form.addEventListener('click',e=>{
    const ref=e.target.closest('[data-borrow]');
    if(!ref)return;
    const input=el(ref.dataset.borrow);
    if(input.value.trim()&&input.value!==ref.dataset.value){
      const confirm=ref.closest('.pl-references');
      if(!ref.hasAttribute('data-replace')){
        confirm.querySelectorAll('[data-replace]').forEach(b=>{b.textContent=b.dataset.initial;b.removeAttribute('data-replace')});
        ref.dataset.initial=ref.textContent;ref.dataset.replace='yes';ref.textContent='确认替换';return;
      }
      ref.textContent=ref.dataset.initial;ref.removeAttribute('data-replace');
    }
    input.value=ref.dataset.value;input.dispatchEvent(new Event('input',{bubbles:true}));
    input.focus();
  });
  form.addEventListener('input',e=>{
    const error=document.getElementById('editorError');if(error)error.hidden=true;
    if(e.target.name&&e.target.name!=='planId')edited.add(e.target.name);
    if(['start','algorithmStart'].includes(e.target.name))checkStart(form);
  });
  form.addEventListener('change',e=>{
    if(e.target===el('planId')){
      chosen=r.info.plans.open.find(n=>n.id===el('planId').value)||null;
      projectFields(true);
    }
  });
  function refresh(){
    projectFields();
    const level=el('priority')?.value,decision=el('decision')?.value;
    const bind=(attr,value)=>form.querySelectorAll('[data-'+attr+']').forEach(n=>n.hidden=!value);
    bind('unresolved',el('response')?.value==='pending');
    bind('paused',decision==='freeze');bind('conversion',decision==='pass');bind('algo',el('track')?.value==='algorithm');
    const algo=el('algorithmStart');
    if(algo){
      algo.disabled=el('track').value!=='algorithm';
      if(el('start'))algo.min=el('start').value;
      checkStart(form);
    }
    const destination=form.querySelector('[data-destination]');
    if(destination)destination.textContent=targets[el('dest').value]||'';
    const path=form.querySelector('.pl-path');
    if(path){
      const {action}=path.dataset;
      const dest={withdraw:'立项定级',plan:tracks[el('track')?.value]||'选择研发路径',next:'确认研发计划',retry:'确认研发计划',grade:level?mapLabels[level.toLowerCase()]:'确定优先级',
        submit:'验收分流',publish:'验收分流',freeze:'冻结',back:'基模研发',scene:'算法研发',prepare:'待工程接手',missing:'算法交付',retest:'验收分流',
        receive:'工程确认接手 · 待排期',pending:'待定',schedule:'工程中',cancel:'待排期',requeue:'待排期',stop:'已结束',ship:'已结束',
        verify:el('decision')?.selectedOptions[0]?.textContent.split(' → ').pop(),long:'长期跟踪'};
      const next=action==='retest'&&!(r.p.pipeline?.standard&&r.p.pipeline?.finding&&r.p.pipeline?.evidence)?'继续研发 · 安排补验':
        dest[path.dataset.then||(action==='resolve'?'verify':action)];
      path.hidden=next===path.dataset.current;
      path.textContent=next?path.dataset.current+'　 → 　'+next:path.dataset.current;
    }
  }
  form.addEventListener('change',refresh);refresh();
  setupPeople(form,state,api,r);
}

function setupPeople(form,state,api,r){
  const known=[...new Set([...r.people,...state.projects.flatMap(p=>[...projectAssignees(p),...stageOwners(p)].map(x=>x.name))])];
  const names=form.querySelector('datalist');
  const fill=list=>names.innerHTML=[...new Set(list)].map(n=>'<option value="'+esc(n)+'"></option>').join('');
  fill(known);
  let timer,request;
  form.addEventListener('input',event=>{
    if(!event.target.matches('[data-pl-person]')||!api.lookup)return;
    clearTimeout(timer);request?.abort();
    const q=event.target.value.trim();if(!q)return fill(known);
    timer=setTimeout(async()=>{
      if(!form.isConnected)return;
      const ac=request=new AbortController();
      try{
        const result=await api.lookup(q,ac.signal);
        if(form.isConnected&&!ac.signal.aborted)fill([...known,...(result.people||[]).map(o=>o.name)]);
      }catch{ /* manual input and local suggestions remain available */ }
    },320);
  });
}

export function createPipelineEditor(api){
  return function open(pid,wanted='',onSaved,priorityChange='',intent={}){
    if(!api.canMaintain()||!api.flush())return;
    const state=api.getState(),p=pid?state.projects.find(x=>x.id===pid):api.newProject();
    if(!p)return;
    // Board positioning never runs the formal decision editor.
    if(pid&&intent.zone){
      const project=structuredClone(p);
      const title=moveOnBoard(cardFlow(project,state.scheduleStages),intent.zone,api.actor());
      if(!title)return;
      const ok=api.update(()=>{
        const index=state.projects.indexOf(p);
        if(index<0||!api.canMaintain())throw Error('项目或权限已更新');
        state.projects[index]=project;
      },'',{rollbackOnSaveFailure:true});
      if(ok){
        onSaved?.(project,false);
        api.showUndo?.(priorityForZone(intent.zone)?'已调整为 '+title:['watch','unwatch'].includes(intent.zone)?title:'已移至'+title);
      }
      return ok;
    }
    const r=inspect(p,state.scheduleStages);
    if(priorities.includes(priorityChange)&&r.priority!==priorityChange){
      r.priority=priorityChange;r.priorityChange=true;
    }
    if(pid&&wanted&&![r.main,...r.more].includes(wanted)){
      api.notify?.(r.forced?'算法超月无结果，必须转回基模':'项目阶段已变化，请重新选择流转操作');return;
    }
    const action=!pid?'register':wanted||r.main;
    if(intent.then&&!((action==='plan'&&intent.then==='submit')||(action==='record'&&intent.then==='prepare')))return;
    if(action==='archive')return api.openProject(pid);
    if(action==='plan')intent=planIntent(r,state.scheduleStages,intent);
    const creating=['register','split','extend'].includes(action);
    const signature=(board,item)=>JSON.stringify([board.scheduleStages,item]);
    const before=signature(state,p);
    const launchTitle=p.pipeline?.step==='work'?'补充研发计划':intent.fromIntake?launchLabel:'确认开研';
    const title=intent.then?intent.label:action==='plan'?launchTitle:r.main===action&&action!=='prepare'?r.action:actionNames[action];
    const heading=pid?'<div class="pl-source">'+esc(p.name)+'</div><div class="pl-path" data-current="'+esc(mapLabels[r.node])+'" data-action="'+action+'" data-then="'+esc(intent.then)+'"></div>':'';
    const previous=p.scheduleDraft;
    const history=previous?[previous.note,previous.reason,previous.link].filter(Boolean).join(' · '):'';
    function ensureCurrent(){
      const current=api.getState();
      if(!api.canMaintain())throw Error('需要维护权限');
      const old=pid?current.projects.find(o=>o.id===pid):p;
      if(!old||signature(current,old)!==before)throw Error('项目已有更新，请重新打开卡片确认');
      return current;
    }
    function commit(values,immediate=false){
      const current=ensureCurrent(),old=current.projects.find(o=>o.id===pid);
      const now=new Date().toISOString();
      let result=transition(current,old,action,values,api.actor(),now);
      if(intent.then){
        // Validate each leg on detached copies, then save once with one undo.
        const interim={...current,projects:current.projects.map(x=>x===old?result.project:x),deliveryEvents:result.deliveryEvents};
        result=transition(interim,result.project,intent.then,values,api.actor(),now);
      }
      const after=inspect(result.project,current.scheduleStages);
      const ok=api.update(()=>{
        current.projects[current.projects.indexOf(old)]=result.project;
        current.deliveryEvents=result.deliveryEvents;
        if(!transferred(old)&&transferred(result.project))api.showResult(result.project);
      },title+' · '+laneNames[groupOf(after)],{rollbackOnSaveFailure:true});
      if(ok&&typeof onSaved==='function')onSaved(result.project,false);
      if(ok&&immediate)api.showUndo?.('已流转至'+after.label);
      return ok;
    }
    if(!creating&&!priorityChange){
      const quick=quickEditor({api,state,r,intent:{...intent,action},ensureCurrent,commit,setupPeople,full});
      if(quick)return;
    }
    full();
    function full(prefill){
      api.editor(title,'<div class="pl-form">'+heading+(history?hint('原暂存记录　'+history):'')+content(api,action,r,intent)+'<datalist id="pl-people"></datalist></div>',form=>{
        const current=ensureCurrent();
        const values=Object.fromEntries([...form.entries()].map(([k,v])=>[k,String(v).trim()]));
        if(planned.includes(action)&&values.planId==='@choose'){
          document.querySelector('#editorFields [data-plan-picker]')?.setAttribute('open','');
          throw Error('请选择本轮交付计划或明确另建');
        }
        if(planned.includes(action)&&action!=='grade'){
          if(!values.standard)values.standard=values.expect;
          if(values.track==='algorithm'&&values.start&&!values.algorithmStart)values.algorithmStart=values.start;
        }
        if(creating){
          if(values.priority==='长期'&&!values.owner)throw Error('请指定方向负责人');
          if(!values.name)throw Error('请填写科学问题');
          if(values.name.length>180)throw Error('项目名称请控制在 180 字内');
          const record=pid?api.newProject():p;record.name=values.name;
          if(values.owner)record.assignees=[{name:values.owner}];
          record.pipeline={proposed:values.priority||''};
          if(values.priority==='长期'){record.priority='长期';record.kind='direction'}
          const ok=api.update(()=>{
            api.insertProject(record);
            if(pid)current.relations.push(createChildRelation(current,pid,record.id,{id:'relation-'+crypto.randomUUID(),context:actionNames[action]}));
          },'已登记问题',{rollbackOnSaveFailure:true});
          if(ok&&typeof onSaved==='function')onSaved(record,true);
          return ok;
        }
        return commit(values);
      },title);
      setupFields(document.getElementById('editorFields'),state,api,r,action);
      document.getElementById('editorFields').scrollTop=0;
      if(prefill){
        const form=document.querySelector('#editorFields .pl-form');
        form.querySelector('[data-change-card]')?.click();
        for(const key of ['planId',...Object.keys(prefill).filter(k=>k!=='planId')]){
          const control=form.querySelector('[name="'+key+'"]');
          if(!control||control.type==='hidden'||prefill[key]===undefined)continue;
          if(key==='standard'&&planned.includes(action))continue;
          if(key==='algorithmStart'&&prefill.start&&prefill.algorithmStart===prefill.start)continue;
          if(key==='algorithmStart'&&prefill.algorithmStart)control.closest('[data-separate-start]')?.setAttribute('open','');
          if(control.type==='checkbox')control.checked=prefill[key]===true;
          else control.value=key==='planId'&&prefill[key]==='@new'?'':String(prefill[key]);
          control.dispatchEvent(new Event('change',{bubbles:true}));
        }
      }
    }
  };
}
