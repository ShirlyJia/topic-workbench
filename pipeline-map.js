// Node keys also identify drop targets and the original card history.
// Each view has its own geometry. Only the visible nodes are keyboard targets.
export const mapLabels={
  source:'科学问题',entry:'立项定级',pending:'待定',long:'长期跟踪',
  p2:'P2 探索验证',p1:'P1 逐轮改进',p0:'P0 近期交付','plan-rd':'确认研发计划',
  watch:'管理员跟踪',base:'基模研发',algo:'算法研发',choose:'验收分流',
  continue:'继续研发',pause:'冻结',exception:'争议裁决',explore:'论文或产品验证',
  done:'已结束',package:'算法交付',accept:'待工程接手',handoff:'待排期',engineering:'工程跟踪'
};
const details={
  source:'提出人用原卡说明待验证问题，相关记录留在同一张卡。',
  entry:'指定负责人。P0 定截止日和预期结果，P1 定轮次和每轮截止日，P2 定计划日期。',
  pending:'记录缺什么、谁补充、何时补齐，再回到立项定级。',
  long:'方向保留，拆出的子课题回到立项定级。',
  p0:'负责人、截止日期、预期结果。',p1:'负责人、轮次、截止日期。',p2:'负责人、计划日期。',
  'plan-rd':'沿用原卡的负责人、方向和日期，确认验收标准与达标去向。',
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
// The shared boundary lets several stages use a branch without duplicated
// cards or a fan of overlapping connectors. Each path has an explicit end.
const branch=(from,to,d,back=false)=>({...wire(d,back?'return':'main'),from,to});
// Plan confirmation and administrator tracking are work queues. A card
// can be in either queue while retaining its stage on the board.
export const queueKeys=['plan-rd','watch'];
// [key, x, y, width, short instruction, optional height]
const overview={
  title:'全图',size:[1144,640],
  frame:{d:'M276 148H1126V624H276Z',x:339,y:148,label:'各推进阶段'},
  boxes:[
    ['entry',18,222,226,'定人 · P0/P1/P2',150],
    ['plan-rd',304,222,232,'方向 · 交付日 · 验收',150],
    ['base',597,180,218,'版本与评测',82],
    ['algo',597,332,218,'场景验证与结论',82],
    ['choose',876,222,226,'验收人核对证据',150],
    ['package',876,502,226,'算法交付人 + 工程对接人',102],
    ['accept',597,502,218,'核对版本与材料',102],
    ['engineering',304,502,232,'排期 · 复验 · 交付',102],
    ['done',18,502,226,'结论或交付记录',102],
    ['watch',400,10,304,'逾期追交 · 研发超 1 个月周会复审',74],
    ['long',18,10,226,'方向负责人更新进展',74],
    ['pause',778,10,324,'月末复查 · 验收暂缓后从下一轮重启',74]
  ],
  wires:[
    branch('entry','long','M72 222V84'),branch('long','entry','M190 84V222',true),
    branch('active','watch','M465 148V84'),branch('watch','active','M634 84V148',true),
    branch('active','pause','M846 148V84'),branch('pause','active','M1002 84V148',true),
    wire('M244 297H304'),wire('M536 297H566V221H597'),wire('M566 297V373H597'),
    wire('M815 221H846V297H876'),wire('M815 373H846V297','join'),
    wire('M619 262V332'),wire('M646 332V262','return'),
    wire('M902 372V437H420V372','return'),wire('M936 372V472H131V502'),
    wire('M984 372V502'),wire('M1056 502V372','return'),
    wire('M876 534H815'),wire('M815 575H876','return'),
    wire('M597 553H536'),wire('M304 553H244')
  ],
  tags:[
    tag(72,148,'长期方向'),tag(190,148,'拆题立项','back'),
    tag(465,116,'逾期 / 超月 / 手动'),tag(634,116,'结清后留在原阶段','back'),
    tag(846,116,'暂缓'),tag(1002,116,'满足条件后回原阶段','back'),
    tag(731,289,'算法超 1 个月','warn'),tag(731,311,'无结果转回基模','warn'),
    tag(670,437,'补验 / 下一轮','back'),tag(358,472,'研究结项'),
    tag(984,433,'交付'),tag(1056,433,'退回核验','back'),
    tag(846,519,'提交'),tag(846,590,'补件','back'),tag(566,537,'签收')]
};
const rank={
  title:'定级排期',columns:['inbox','long'],
  boxes:[
    ['source',14,118,166,'明确问题'],['entry',221,118,175,'确定负责人'],
    ['p0',461,12,235,'负责人 · DDL · 预期结果'],['p1',461,118,235,'负责人 · 轮次 · DDL'],
    ['p2',461,224,235,'负责人 · 计划日期'],['plan-rd',747,118,203,'交期 · 验收标准 · 去向'],
    ['pending',14,391,188,'补充人 · 补齐日期'],['long',461,391,235,'方向负责人 · 按进展更新']
  ],
  wires:[
    wire('M180 157H221'),wire('M396 157H461'),wire('M428 157V51H461'),wire('M428 157V263H461'),
    wire('M696 51H726V157H747'),wire('M696 157H726','join'),wire('M696 263H726V157','join'),
    wire('M258 196V281H74V391'),wire('M147 391V320H304V196','return'),
    branch('entry','long','M381 196V412H461'),branch('long','entry','M461 450H328V196',true)
  ],
  tags:[tag(153,269,'资料不足'),tag(218,345,'补齐再定级','back'),tag(420,401,'长期方向'),tag(395,472,'拆题立项','back')]
};
const foundation={
  title:'基模与算法',columns:['base','algo','research'],size:[960,554],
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
    tag(351,174,'场景明确'),tag(351,198,'转算法'),
    tag(482,182,'超过 1 个月','warn'),tag(482,207,'无结果转回基模','warn'),
    tag(694,175,'提交'),tag(882,320,'未达标','back'),tag(490,415,'更新原计划','back'),
    tag(79,420,'逾期 / 超月','inline'),tag(208,420,'结清留原阶段','inline')]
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
    branch('choose','pause','M305 238V411H392'),branch('pause','continue','M392 455H217',true),
    wire('M500 277V331H195V277','return'),
    wire('M217 65H305','join')
  ],
  tags:[tag(153,160,'争议','back'),tag(78,349,'再验证','back'),tag(259,224,'按约定'),tag(350,53,'落地'),
    tag(461,137,'无需工程交接'),tag(350,399,'暂缓'),tag(305,478,'重启下一轮','back'),tag(368,320,'提交成果','back')]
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
    size:[560,756],
    frame:{d:'M192 151H555V747H5V250H192Z',x:371,y:151,label:'推进中'},
    at:{entry:[10,167,166,72],'plan-rd':[271,167,258,72],
      base:[21,281,233,74],algo:[306,281,223,74],choose:[154,412,252,74],
      package:[21,532,233,74],accept:[306,532,223,74],
      engineering:[306,649,223,74],done:[21,649,233,74],
      long:[10,10,166,54],watch:[192,10,178,54],pause:[386,10,164,54]},
    wires:[
      branch('entry','long','M48 167V64'),branch('long','entry','M134 64V167',true),
      branch('active','watch','M229 151V64'),branch('watch','active','M316 64V151',true),
      branch('active','pause','M426 151V64'),branch('pause','active','M509 64V151',true),
      wire('M176 203H271'),wire('M400 239V262H136V281'),wire('M400 262V281'),
      wire('M254 303H306'),wire('M306 334H254','return'),
      wire('M136 355V393H280V412'),wire('M418 355V393H280','join'),
      wire('M406 438H543V203H529','return'),
      wire('M154 461H132V532'),
      wire('M254 551H306'),wire('M306 586H254','return'),
      wire('M418 606V649'),wire('M306 686H254'),
      wire('M424 532V461H406','return'),
      wire('M154 438H13V686H21')
    ],
    tags:[
      tag(48,109,'长期方向'),tag(134,109,'拆题立项','back'),
      tag(229,109,'逾期|超月'),tag(316,109,'结清后|留原阶段','back'),
      tag(426,109,'暂缓'),tag(509,109,'满足条件|回原阶段','back'),
      tag(280,380,'算法超 1 个月无结果，转回基模','warn'),tag(472,438,'补验回计划','back'),
      tag(132,505,'交付'),tag(424,505,'退回核验','back'),tag(280,569,'补件','back'),tag(418,628,'签收')]
  },
  rank:{
    at:{source:[10,42],entry:[306,42],long:[10,193],p0:[306,193],p1:[306,326],p2:[306,459],
      pending:[10,459],'plan-rd':[306,592]},
    wires:[wire('M234 81H306'),wire('M418 120V169H271V498H306'),
      wire('M271 232H306'),wire('M271 365H306'),
      branch('entry','long','M271 232H234'),branch('long','entry','M122 193V144H348V120',true),
      wire('M271 498H234'),wire('M530 232H537V570H418V592'),wire('M530 365H537','join'),
      wire('M530 498H537','join'),wire('M69 459V395H4V14H464V42','return')],
    tags:[tag(248,144,'拆题立项','inline'),tag(214,181,'长期方向'),tag(187,442,'待补资料'),tag(99,385,'补齐再定级','back')]
  },
  foundation:{
    frame:{d:'M4 15H532V494H4Z',x:82,y:15,label:'研发阶段'},
    at:{'plan-rd':[158,32],base:[10,196],algo:[306,196],choose:[158,392],continue:[306,578],watch:[10,578]},
    wires:[wire('M270 110V150H122V196'),wire('M270 150H418V196'),
      wire('M234 217H306'),wire('M306 250H234','return'),
      wire('M122 274V349H270V392'),wire('M418 274V349H270','join'),
      wire('M270 470V530H418V578','return'),wire('M530 617H537V71H382','return'),
      branch('active','watch','M60 494V578'),branch('watch','active','M185 578V494',true)],
    tags:[tag(270,315,'算法超 1 个月无结果，转回基模','warn'),tag(313,378,'提交'),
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
  return note(16,y+7,mapLabels[key],'pm-title')+count(w-46,y-12);
}
function overviewBody(key,w,h,caption,compact){
  if(['watch','pause','long'].includes(key)&&h<=74){
    return titleRow(key,w,compact?27:23)+(compact?'':note(16,58,caption));
  }
  if(key==='watch'){
    const center=h/2;
    const summary=compact?'逾期追交 · 在研超月复审':'承诺日后首个工作日追交';
    return note(17,compact?center+7:39,'管理员跟踪','pm-title')+
      count(146,compact?center-12:19)+(compact?'':note(17,65,'跨阶段跟进'))+
      `<path class="pm-divider" d="M194 0V${h}"/>`+
      note(212,compact?center+6:37,summary)+
      (compact?'':note(212,64,'在研超 1 个月，纳入周会复审'));
  }
  if(compact){
    const plan=key==='plan-rd';
    return titleRow(key,w,h<56?24:26)+
      (h<56?'':note(14,58,plan?'待确认 · 交付日与验收标准':caption));
  }
  const top=titleRow(key,w,25)+(key==='plan-rd'?note(138,31,'待确认','pm-context'):'');
  const line=`<path class="pm-divider" d="M0 48H${w}"/>`;
  if(key==='entry')return top+note(110,31,'定负责人','pm-context')+line+['截止日 · 预期结果','轮次 · 每轮截止日','计划日期'].map((rule,i)=>{
    const y=75+i*28;
    return note(17,y,'P'+i,'pm-level')+note(55,y,rule);
  }).join('');
  if(key==='plan-rd')return top+line+note(17,75,'负责人 · 研发方向')+note(17,103,'开研日 · 交付日')+
    note(17,131,'验收标准 · 达标去向');
  if(key==='choose')return top+line+note(17,75,'验收人核对标准与证据')+note(17,103,'达标按约定分流')+note(17,131,'有争议时开裁决会');
  const body={
    base:['基模负责人 · 版本与评测'],algo:['算法负责人 · 场景验证'],
    package:['算法交付人 + 工程对接人','代码或模型 · 评测 · 复现'],
    accept:['核对材料 · 工程签收','签收前由算法方跟进'],
    engineering:['负责人 · 工作项 · 开工日','复验后确认交付'],
    done:['完成留结论，终止留原因','新问题另立项']
  }[key]||[caption];
  return top+body.map((text,i)=>note(16,i*23+(h>100?61:62),text)).join('');
}
function box([key,x,y,w,caption,height=78],view,compact){
  const main=view==='all';
  const research=view==='foundation'&&!compact;
  const researchLines={'plan-rd':['负责人 · 交付日 · 方向','验收标准 · 达标去向'],choose:['验收人核对结论与证据','达标后按约定分流'],continue:['补验或进入下一轮','确定责任人和日期']};
  const body=research&&researchLines[key]?titleRow(key,w,29)+researchLines[key].map((text,i)=>note(15,68+i*26,text)).join(''):
    main||research?overviewBody(key,w,height,caption,compact):
    titleRow(key,w,25)+note(16,63,caption);
  return `<g id="pipe-${key}" class="item" data-pl-node="${key}" data-counter="${queueKeys.includes(key)?'queue':'stage'}" role="button" tabindex="0" transform="translate(${x} ${y})">
    <rect width="${w}" height="${height}"/>
    <g pointer-events="none">${body}</g></g>`;
}
function label({x,y,text,kind},main){
  if((!main&&kind!=='inline')||kind==='warn')return `<text class="pm-tag ${kind}" x="${x}" y="${y}" text-anchor="middle">${text}</text>`;
  const lines=text.split('|'),width=Math.max(...lines.map(t=>t.length))*16+10;
  const height=24+(lines.length-1)*20;
  return `<g class="pm-label ${kind}" transform="translate(${x} ${y})">
    <rect x="${-width/2}" y="${-height/2}" width="${width}" height="${height}"/>
    ${lines.map((line,i)=>`<text class="pm-tag ${kind}" y="${17-height/2+i*20}" text-anchor="middle">${line}</text>`).join('')}</g>`;
}
export function diagramMarkup(view='all',compact=false){
  const {title,boxes}=mapRoutes[view],layout=compact?portrait[view]:mapRoutes[view];
  const {wires,tags,at,frame,size=compact?[540,696]:[960,518]}=layout;
  const visible=compact?boxes.map(([key,,,,caption])=>{
    const [x,y,w=224,h=78]=at[key];
    return [key,x,y,w,caption,h];
  }):boxes;
  return `<svg xmlns="http://www.w3.org/2000/svg" role="group" aria-label="项目流转 · ${title}" viewBox="0 0 ${size.join(' ')}">
    <defs>${['main','return','active'].map(kind=>`<marker id="pm-${kind}" viewBox="0 0 8 8" refX="7.6" refY="4" markerWidth="6.4" markerHeight="6.4" orient="auto"><path class="pm-${kind}" d="M0 0 8 4 0 8Z"/></marker>`).join('')}</defs>
    ${frame?`<g class="pm-frame" pointer-events="none"><path d="${frame.d}"/>${label(tag(frame.x,frame.y,frame.label,'scope'),true)}</g>`:''}
    <g class="pm-links" pointer-events="none">${wires.map(({d,kind,from,to})=>`<path class="pm-${kind}" d="${d}" ${from?`data-from="${from}" data-to="${to}"`:''} ${kind==='join'?'':`marker-end="url(#pm-${kind})"`}/>`).join('')}</g>
    ${tags.map(t=>label(t,view==='all')).join('')}
    ${visible.map(b=>box(b,view,compact)).join('')}
  </svg>`;
}
export const mapMarkup=diagramMarkup();
