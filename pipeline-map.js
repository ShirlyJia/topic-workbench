import {drawOverview,overviewNodes} from './map-overview.js';
import {priorityRules,priorityLabel} from './project-priorities.js';

// Node keys also identify drop targets and the original card history.
// Cross-view links point to the same node in another diagram, never a move target.
export const mapLabels={
  source:'科学问题',entry:'立项定级',pending:'待定',long:'长期跟踪',
  p2:priorityLabel('P2'),p1:priorityLabel('P1'),p0:priorityLabel('P0'),'plan-rd':'确认研发计划',
  watch:'管理员跟踪',base:'基模研发',algo:'算法研发',choose:'验收分流',
  continue:'继续研发',pause:'冻结',exception:'争议裁决',explore:'论文或产品验证',
  done:'已结束',package:'算法交付',accept:'待工程接手',handoff:'待排期',engineering:'工程跟踪'
};
// The overview combines waiting and work. The handover detail and the
// board point to the individual stages, so use their precise titles there.
export const stepLabels={...mapLabels,engineering:'工程中'};
const details={
  source:'提出人用原卡说明待验证问题，相关记录留在同一张卡。',
  entry:'先明确产品服务谁、用户要完成什么任务。按任务受阻程度、影响范围和替代办法定级，再确认负责人、目标和日期。',
  pending:'记录缺什么、谁补充、何时补齐，再回到立项定级。',
  long:priorityRules.长期.detail,
  p0:priorityRules.P0.detail,p1:priorityRules.P1.detail,p2:priorityRules.P2.detail,
  'plan-rd':'沿用原卡信息，缺什么补什么。默认按本轮目标验收。',
  base:'基模负责人提交版本与评测。有可用版本可转算法验证，纯研究可直接提验。',
  algo:'算法负责人提交实验与结论。算法研发超过一个月仍无结果，须转回基模研究。',
  watch:'逾期首个工作日追交，在研超 1 个月每周复审。手动跟踪可随时取消。',
  choose:'验收人收到证据即按约定核验，结论写回原卡。有争议时开会裁决。',
  continue:'原负责人按约定安排补验或下一轮，复核优先级和交付日期。',
  exception:'验收有分歧时，管理者与双方负责人开会裁决，记录结论并执行。',
  explore:'明确成果负责人、交付物及日期，交回验收。',
  pause:'月末复查。满足条件后恢复原阶段，验收中暂缓的项目重启下一轮，争议未决则回裁决。',
  done:'完成留结论，终止留原因。已签收项目可恢复排期，衍生问题另立项。',
  package:'算法交付人和工程对接人核对代码或模型版本、评测与复现说明，约定答复日。',
  accept:'签收前由算法方跟进。工程核对版本和证据，缺件退回算法，有复现疑点退回核验。',
  handoff:'工程接手人凭签收记录计入落地，同一项目只计一次。排期需工作项与开工日。',
  engineering:'工程负责人确认工作项和开工日，跟进复验与交付。撤销排期保留签收记录。'
};
export const nodeDetail=key=>details[key]||'';
const wire=(d,kind='main')=>({d,kind});
const tag=(x,y,text,kind='')=>({x,y,text,kind});
// Keep the same endpoints in the overview and the expanded views.
const branch=(from,to,d,back=false)=>({...wire(d,back?'return':'main'),from,to});
// Plan confirmation and administrator tracking are work queues. A card
// can be in either queue while retaining its stage on the board.
export const queueKeys=['plan-rd','watch'];
const overview={title:'全图',nodes:overviewNodes};
// [key, x, y, width, short instruction, optional height]
const rank={
  title:'定级排期',columns:['inbox','long'],
  links:{'plan-rd':'foundation'},
  boxes:[
    ['source',14,118,166,'目标用户与任务'],['entry',221,118,175,'按需求影响定级'],
    ['p0',461,12,235,'优先保障核心任务'],['p1',461,118,235,'按影响排期，验证改进'],
    ['p2',461,224,235,'先小范围验证收益'],['plan-rd',729,118,221,'负责人 · 目标 · 日期'],
    ['pending',14,391,188,'补充人 · 补齐日期'],['long',461,391,235,'跟进人记录反馈与进展']
  ],
  wires:[
    wire('M180 157H221'),wire('M396 157H461'),wire('M428 157V51H461'),wire('M428 157V263H461'),
    wire('M696 51H711V157H729'),wire('M696 157H711','join'),wire('M696 263H711V157','join'),
    wire('M258 196V281H74V391'),wire('M147 391V320H304V196','return'),
    branch('entry','long','M381 196V412H461'),branch('long','entry','M461 450H328V196',true)
  ],
  tags:[tag(153,269,'资料不足'),tag(218,345,'补齐再定级','back'),tag(420,401,'持续关注'),tag(395,472,'拆题立项','back')]
};
const foundation={
  title:'基模与算法',columns:['base','algo','research'],size:[960,554],
  links:{choose:'routes'},
  frame:{d:'M6 16H665V382H6Z',x:82,y:16,label:'研发阶段'},
  boxes:[
    ['plan-rd',24,125,234,'负责人 · 交期 · 验收',128],['base',363,32,232,'验证模型能力与边界',86],
    ['algo',363,270,232,'验证场景与效果',86],['choose',714,125,232,'结论 · 证据 · 验收人',128],
    ['watch',24,459,495,'逾期追交 · 超月复审',84],['continue',714,395,232,'补验或进入下一轮',108]
  ],
  wires:[
    wire('M258 189H304V75H363'),wire('M304 189V313H363'),
    wire('M595 75H655V189H714'),wire('M595 313H655V189','join'),
    wire('M398 118V270'),wire('M561 270V118','return'),
    wire('M830 253V395','return'),wire('M714 428H279V295H210V253','return'),
    branch('active','watch','M79 382V459'),branch('watch','active','M208 459V382',true)
  ],
  tags:[
    tag(694,175,'提交'),tag(882,320,'未达标','back'),tag(490,415,'更新原计划','back'),
    tag(79,420,'逾期 / 超月','inline'),tag(208,420,'结清留原阶段','inline')]
};
const routes={
  title:'验收分流',columns:['verify'],
  links:{package:'engine',continue:'foundation'},
  boxes:[
    ['choose',23,199,194,'按约定核对证据'],['exception',23,27,194,'仅分歧时开会'],
    ['continue',23,394,194,'补验 / 下一轮'],
    ['package',392,26,216,'算法 + 工程'],['explore',392,199,216,'成果再验收'],
    ['done',740,26,198,'研究结项 / 终止'],['pause',392,394,216,'记录重启条件']
  ],
  wires:[
    wire('M120 199V105','return'),wire('M120 277V394','return'),
    wire('M217 238H392'),wire('M305 238V65H392'),wire('M305 149H839V104'),
    branch('choose','pause','M305 238V411H392'),branch('pause','continue','M392 455H217',true),
    wire('M500 277V331H195V277','return'),
    wire('M217 65H305','join')
  ],
  tags:[tag(153,160,'争议','back'),tag(78,349,'再验证','back'),tag(259,224,'按约定'),tag(350,53,'落地'),
    tag(461,137,'无需工程交接'),tag(350,399,'暂缓'),tag(305,478,'重启下一轮','back'),tag(368,320,'提交成果','back')]
};
const engine={
  title:'工程交接',columns:['package','accept','engineering'],
  links:{choose:'routes'},
  boxes:[
    ['package',15,130,205,'算法交付人 + 工程对接人'],['accept',286,130,193,'核对版本与材料'],
    ['handoff',552,130,175,'签收凭据'],['engineering',778,130,168,'工作项 · 开工日'],
    ['choose',15,376,205,'复现疑点 · 重新核验'],['done',778,376,168,'工程交付']
  ],
  wires:[
    wire('M220 169H286'),wire('M479 169H552'),wire('M727 169H778'),
    wire('M382 130V51H117V130','return'),wire('M862 130V51H639V130','return'),
    wire('M383 208V415H220','return'),wire('M117 208V376','return'),
    wire('M862 208V376'),wire('M778 415H639V208','return')
  ],
  tags:[tag(250,39,'缺件退回算法','back'),tag(750,39,'撤销排期','back'),tag(253,155,'提交'),tag(515,155,'签收'),
    tag(752,155,'排期'),tag(234,302,'复现有疑点，退回核验','back'),tag(899,299,'交付'),tag(710,403,'恢复排期','back')]
};
export const mapRoutes={all:overview,rank,foundation,routes,engine};
for(const route of Object.values(mapRoutes))if(route.boxes)route.nodes=route.boxes.map(([key])=>key);

// The portrait layout uses the same keys, text, counts and actions as the wide view.
const portrait={
  rank:{
    at:{source:[10,42],entry:[306,42],long:[10,193],p0:[306,193],p1:[306,326],p2:[306,459],
      pending:[10,459],'plan-rd':[306,592]},
    wires:[wire('M234 81H306'),wire('M418 120V169H271V498H306'),
      wire('M271 232H306'),wire('M271 365H306'),
      branch('entry','long','M271 232H234'),branch('long','entry','M122 193V144H348V120',true),
      wire('M271 498H234'),wire('M530 232H537V570H418V592'),wire('M530 365H537','join'),
      wire('M530 498H537','join'),wire('M69 459V395H4V14H464V42','return')],
    tags:[tag(248,144,'拆题立项','inline'),tag(214,181,'持续关注'),tag(187,442,'待补资料'),tag(99,385,'补齐再定级','back')]
  },
  foundation:{
    frame:{d:'M4 15H532V494H4Z',x:82,y:15,label:'研发阶段'},
    at:{'plan-rd':[158,32],base:[10,196],algo:[306,196],choose:[158,392],continue:[306,578],watch:[10,578]},
    wires:[wire('M270 110V150H122V196'),wire('M270 150H418V196'),
      wire('M234 217H306'),wire('M306 250H234','return'),
      wire('M122 274V349H270V392'),wire('M418 274V349H270','join'),
      wire('M270 470V530H418V578','return'),wire('M530 617H537V71H382','return'),
      branch('active','watch','M60 494V578'),branch('watch','active','M185 578V494',true)],
    tags:[tag(313,378,'提交'),
      tag(335,517,'补验或下一轮','back'),tag(449,59,'更新计划','back'),
      tag(60,536,'逾期 / 超月','inline'),tag(185,536,'结清留原阶段','inline')]
  },
  routes:{
    at:{exception:[10,44],choose:[306,44],continue:[10,212],package:[306,212],explore:[306,383],
      pause:[10,554],done:[306,554]},
    wires:[wire('M306 83H234','return'),wire('M122 122V167H418V212'),
      wire('M418 122V167H271V593H306'),wire('M271 251H234'),wire('M271 422H306'),
      branch('choose','pause','M271 593H234'),branch('pause','continue','M122 554V290',true),
      wire('M530 422H537V83H530','return')],
    tags:[tag(269,69,'分歧','back'),tag(353,155,'按约定分流'),tag(426,364,'交回验收','back'),
      tag(122,423,'重启下一轮','inline'),tag(235,537,'暂缓')]
  },
  engine:{
    at:{package:[10,87],accept:[306,87],choose:[10,302],handoff:[306,302],engineering:[306,522],done:[10,522]},
    wires:[wire('M234 126H306'),wire('M418 87V35H122V87','return'),
      wire('M418 165V302'),wire('M122 165V302','return'),wire('M306 145H270V341H234','return'),
      wire('M364 380V522'),wire('M474 522V380','return'),wire('M306 561H234'),
      wire('M122 522V452H328V380','return')],
    tags:[tag(270,24,'缺件退回','back'),tag(459,234,'签收'),tag(189,243,'复现疑点','back'),tag(181,440,'恢复排期','back'),
      tag(419,451,'撤销排期','back'),tag(270,550,'交付')]
  }
};
const note=(x,y,value,cls='pm-sub')=>`<text class="${cls}" x="${x}" y="${y}">${value}</text>`;
function count(x,y){
  return `<g class="pl-count" transform="translate(${x} ${y})"><text x="31" y="18" text-anchor="end">0</text></g>`;
}
function titleRow(key,w,y){
  return note(16,y+7,stepLabels[key],'pm-title')+count(w-46,y-12);
}
function researchBody(key,w,h){
  if(key==='watch'){
    return titleRow(key,193,31)+note(17,65,'跨阶段跟进')+
      `<path class="pm-divider" d="M194 0V${h}"/>`+
      note(212,37,'承诺日后首个工作日追交')+
      note(212,64,'在研超 1 个月，纳入周会复审');
  }
  const lines={
    'plan-rd':['负责人 · 交付日 · 方向','验收标准 · 达标去向'],
    choose:['验收人核对结论与证据','达标后按约定分流'],
    continue:['补验或进入下一轮','确定责任人和日期']
  }[key];
  if(lines)return titleRow(key,w,29)+lines.map((text,i)=>note(15,68+i*26,text)).join('');
  return titleRow(key,w,28)+note(16,66,key==='base'?'基模负责人 · 版本与评测':'算法负责人 · 场景验证');
}
function jumpButton(view,target,key,x,y){
  const tabs=Object.keys(mapRoutes);
  const back=tabs.indexOf(target)<tabs.indexOf(view);
  const title=mapRoutes[target].title;
  const label=`前往「${title}」分图`+(title===mapLabels[key]?'':' · '+mapLabels[key]);
  return `<g class="pm-jump" data-pl-jump="${target}" data-pl-anchor="${key}" role="button" tabindex="0" aria-label="${label}" transform="translate(${x} ${y})">
    <title>${label}</title>
    <rect x="-21" y="-22" width="42" height="44" fill="transparent"/>
    <circle r="13"/>
    <path d="M-6.5 0H6.5M1 -5.5L6.5 0 1 5.5" transform="scale(${back?-1:1} 1)"/>
  </g>`;
}
function box([key,x,y,w,caption,height=78],view,compact){
  const target=mapRoutes[view].links?.[key];
  const wideResearch=view==='foundation'&&!compact;
  const titleWidth=target?w-29:w;
  const body=wideResearch?researchBody(key,titleWidth,height):
    titleRow(key,titleWidth,25)+note(16,63,caption);
  // Keep the arrow outside the node's button so selecting and navigating are independent.
  const jump=target?jumpButton(view,target,key,x+w-21,y+(wideResearch?29:25)):'';
  return `<g id="pipe-${key}" class="item" data-pl-node="${key}" data-counter="${queueKeys.includes(key)?'queue':'stage'}" role="button" tabindex="0" transform="translate(${x} ${y})">
    <rect width="${w}" height="${height}"/>
    <g pointer-events="none">${body}</g></g>${jump}`;
}
function label({x,y,text,kind},main){
  if((!main&&kind!=='inline')||kind==='warn')return `<text class="pm-tag ${kind}" x="${x}" y="${y}" text-anchor="middle">${text}</text>`;
  const width=text.length*16+10;
  return `<g class="pm-label ${kind}" transform="translate(${x} ${y})">
    <rect x="${-width/2}" y="-12" width="${width}" height="24"/>
    <text class="pm-tag ${kind}" y="5" text-anchor="middle">${text}</text></g>`;
}
export function diagramMarkup(view='all',compact=false){
  if(view==='all')return drawOverview(compact,mapLabels,queueKeys);
  const {title,boxes}=mapRoutes[view],layout=compact?portrait[view]:mapRoutes[view];
  const {wires,tags,at,frame,divider,size=compact?[540,696]:[960,518]}=layout;
  const visible=compact?boxes.map(([key,,,,caption])=>{
    const [x,y,w=224,h=78]=at[key];
    return [key,x,y,w,caption,h];
  }):boxes;
  return `<svg xmlns="http://www.w3.org/2000/svg" role="group" aria-label="项目流转 · ${title}" viewBox="0 0 ${size.join(' ')}">
    <defs>${['main','return','active'].map(kind=>`<marker id="pm-${kind}" viewBox="0 0 8 8" refX="7.6" refY="4" markerWidth="6.4" markerHeight="6.4" orient="auto"><path class="pm-${kind}" d="M0 0 8 4 0 8Z"/></marker>`).join('')}</defs>
    ${divider?`<path d="${divider}" class="pm-divider"/>`:''}
    ${frame?`<g class="pm-frame" pointer-events="none"><path d="${frame.d}"/>${label(tag(frame.x,frame.y,frame.label,'scope'),true)}</g>`:''}
    <g class="pm-links" pointer-events="none">${wires.map(({d,kind,from,to})=>`<path class="pm-${kind}" d="${d}" ${from?`data-from="${from}" data-to="${to}"`:''} ${kind==='join'?'':`marker-end="url(#pm-${kind})"`}/>`).join('')}</g>
    ${tags.map(t=>label(t,false)).join('')}
    ${visible.map(b=>box(b,view,compact)).join('')}
  </svg>`;
}
export const mapMarkup=diagramMarkup();
