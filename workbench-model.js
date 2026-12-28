import {projectLifecycle} from './project-lifecycle.js';
import {cardPriorities} from './project-priorities.js';
/** Optional workbench views over schema-v2 project facts. No storage or remote writes. */
const resolvedOutcomes = new Set(['已解决', '已交付', '已完成']);
const stoppedOutcomes = new Set(['已结束未解决', '停止推进', '不再推进', '暂停终止']);
const toneColors = {sand: '#e7e4db', blue: '#e0e4e6', green: '#e5e5de'};
const clone = value => JSON.parse(JSON.stringify(value));
const has = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

export function outcomeKind(project) {
  if(project?.lifecycle)return {active:'open',completed:'resolved',terminated:'stopped',frozen:'open'}[projectLifecycle(project)];
  if (project?.closed === false) return 'open';
  const outcome = typeof project?.outcome === 'string' ? project.outcome.trim() : '';
  return resolvedOutcomes.has(outcome) ? 'resolved' : stoppedOutcomes.has(outcome) ? 'stopped' : project?.closed === true ? 'ended' : 'open';
}

/** Explicit completion wins; old archives retain legacy outcome interpretation until migration. */
export function isClosedProject(project) {
  return outcomeKind(project) !== 'open';
}

// Legacy quickBoards and their frameSync baseline stay in saved data only.
// Editing a canvas frame must no longer modify those independent records.
export function enrichWorkbench(input) {
  const data = clone(input);
  if (data.schemaVersion !== 2 || !Array.isArray(data.projects) || !Array.isArray(data.tags) || !Array.isArray(data.frames)) {
    throw Error('工作台迁移需要有效的 schemaVersion 2 数据');
  }
  if (data.workbenchVersion !== undefined && data.workbenchVersion !== 1) throw Error('不支持此 workbenchVersion');
  data.tags.forEach((tag, index) => { if (!has(tag, 'rank')) tag.rank = index; });
  data.frames.forEach(frame => { if (!has(frame, 'color')) frame.color = toneColors[frame.tone] || '#e5e5de'; });
  data.workbenchVersion = 1;
  return data;
}

/** Project priority stays the only priority. Unknown values retain their input order. */
export function sortProjectsByPriority(list) {
  const priorities = new Map(cardPriorities.map((key,index)=>[key,index]));
  const rank = project => priorities.get(typeof project?.priority === 'string' ? project.priority.trim() : '') ?? priorities.size;
  return list.map((project, index) => ({project, index})).sort((a, b) => rank(a.project) - rank(b.project) || a.index - b.index).map(row => row.project);
}

/**
 * Unique reachable descendants, in breadth-first relation order. Each row keeps
 * its own outcome and all reachable inbound association notes/draft flags. A
 * child's outcome never closes its parent or claims the whole parent is solved.
 * Returns [{project, depth, parentIds, relations, outcomeKind, closed}].
 */
export function collectDirectionResults(pid, data) {
  const projects = new Map(data.projects.map(project => [project.id, project]));
  if (!projects.has(pid)) return [];
  const children = new Map();
  for (const relation of data.relations || []) {
    if (!projects.has(relation.main) || !projects.has(relation.child)) continue;
    if (!children.has(relation.main)) children.set(relation.main, []);
    children.get(relation.main).push(relation);
  }
  const queue = [pid], depth = new Map([[pid, 0]]), rows = new Map();
  for (let head = 0; head < queue.length; head += 1) {
    const parent = queue[head];
    for (const relation of children.get(parent) || []) {
      if (relation.child === pid) continue;
      if (!rows.has(relation.child)) {
        const project = clone(projects.get(relation.child));
        const kind = outcomeKind(project);
        rows.set(relation.child, {project, depth: depth.get(parent) + 1, parentIds: [], relations: [], outcomeKind: kind, closed: kind !== 'open'});
      }
      const row = rows.get(relation.child);
      if (!row.parentIds.includes(parent)) row.parentIds.push(parent);
      row.relations.push(clone(relation));
      if (!depth.has(relation.child)) {
        depth.set(relation.child, depth.get(parent) + 1);
        queue.push(relation.child);
      }
    }
  }
  return [...rows.values()];
}
