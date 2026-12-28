import {action,choices,esc,icon,picker,rank} from './ui.js';

// A fixed, fictional workspace. Two groups reference the same acceleration project.
const projects=[
  {name:'批量推理加速',owner:'林舟',date:'12/18',priority:'P1'},
  {name:'长表格预测',owner:'许宁',date:'12/22',priority:'P0'},
  {name:'特征推荐',owner:'乔安',date:'12/24',priority:'P2'},
  {name:'缺失值填补',owner:'林舟',date:'12/25',priority:'P1'}
];
const groups=[
  {name:'模型验证',ids:[0,1],note:'对比两版推理耗时'},
  {name:'性能优化',ids:[0,2],note:'准备压测报告'}
];
const levels=['P0','P1','P2','长期'];

function canvas({priority='P1'}){
  return `<div class="cl-canvas">${groups.map(g=>
    `<section class="cl-frame"><h4>${g.name}</h4>${g.ids.map(id=>{
      const p=projects[id];
      return `<div class="cl-paper">
        <b>${p.name}</b>
        <div class="cl-meta">${id===0?`<span class="cl-edit-rank" data-level="${priority}">${picker('priority',levels,priority,g.name+'中的优先级')}</span>`:rank(p.priority)} ${p.owner}</div>
        <span class="cl-due">预计 ${p.date}</span>
        ${id===0?`<div class="cl-ref">${icon('copy',13)} 2 处引用</div><small>本处备注 · ${g.note}</small>`:''}
      </div>`;
    }).join('')}</section>`).join('')}</div>`;
}

function oldList({group='',priority=''}){
  const sections=groups.filter(g=>!group||g.name===group).map(g=>{
    const rows=g.ids.map(id=>projects[id]).filter(p=>!priority||p.priority===priority);
    return rows.length?`<section class="cl-group"><h4>${g.name}<small>${rows.length} 项</small></h4>
      ${rows.map(p=>`<div class="cl-line"><b>${p.name}</b>${rank(p.priority)} <span>${p.owner}</span><span class="cl-due">${p.date}</span></div>`).join('')}</section>`:'';
  }).join('');
  return `<div class="cl-toolbar"><strong>项目列表</strong>
    ${picker('group',[['','全部分组'],...groups.map(g=>g.name)],group,'筛选画板分组')}
    ${picker('priority',[['','全部优先级'],'P0','P1','P2'],priority,'筛选优先级')}</div>
    ${sections||'<p class="cl-none">当前分组没有这一优先级的项目</p>'}`;
}

function ledger(state){
  const {board='weekly'}=state;
  const ids=board==='weekly'?[1,0,3]:[0,2];
  const notes=board==='weekly'?['确认本周进度','复核评测结果','','补充样本']:['记录压测数据','','整理候选特征'];
  return `<div class="cl-toolbar">${choices('board',[['weekly','双周跟进'],['speed','性能专项']],board,'切换行动看板')}</div>
    <div class="cl-ledger">
      <div class="cl-line"><span>项目</span><span>优先级</span><span>交付</span><span>本板备注</span></div>
      ${ids.map(id=>{
        const p=projects[id],key=board+id;
        return `<div class="cl-line"><b>${p.name}</b>${rank(p.priority)}<span class="cl-due">${p.date}</span>
          <input type="text" autocomplete="off" maxlength="48" aria-label="${p.name}的本板备注" data-cl-key="${key}" value="${esc(state[key]??notes[id])}"></div>`;
      }).join('')}
    </div>`;
}

function delay({shifted='no'}){
  const moved=shifted==='yes';
  return `<div class="cl-sheet"><h4>批量推理加速</h4>
    <p>交付计划 · 提交性能评测报告</p>
    <div class="cl-dates"><div>首次预计完成<b>12/16</b></div>${icon('arrow',22)}<div>当前预计完成<b class="cl-due">${moved?'12/18':'12/16'}</b></div></div>
    ${moved?`<div class="cl-callout"><strong>延期记录</strong><p>12/16 → 12/18　补测大批量任务</p></div>`:
      `<p>变更原因　补测大批量任务</p>${action('shifted','yes','将交付推迟到 12/18')}`}
  </div>`;
}

function undo({undone='no'}){
  const restored=undone==='yes';
  return `<div class="cl-sheet"><h4>批量推理加速</h4>
    <div class="cl-line"><span>优先级</span>${rank(restored?'P1':'P0')}<span>负责人　乔安</span></div>
    <div class="cl-events"><p>10:00　我将优先级从 P1 改为 P0</p><p>10:05　林舟把负责人改为乔安</p>
    ${restored?'<p>10:06　我撤销了优先级修改</p>':''}</div>
    ${restored?'<div class="cl-callout">优先级已恢复为 P1，负责人仍是乔安。</div>':action('undone','yes','撤销我的修改')}
  </div>`;
}

export const v1={
  version:'v1.0',date:'2026-12-21',revision:'7ae3622bda6999125e6f4f536988fbf978c91093',
  changes:[
    {type:'新增',title:'自由画板',text:'一张项目卡可放在多个分组。项目内容共享，每个位置可以单独写备注。',draw:canvas,
      hint:'改一处「批量推理加速」的优先级，看看另一处的变化。'},
    {type:'重构',title:'画板内的项目列表',text:'从画板切换到列表，按画板分组查看卡片。同一项目可以出现在多个分组。',draw:oldList,
      hint:'只看 P1，观察同一个项目在两个分组里的位置。'},
    {type:'新增',title:'行动看板',text:'按跟进事项建看板，也可导入画板分组。项目共用原卡，各看板单独保留备注。',draw:ledger,
      hint:'改一条「批量推理加速」的备注，再切换看板。'},
    {type:'新增',title:'延期记录',text:'变更已确认的交付日期时，保留首次预计完成日期和每次调整的原因。',draw:delay,
      hint:'试着推迟交付，查看原日期和变更原因。'},
    {type:'修复',title:'多人协作时的撤销',text:'撤销自己的字段修改时，保留同事随后对其他字段的修改。',draw:undo,
      hint:'撤销优先级修改，核对同事刚改过的负责人。'}
  ]
};
