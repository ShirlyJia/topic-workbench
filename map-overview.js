import {priorityRules,cardPriorities} from './project-priorities.js';

// Both layouts use the same node IDs as the board, including the two non-stage queues.
export const overviewNodes=['entry','plan-rd','base','algo','choose','package','accept','engineering','done','long','watch','pause'];

export function drawOverview(compact,mapLabels,queueKeys){
  const T=(x,y,value,cls='dr-caption',anchor='middle')=>`<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${value}</text>`;
  const line=(d,c='dr-rule')=>`<path class="${c}" d="${d}"/>`;
  const rect=(x,y,w,h,cls)=>`<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  function edge(from,to,d,kind='main'){
    return `<path class="pm-${kind}" d="${d}" data-from="${from}" data-to="${to}" marker-end="url(#pm-${kind})"/>`;
  }
  // Shared segments highlight with either branch, without adding an intermediate arrowhead.
  function trunk(keys,d,arrow=false){
    return `<path class="pm-main${arrow?'':' dr-joint'}" d="${d}" data-when="${keys}"${arrow?' marker-end="url(#pm-main)"':''}/>`;
  }
  const back=(a,b,path)=>edge(a,b,path,'return');
  const bubble=(x,y,caption,w=caption.length*16+20)=>rect(x-w/2,y-13,w,26,'dr-mask')+T(x,y+5,caption,'dr-label');
  function cell(key,x,y,w,h,content,cls=''){
    return `<g id="pipe-${key}" class="item dr-item ${cls}" data-pl-node="${key}" data-counter="${queueKeys.includes(key)?'queue':'stage'}" role="button" tabindex="0" transform="translate(${x} ${y})">
      <rect width="${w}" height="${h}" class="dr-hit"/><g pointer-events="none">${content}</g></g>`;
  }
  const count=(x,y)=>`<g class="pl-count">${T(x,y,'0','dr-number')}</g>`;
  function title(key,x,y,size=20){
    const offset=mapLabels[key].length*size/2;
    return T(x-17,y,mapLabels[key],'pm-title')+count(x+offset+9,y-1);
  }
  function tile(key,x,y,w,h,caption){
    return cell(key,x,y,w,h,title(key,w/2,caption?h/2-4:h/2+7)+(caption?T(w/2,h/2+23,caption):''),'dr-tile');
  }
  function lane(x,y,name,num){
    return T(x,y,num,'dr-code','start')+T(x,y+29,name,'dr-heading','start');
  }
  function legend(){
    return cardPriorities.map((key,i)=>{
      const {name,summary}=priorityRules[key];
      const x=compact?20+i%2*278:752,y=compact?-96+Math.floor(i/2)*58:35+i*34;
      return T(x,y,key,'dr-code','start')+T(x+46,y,name,'dr-role','start')+
        T(compact?x:x+128,compact?y+23:y,summary,'dr-caption','start');
    }).join('');
  }
  function wrap(style,w,h,edges,notes,items){
    const top=compact?120:0;
    return `<svg viewBox="0 ${-top} ${w} ${h+top}" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="项目流转全图" class="dr-sheet dr-${style}">
      <defs>${['main','return','active'].map(kind=>`<marker id="pm-${kind}" viewBox="0 0 10 10" refX="9.8" refY="5" markerWidth="5.6" markerHeight="5.6" orient="auto"><path class="pm-${kind}" d="M0 0 10 5 0 10 2 5Z"/></marker>`).join('')}</defs>
      ${style==='lane'?rect(0,168,1084,252,'dr-band'):''}
      <g class="pm-links" pointer-events="none">${edges.join('')}</g>
      <g pointer-events="none">${legend()}${notes.join('')}</g>
      ${items.join('')}
    </svg>`;
  }
  // Stage, origin and two paths for each management branch.
  const aux=[
    ['long','entry','立项','持续关注','子课题立项','持续关注','子课题回立项'],
    ['watch','active','原阶段','逾期或超月','结清或取消','逾期或超月','结清留原阶段'],
    ['pause','active','原阶段','暂缓推进','满足重启条件','项目暂缓','重启回原阶段']
  ];
  function management(top,left,width,edges,notes,items){
    const hints={long:'记录反馈与进展',watch:'超月后每周复审',pause:'月末复查重启条件'};
    const unit=width/3;
    notes.push(line(`M${left} ${top}h${width}`,'dr-base'));
    aux.forEach(([k,stage,from,enter,leave],i)=>{
      const x=left+Math.round(i*unit);
      if(i)notes.push(line(`M${x} ${top+21}v82`));
      notes.push(T(x+44,top+68,from,'dr-origin'),T(x+140,top+38,enter,'dr-port'),T(x+140,top+101,leave,'dr-port'));
      edges.push(edge(stage,k,`M${x+79} ${top+50}H${x+205}`),back(k,stage,`M${x+205} ${top+75}H${x+79}`));
      const text=title(k,74,29,20)+T(74,58,hints[k],'dr-port');
      items.push(cell(k,x+205,top+27,148,70,text,'dr-aux'));
    });
  }
  function handoffTile(key,x,y,w,role,deliverable){
    return cell(key,x,y,w,108,title(key,w/2,31,20)+T(w/2,61,role,'dr-role')+T(w/2,87,deliverable),'dr-tile');
  }
  function swimlane(){
    const e=[
      edge('entry','plan-rd','M307 82H381'),trunk('plan-rd base algo','M650 82H723V225'),
      edge('plan-rd','base','M723 225H644'),
      edge('plan-rd','algo','M723 225V356H644'),
      trunk('base choose','M404 225H348V291'),trunk('algo choose','M404 356H348V291'),
      trunk('base algo choose','M348 291H317',true),
      edge('base','algo','M419 262V319'),back('algo','base','M628 319V262'),
      back('choose','plan-rd','M225 242V150H499V125'),
      edge('choose','package','M153 340V472'),back('package','choose','M247 472V340'),
      edge('choose','done','M306 340V440H987V472'),
      edge('package','accept','M321 526H377'),back('accept','package','M494 580V604H210V580'),
      edge('accept','engineering','M580 526H637'),edge('engineering','done','M839 526H897')
    ];
    const t=[
      line('M0 168H1084M0 420H1084'),lane(5,71,'立项','01'),lane(5,278,'研发','02'),lane(5,516,'交付','03'),
      bubble(351,150,'未达标 · 补验或下一轮'),T(471,297,'版本可用','dr-label'),T(574,297,'无结果回退','dr-label'),
      T(768,219,'算法回退','dr-em','start'),T(768,251,'超 1 个月无结果 → 转回基模研究','dr-role','start'),
      line('M768 289H1057'),
      T(768,337,'验收争议','dr-em','start'),T(768,369,'有分歧才开会，由管理者裁决','dr-role','start'),
      bubble(153,408,'达标交付'),bubble(247,408,'退回核验'),bubble(715,440,'无需工程交接 · 研究结项'),
      bubble(349,511,'提交'),bubble(609,511,'签收'),bubble(868,511,'交付'),bubble(350,604,'材料不全 · 退回补件')
    ];
    const items=[tile('entry',112,39,195,86,'产品定位与用户需求'),cell('plan-rd',381,39,269,86,
        T(94,39,mapLabels['plan-rd'],'pm-title')+T(195,38,'待办','dr-port')+count(231,38)+T(134,66,'方向 · 交期 · 验收标准'),'dr-tile'),
      tile('base',404,188,240,74,'提交模型版本与评测结果'),tile('algo',404,319,240,74,'提交场景验证结果与结论'),
      tile('choose',112,242,205,98,'验收人按标准核对证据'),
      handoffTile('package',112,472,209,'算法交付人 ＋ 工程对接人','版本 · 评测 · 复现说明'),
      handoffTile('accept',377,472,203,'签收前由算法方跟进','工程核对版本与材料'),
      handoffTile('engineering',637,472,202,'签收后由工程方负责','排期 → 复验 → 交付'),
      handoffTile('done',897,472,179,'完成留结论','终止留原因')];
    management(634,0,1084,e,t,items);
    return wrap('lane',1090,758,e,t,items);
  }
  function phone(){
    const e=[
      edge('entry','plan-rd','M252 47H308'),
      trunk('plan-rd base algo','M425 84V104'),edge('plan-rd','base','M425 104H134V124'),edge('plan-rd','algo','M425 104V124'),
      edge('base','algo','M252 145H308'),back('algo','base','M308 177H252'),
      trunk('base choose','M134 198V239H280'),trunk('algo choose','M425 198V239H280'),
      trunk('base algo choose','M280 239V261',true),
      back('choose','plan-rd','M400 281H554V47H544'),
      edge('choose','package','M160 313H134V377'),
      edge('package','accept','M252 397H308'),back('accept','package','M308 432H252'),
      edge('accept','engineering','M425 451V493'),edge('engineering','done','M308 530H252'),
      back('accept','choose','M425 377V313H400'),edge('choose','done','M160 281H5V530H16')
    ];
    const t=[T(280,225,'算法超 1 个月无结果，转回基模','dr-special'),bubble(478,281,'补验回计划',108),
      bubble(134,355,'交付'),bubble(425,355,'退回核验'),T(280,420,'补件','dr-label'),bubble(425,472,'签收'),
      bubble(82,281,'研究结项'),line('M16 583H544','dr-base')];
    const captions={
      entry:'产品定位与用户需求','plan-rd':'交付日 · 验收标准',base:'提交模型版本与评测结果',
      algo:'提交实验与场景验证结论',choose:'验收人按标准核对证据',package:'算法交付人 ＋ 工程对接人',
      accept:'签收前由算法方跟进',engineering:'工程排期 · 复验 · 交付',done:'完成留结论 · 终止留原因'
    };
    const node=(key,x,y,w=236)=>tile(key,x,y,w,74,captions[key]);
    const items=[node('entry',16,10),node('plan-rd',308,10),node('base',16,124),node('algo',308,124),node('choose',160,261,240),
      node('package',16,377),node('accept',308,377),node('engineering',308,493),node('done',16,493)];
    aux.forEach(([k,stage,,,,enter,leave],i)=>{
      const y=599+56*i;
      e.push(edge(stage,k,`M136 ${y+23}H185`),back(k,stage,`M375 ${y+23}H424`));
      t.push(T(75,y+29,enter,'dr-port'),T(489,y+29,leave,'dr-port'));
      items.push(tile(k,185,y,190,46));
    });
    return wrap('mobile-lane',560,768,e,t,items);
  }
  return compact?phone():swimlane();
}
