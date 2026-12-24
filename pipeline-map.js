// Node keys also identify drop targets and the original card history.
// Each view has its own geometry. Only the visible nodes are keyboard targets.
export const mapLabels={
  source:'科学问题',entry:'立项定级',pending:'待定',long:'长期跟踪',
  p2:'P2 探索验证',p1:'P1 逐轮改进',p0:'P0 近期交付','plan-rd':'确认研发计划',
  watch:'重点跟踪',base:'基模研发',algo:'算法研发',choose:'验收分流',
  continue:'继续研发',pause:'冻结',exception:'争议裁决',explore:'论文或产品验证',
  done:'已结束',package:'算法交付',accept:'待工程接手',handoff:'待排期',engineering:'工程跟踪'
};
const details={
  source:'提出人用原卡说明待验证问题，相关记录留在同一张卡。',
  entry:'指定负责人。P0 定截止日和预期结果，P1 定轮次和每轮截止日，P2 定计划日期。',
  pending:'记录缺什么、谁补充、何时补齐，再回到立项定级。',
  long:'方向负责人按进展更新，无固定交期。拆出独立课题后再立项。',
  p0:'负责人、截止日期、预期结果。',p1:'负责人、轮次、截止日期。',p2:'负责人、计划日期。',
  'plan-rd':'确认负责人、交付日与研发方向，约定验收标准和去向。变更时更新原计划。',
  base:'基模负责人提交版本与评测。有可用版本可转算法验证，纯研究可直接提验。',
  algo:'算法负责人提交实验与结论。算法研发超过一个月仍无结果，须转回基模研究。',
  watch:'逾期后首个工作日追交。基模或算法在研总周期超一个月，纳入周会复审。',
  choose:'验收人收到证据即按约定核验，结论写回原卡。有争议时开会裁决。',
  continue:'原负责人按约定安排补验或下一轮，复核优先级和交付日期。',
  exception:'验收有分歧时，管理者与双方负责人开会裁决，记录结论并执行。',
  explore:'明确成果负责人、交付物及日期，提交成果后再验收。',
  pause:'记录冻结原因和重启条件，月末复查。恢复时沿用原卡。',
  done:'完成留结论，终止留原因。已签收项目可恢复排期，衍生问题另立项。',
  package:'算法交付人和工程对接人核对代码或模型版本、评测与复现说明，约定答复日。',
  accept:'签收前由算法方跟进。工程核对版本和证据，缺件退回算法，有复现疑点退回核验。',
  handoff:'工程接手人凭签收记录计入落地，同一项目只计一次。排期需工作项与开工日。',
  engineering:'工程负责人确认工作项和开工日，跟进复验与交付。撤销排期保留签收记录。'
};
export const nodeDetail=key=>details[key]||'';
const wire=(d,kind='main')=>({d,kind});
const tag=(x,y,text,kind='')=>({x,y,text,kind});
// [key, x, y, width, short instruction, optional short title]
const overview={
  title:'全图',
  boxes:[
    ['entry',18,123,178,'负责人 · 优先级 · 日期'],
    ['base',262,28,202,'验证模型能力'],['algo',262,218,202,'验证应用效果'],
    ['choose',532,123,178,'按标准核验证据'],['package',778,123,168,'算法 + 工程'],
    ['accept',778,394,168,'核对版本与材料'],['engineering',532,394,178,'排期 · 复验 · 交付'],
    ['done',262,394,202,'保留结论和记录'],
    ['long',18,334,178,'按进展更新'],['pause',18,424,178,'月末复查重启条件']
  ],
  wires:[
    wire('M196 162H228V67H262'),wire('M228 162V257H262'),
    wire('M464 67H498V162H532'),wire('M464 257H498V162','join'),
    wire('M281 106V218'),wire('M309 218V106','return'),
    wire('M710 162H778'),wire('M835 201V394'),wire('M892 394V201','return'),
    wire('M778 433H710'),wire('M532 433H464'),
    wire('M565 201V352H363V394'),wire('M807 394V308H673V201','return'),
    wire('M566 123V10H209V162','return')
  ],
  tags:[
    tag(402,147,'算法超 1 个月','warn'),tag(402,173,'无结果转回基模','warn'),
    tag(630,67,'补验 / 下轮','back'),tag(744,149,'通过'),
    tag(505,340,'研究结项'),tag(739,295,'退回核验','back'),
    tag(808,274,'提交'),tag(918,318,'补件','back'),tag(744,419,'签收'),
    tag(107,316,'其他状态','muted')
  ]
};
const rank={
  title:'定级排期',columns:['inbox','long'],
  boxes:[
    ['source',14,118,166,'明确问题'],['entry',221,118,175,'确定负责人'],
    ['p0',461,12,235,'负责人 · DDL · 预期结果'],['p1',461,118,235,'负责人 · 轮次 · DDL'],
    ['p2',461,224,235,'负责人 · 计划日期'],['plan-rd',757,118,190,'定方向 · 约定验收'],
    ['pending',14,391,188,'补充人 · 补齐日期'],['long',461,391,235,'方向负责人 · 按进展更新']
  ],
  wires:[
    wire('M180 157H221'),wire('M396 157H461'),wire('M428 157V51H461'),wire('M428 157V263H461'),
    wire('M696 51H726V157H757'),wire('M696 157H726','join'),wire('M696 263H726V157','join'),
    wire('M258 196V281H74V391'),wire('M147 391V320H304V196','return'),
    wire('M354 196V430H461'),wire('M696 430H852V196','return')
  ],
  tags:[tag(153,269,'资料不足'),tag(218,345,'补齐再定级','back'),tag(407,417,'长期方向'),tag(794,388,'拆出课题','back')]
};
const foundation={
  title:'基模与算法',columns:['base','algo','research'],
  boxes:[
    ['plan-rd',12,164,192,'目标 · 负责人 · 日期'],['base',363,20,232,'验证模型能力与边界'],
    ['algo',363,308,232,'验证场景与效果'],['choose',754,164,192,'结论 · 证据 · 验收人'],
    ['watch',12,420,192,'逾期追交 · 超月复审'],['continue',754,420,192,'补验或进入下一轮']
  ],
  wires:[
    wire('M204 203H280V59H363'),wire('M280 203V347H363'),
    wire('M595 59H674V203H754'),wire('M595 347H674V203','join'),
    wire('M393 98V308'),wire('M565 308V98','return'),
    wire('M850 242V420','return'),wire('M754 459H243V221H204','return')
  ],
  tags:[
    tag(335,166,'场景明确'),tag(335,191,'转算法'),
    tag(481,203,'超过 1 个月','warn'),tag(481,230,'无结果转回基模','warn'),
    tag(713,190,'提交'),tag(892,334,'补验','back'),tag(495,446,'更新计划，回到原研发方向','back')
  ]
};
const routes={
  title:'验收分流',columns:['verify'],
  boxes:[
    ['choose',23,199,194,'按约定核对证据'],['exception',23,27,194,'仅分歧时开会'],
    ['continue',23,394,194,'补验 / 下一轮'],
    ['package',392,26,216,'算法 + 工程'],['explore',392,199,216,'成果再验收'],
    ['done',740,26,198,'研究结项 / 终止'],['pause',392,394,216,'记录重启条件']
  ],
  wires:[
    wire('M120 199V105','return'),wire('M120 277V394','return'),
    wire('M217 238H392'),wire('M305 238V65H392'),wire('M305 149H839V104'),
    wire('M305 238V433H392'),wire('M500 277V331H195V277','return'),
    wire('M217 65H305','join')
  ],
  tags:[tag(153,160,'争议','back'),tag(78,349,'再验证','back'),tag(259,224,'按约定'),tag(350,53,'落地'),
    tag(461,137,'无需工程交接'),tag(350,420,'暂缓'),tag(368,320,'提交成果','back')]
};
const engine={
  title:'工程交接',columns:['package','accept','engineering'],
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
for(const route of Object.values(mapRoutes))route.nodes=route.boxes.map(([key])=>key);

// The portrait layout uses the same keys, text, counts and actions as the wide view.
const portrait={
  all:{
    at:{entry:[158,7],base:[10,119],algo:[306,119],choose:[158,268],
      package:[10,385],accept:[306,385],engineering:[306,503],done:[10,503],long:[10,608],pause:[306,608]},
    wires:[wire('M270 85V101H122V119'),wire('M270 101H418V119'),
      wire('M234 141H306'),wire('M306 175H234','return'),
      wire('M122 197V243H270V268'),wire('M418 197V243H270','join'),
      wire('M158 308H122V385'),wire('M234 406H306'),wire('M306 440H234','return'),
      wire('M418 463V503'),wire('M306 542H234'),
      wire('M418 385V308H382','return'),wire('M158 290H3V542H10'),wire('M382 282H537V93H270','return')],
    tags:[tag(270,224,'算法超 1 个月无结果，转回基模','warn'),tag(463,271,'补验回原组','back'),tag(82,350,'通过'),tag(472,346,'退回核验','back'),
      tag(270,431,'补件','back'),tag(456,488,'签收')]
  },
  rank:{
    at:{source:[10,42],entry:[306,42],pending:[10,193],p0:[306,193],p1:[306,326],p2:[306,459],
      long:[10,459],'plan-rd':[306,592]},
    wires:[wire('M234 81H306'),wire('M418 120V158H271V498H306'),
      wire('M271 232H306'),wire('M271 365H306'),wire('M271 158H122V193'),
      wire('M271 498H234'),wire('M530 232H537V570H418V592'),wire('M530 365H537','join'),
      wire('M530 498H537','join'),wire('M122 537V631H306','return')],
    tags:[tag(121,149,'待补资料'),tag(116,578,'拆出课题','back')]
  },
  foundation:{
    at:{'plan-rd':[158,32],base:[10,196],algo:[306,196],choose:[158,392],continue:[306,578],watch:[10,578]},
    wires:[wire('M270 110V150H122V196'),wire('M270 150H418V196'),
      wire('M234 217H306'),wire('M306 250H234','return'),
      wire('M122 274V349H270V392'),wire('M418 274V349H270','join'),
      wire('M270 470V530H418V578','return'),wire('M530 617H537V71H382','return')],
    tags:[tag(270,315,'算法超 1 个月无结果，转回基模','warn'),tag(313,378,'提交'),
      tag(335,517,'补验或下一轮','back'),tag(449,59,'更新计划','back')]
  },
  routes:{
    at:{exception:[10,44],choose:[306,44],continue:[10,212],package:[306,212],explore:[306,383],
      pause:[10,554],done:[306,554]},
    wires:[wire('M306 83H234','return'),wire('M122 122V167H418V212'),
      wire('M418 122V167H271V593H306'),wire('M271 251H234'),wire('M271 422H306'),
      wire('M271 593H234'),wire('M530 422H537V83H530','return')],
    tags:[tag(269,69,'分歧','back'),tag(353,155,'按约定分流'),tag(426,364,'提交成果后再验收','back')]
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
function box([key,x,y,width,sub,title=mapLabels[key]]){
  const offset=Math.min((width-(Array.from(title).length*20+37))/2,25);
  return `<g id="pipe-${key}" class="item" data-pl-node="${key}" role="button" tabindex="0" transform="translate(${x} ${y})">
    <rect width="${width}" height="78" rx="10"/>
    <text class="pm-title" x="${Math.max(8,offset)}" y="31">${title}</text>
    <g class="pl-count" transform="translate(${width-41} 10)"><rect width="31" height="25" rx="8"/><text x="15.5" y="18" text-anchor="middle">0</text></g>
    <text class="pm-sub" x="${width/2}" y="60" text-anchor="middle">${sub}</text>
  </g>`;
}
export function diagramMarkup(view='all',unassigned=false,compact=false){
  const {title,boxes}=mapRoutes[view];
  const {wires,tags,at}=compact?portrait[view]:mapRoutes[view];
  const visible=compact?boxes.map(([key,,,,sub])=>[key,...at[key],224,sub]):boxes;
  const extra=view==='all'&&unassigned?[['plan-rd',18,226,178,'待明确方向','研发中']]:[];
  if(unassigned&&view==='all'&&compact)extra[0]=['plan-rd',10,608,224,'待明确方向','研发中'];
  if(unassigned&&view==='all'&&compact)visible.find(([key])=>key==='long')[2]=715;
  const height=compact?(view==='all'&&unassigned?806:696):518;
  return `<svg xmlns="http://www.w3.org/2000/svg" role="group" aria-label="项目流转 · ${title}" viewBox="0 0 ${compact?540:960} ${height}">
    <defs>${['main','return'].map(kind=>`<marker id="pm-${kind}" viewBox="0 0 8 8" refX="7.6" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path class="pm-${kind}" d="M0 0 8 4 0 8 2 4Z"/></marker>`).join('')}</defs>
    <g class="pm-links" pointer-events="none">${wires.map(({d,kind})=>`<path class="pm-${kind}" d="${d}" ${kind==='join'?'':`marker-end="url(#pm-${kind})"`}/>`).join('')}</g>
    ${tags.filter(t=>!unassigned||t.kind!=='muted').map(({x,y,text,kind})=>`<text class="pm-tag ${kind}" x="${x}" y="${y}" text-anchor="middle">${text}</text>`).join('')}
    ${[...visible,...extra].map(box).join('')}
  </svg>`;
}
export const mapMarkup=diagramMarkup();
