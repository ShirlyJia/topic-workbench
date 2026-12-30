export const v1={
  version:'v1.0',date:'2026-12-21',revision:'7ae3622bda6999125e6f4f536988fbf978c91093',
  summary:'平时在自由画板上整理项目，开双周会时把要讨论的卡片放进行动看板。',
  changes:[
    {type:'新增',title:'自由画板',text:'同一张卡可以放在多个分组。改了负责人、优先级等信息，各组都会更新。每处的备注单独保存。'},
    {type:'新增',title:'行动看板',text:'建看板时可以逐个选项目，也可以整组导入。各看板的备注分开保存。'},
    {type:'新增',title:'延期记录',text:'交付改期后，最初的交付日期仍会保留。每次改到哪天、为什么延期，都有记录。'},
    {type:'重构',title:'画板内的项目列表',text:'列表沿用画板分组。同一张卡放进两个组，列表里就会出现两次。'},
    {type:'修复',title:'多人协作时的撤销',text:'撤销自己的修改，不再影响同事随后对其他字段的改动。'}
  ],
  source:'按 v1.0 代码和 12 月 21 日的画板存档还原，已匿名。',
  snapshots:[
    {label:'自由画板',src:'changelog/snapshots/v1.0-canvas.png',alt:'画板全图，卡片分布在 14 个分组里，左侧列出行动看板。'},
    {label:'行动看板',src:'changelog/snapshots/v1.0-action.png',alt:'从分组导入的项目，表格中列出优先级、交付日期和看板备注。'},
    {label:'项目列表',src:'changelog/snapshots/v1.0-list.png',alt:'画板顶部的「项目列表」按关注区和分组列出卡片。'},
    {label:'延期记录',src:'changelog/snapshots/v1.0-delays.png',alt:'展开一条历史记录，查看最初的交付日期和历次改期。'}
  ]
};
