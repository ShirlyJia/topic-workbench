import {action,choices,esc,icon,picker,rank} from './ui.js';

// This example stays independent of the live board, its dates and future workflow rules.
const stages=[['base','基模研发'],['algo','算法研发'],['delivery','算法交付'],['engineering','工程进度']];
const projects=[
  {name:'长表格预测',stage:'base',owner:'许宁',day:'12/29',priority:'P1',note:'对比长表格评测结果',area:'基模关注',groups:['模型验证']},
  {name:'批量推理加速',stage:'algo',owner:'林舟',day:'12/30',priority:'P0',note:'提交性能评测报告',area:'算法关注',groups:['性能优化','模型验证']},
  {name:'特征推荐',stage:'algo',owner:'乔安',day:'12/31',priority:'P2',note:'整理候选特征',area:'算法关注',groups:['实验设计']},
  {name:'缺失值填补',stage:'delivery',owner:'林舟',day:'12/29',priority:'P1',note:'核对版本和复现说明',area:'产品关注',groups:['应用验证']},
  {name:'并行预测',stage:'engineering',owner:'江月',day:'12/30',priority:'P0',note:'工程开工',area:'产品关注',groups:['性能优化']}
];
const areas=['产品关注','算法关注','基模关注'];
const levels={P0:'核心任务受阻，无可行替代',P1:'效果不佳、耗时长或成本高',P2:'影响有限，有可行替代',长期:'跟进反馈，按需拆题'};
const directory=[...projects,
  {name:'多语言预测',owner:'许宁',day:'',priority:'长期',note:'收集需求反馈',area:'基模关注',groups:['应用验证']}
];
const byPriority=(a,b)=>a.priority.localeCompare(b.priority);
const empty='<p class="cl-none">没有匹配的项目</p>';
const row=p=>`<div class="cl-line"><b>${p.name}</b>${rank(p.priority)}<span>${p.owner}</span><span>${p.day}</span></div>`;
const card=p=>`<div class="cl-paper"><div class="cl-meta">${rank(p.priority)}<span>${p.day}</span></div>
  <b>${p.name}</b><p>${p.note}</p><small>${icon('user',13)}${p.owner}</small></div>`;

function board(rows){
  return `<div class="cl-lanes">${stages.map(([id,label])=>{
    const list=rows.filter(p=>p.stage===id);
    return `<section data-stage="${id}"><h4>${icon(id,14)}${label}<small>${list.length}</small></h4>
      ${id==='engineering'?'<div class="cl-engineer">工程中</div>':''}
      ${list.map(card).join('')}</section>`;
  }).join('')}</div>`;
}
function flow(rows,stage){
  const list=stage?rows.filter(p=>p.stage===stage):rows;
  const [base,algo,delivery,engineering]=stages.map(([id,label])=>
    `<button type="button" data-stage="${id}" data-cl-key="stage" data-cl-value="${id}" data-cl-toggle aria-pressed="${stage===id}">${icon(id,17)}${label}</button>`);
  const arrow=icon('arrow',16);
  return `<div class="cl-flow" role="group" aria-label="交付路线示例，选择流程阶段">
    <div>${base}${algo}</div>${arrow}<span>验收分流</span>${arrow}${delivery}${arrow}${engineering}
    </div><div class="cl-group"><h4>${stages.find(([id])=>id===stage)?.[1]||'全部项目'}<small>${list.length} 项</small></h4>
    ${list.map(row).join('')||empty}</div>`;
}
function calendar(rows,day){
  const days=['12/28','12/29','12/30','12/31','01/01','01/02','01/03'];
  return `<div class="cl-week" role="group" aria-label="选择日期">${days.map((date,i)=>
    `<button type="button" data-cl-key="day" data-cl-value="${date}" aria-pressed="${date===day}">
      周${'一二三四五六日'[i]}<b>${date}</b><span>${rows.filter(p=>p.day===date).map(()=>'<i></i>').join('')}</span></button>`).join('')}</div>
    <div class="cl-group"><h4>${day} 的项目节点</h4>${rows.filter(p=>p.day===day).map(p=>
      `<div class="cl-line"><b>${p.name}</b><span>${p.note}</span><span>${p.owner}</span></div>`).join('')||'<p class="cl-none">当天没有项目节点</p>'}</div>`;
}
function track({mode='board',stage='',day='12/30',owner=''}){
  const rows=projects.filter(p=>!owner||p.owner===owner).sort(byPriority);
  return `<div class="cl-toolbar">
    ${choices('mode',[['board','项目看板'],['map','流程图'],['calendar','日历']],mode,'切换进度视图')}
    ${picker('owner',[['','全部负责人'],...new Set(projects.map(p=>p.owner))],owner,'筛选负责人')}
    </div>${mode==='map'?flow(rows,stage):mode==='calendar'?calendar(rows,day):board(rows)}`;
}

function results({query='',priority='',group='',area=''}){
  const terms=query.trim().toLowerCase().split(/\s+/);
  const rows=directory.filter(p=>(!group||p.groups.includes(group))&&(!priority||p.priority===priority)
    &&terms.every(word=>[p.name,p.owner,p.note,...p.groups].join(' ').toLowerCase().includes(word)));
  const counts=areas.map(name=>[name,name+' '+rows.filter(p=>p.area===name).length]);
  const groups=areas.filter(name=>!area||name===area).map(name=>{
    const list=rows.filter(p=>p.area===name);
    return list.length?`<section class="cl-group"><h4>${name}<small>${list.length} 项</small></h4>${list.map(row).join('')}</section>`:'';
  });
  return choices('area',counts,area,'筛选关注区',{toggle:true})+
    (priority?`<p class="cl-rule">${rank(priority)}${levels[priority]}</p>`:'')+(groups.join('')||empty);
}
function lookup(state){
  const {query='',priority='',group=''}=state;
  return `<div class="cl-toolbar cl-find">
    <input type="search" autocomplete="off" aria-label="搜索示例项目" placeholder="搜索项目或负责人" data-cl-key="query" value="${esc(query)}">
    ${picker('group',[['','全部分组'],...new Set(directory.flatMap(p=>p.groups))],group,'筛选分组')}
    ${picker('priority',[['','全部优先级'],...Object.keys(levels)],priority,'筛选优先级')}
    </div><div class="cl-results" aria-live="polite">${results(state)}</div>`;
}

const handoffSteps=[
  ['待工程接手','算法交付人　林舟','已提交模型版本、评测报告和复现说明。工程核对材料后签收。','确认接手'],
  ['待排期','工程接手人　江月','已签收，按优先级等待排期。可以安排工程工作项和开工日期。','确认排期'],
  ['工程中','工程负责人　江月','已关联工作项 ENG-08，开工日为 12/30。完成复验后可确认交付。','确认交付'],
  ['工程已交付','工程负责人　江月','项目已从进度看板移出。研究成果与工程交付记录保留在「成果与历史」。','重新演示']
];
function handoff({step='0'}){
  const n=Number(step),[stage,owner,note,next]=handoffSteps[n];
  return `<div class="cl-steps">${handoffSteps.slice(0,3).map(([name],i)=>
    `<span class="${n>=i?'passed':''}"><i>${n>i?icon('check',15):i+1}</i>${name}</span>`).join(icon('arrow',18))}</div>
    <div class="cl-sheet"><div class="cl-meta">${rank('P0')} ${stage}</div><h4>批量推理加速</h4>
    <p>${owner}</p><p>${note}</p>
    <div class="cl-actions">${action('step',(n+1)%handoffSteps.length,next)}
    ${n===2?action('step','1','撤销排期','cl-secondary'):''}</div></div>`;
}

const records={
  completed:['研究完成','成果记录','已支持批量合并推理请求，压测通过后发布了新版本。','结束日期','成果与历史'],
  terminated:['研究终止','终止原因','不同批次的收益波动较大，未达到验收标准，终止这条路线。','终止日期','成果与历史'],
  frozen:['冻结','冻结原因','缺少高并发样本，等下一轮压测数据齐备后恢复。','冻结日期','项目看板 · 冻结、成果与历史']
};
function history({status='completed'}){
  const [name,title,text,date,where]=records[status];
  return `${choices('status',Object.entries(records).map(([k,[label]])=>[k,label]),status,'预览项目状态')}
    <div class="cl-sheet"><h4>批量推理加速</h4>
      <div class="cl-record" data-status="${status}"><strong>${title}</strong><p>${text}</p><small>${date}　<span class="cl-due">2026/12/28</span></small></div>
      <p>项目状态　${name}</p><p>查看位置　${where}</p>
    </div>`;
}

export const v2={
  version:'v2.0',date:'2026-12-28',revision:'3e38651caac33c48089f0742dc92a4bea1bfd6d0',
  changes:[
    {type:'新增',title:'跟踪进度',text:'项目看板取代行动看板。按阶段看项目，切到流程图看去向，切到日历看节点。',draw:track,
      hint:'筛选负责人「林舟」，切换三个视图查看同一批项目。'},
    {type:'重构',title:'查找项目',text:'项目列表成为独立入口。可组合筛选关键词、分组和优先级，同一关注区内的重复引用只显示一次。',draw:lookup,results,
      hint:'搜索「加速」，切换「性能优化」和「模型验证」两个分组。'},
    {type:'新增',title:'工程接手与排期',text:'算法交付后，单独跟踪待工程接手、待排期和工程中。撤销排期时保留签收记录。',draw:handoff,
      hint:'依次确认接手和排期，再试试撤销排期。'},
    {type:'重构',title:'成果与历史',text:'已结束项目移出看板。打开项目时，优先展示成果记录、终止原因或冻结原因。',draw:history,
      hint:'切换状态，对比详情最前面的内容和项目保留的位置。'},
    {type:'修复',title:'切换视图时的筛选',text:'流程图里选中的阶段只影响当前视图，切回项目看板仍能看到其他阶段。',draw:track,initial:{mode:'map',stage:'delivery'},
      hint:'已选中「算法交付」。切回项目看板，再回到流程图。'}
  ]
};
