export const v2={
  version:'v2.0',date:'2026-12-28',revision:'3e38651caac33c48089f0742dc92a4bea1bfd6d0',
  summary:'「跟踪进度」取代了「行动看板」。「项目列表」从画板移到侧栏，改名为「查找项目」。',
  changes:[
    {type:'新增',title:'跟踪进度',text:'项目看板、流程图和日历共用画板上的项目卡。改了负责人或节点日期，三个视图都会更新。'},
    {type:'新增',title:'工程接手与排期',text:'算法交付后，看板会显示工程组的签收、排期和开工情况。撤销排期后，项目回到「待排期」，无需重新签收。'},
    {type:'重构',title:'查找项目',text:'可以同时按关键词、分组和优先级筛选。跨组的项目在同一关注区只列一次。'},
    {type:'重构',title:'成果与历史',text:'已结束的项目移出看板，冻结项目留在「冻结」栏。详情页顶部显示研究成果、终止原因或冻结原因。'},
    {type:'修复',title:'切换视图时的筛选',text:'从流程图切回看板时，会保留负责人筛选，不再只显示流程图里选中的阶段。'}
  ],
  source:'按 v2.0 代码和 12 月 23 日的预览存档还原，已匿名。',
  snapshots:[
    {label:'项目看板',src:'changelog/snapshots/v2.0-board.png',alt:'项目按阶段分列，工程进度分为待工程接手、待排期和工程中。'},
    {label:'流程图',src:'changelog/snapshots/v2.0-map.png',alt:'从立项、研发到交付的流程，右侧列出各阶段的项目。'},
    {label:'日历',src:'changelog/snapshots/v2.0-calendar.png',alt:'左侧列出项目日程，右侧月历标出节点、工程开工和预计完成日期。'},
    {label:'查找项目',src:'changelog/snapshots/v2.0-search.png',alt:'侧栏里的「查找项目」页面，顶部可按关注区、分组和优先级筛选。'},
    {label:'成果与历史',src:'changelog/snapshots/v2.0-history.png',alt:'完成、终止和冻结的项目按时间排列，卡片上展示成果或原因。'}
  ]
};
