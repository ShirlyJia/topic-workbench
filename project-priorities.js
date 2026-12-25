// Stored values stay short. The map, selectors and guidance share the same definitions.
export const priorityRules={
  P0:{
    name:'核心需求',summary:'核心任务受阻，无可行替代',
    detail:'目标用户无法完成产品承诺的核心任务，也没有可行的替代办法。优先安排资源，按用户能否完成任务验收。'
  },
  P1:{
    name:'重点改进',summary:'效果不佳、耗时长或成本高',
    detail:'用户能完成任务，但效果、效率或成本明显影响使用。按受影响的用户和使用频率排期，约定改进目标并对比验证。'
  },
  P2:{
    name:'局部优化',summary:'影响有限，有可行替代',
    detail:'需求集中在局部场景，现有做法能满足基本需要。先小范围验证收益，再决定是否扩大投入。'
  },
  长期:{
    name:'持续关注',summary:'跟进反馈，按需拆题',
    detail:'需要长期跟进、持续关注的问题可不设固定交付日。负责人记录反馈和进展，有具体需求时拆出课题，按影响定级。'
  }
};
export const cardPriorities=Object.keys(priorityRules);
export const priorities=cardPriorities.filter(key=>key!=='长期');
export const priorityLabel=key=>Object.hasOwn(priorityRules,key)?key+' '+priorityRules[key].name:key;
export const priorityHint=key=>Object.hasOwn(priorityRules,key)?
  priorityLabel(key)+' · '+priorityRules[key].summary:'按产品定位和用户需求定级';
export const priorityOptions=Object.fromEntries(priorities.map(key=>[key,priorityLabel(key)]));
