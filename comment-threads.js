// Like @mentions, a reply is a signed rich-text comment. Keep its references
// outside the editable content. Old clients can still read the plain body.
// Both ids are needed so removing an intermediate reply keeps the thread intact.
const reference = /^<span data-thread-root="([\w:-]{1,200})" data-reply-to="([\w:-]{1,200})"><\/span>/;
const validId = /^[\w:-]{1,200}$/;

export function commentHTML(html,reply) {
  if (!reply) return html;
  if (![reply.rootId,reply.toId].every(id=>typeof id==='string' && validId.test(id))) throw Error('无法定位原评论，请刷新后重试。');
  return '<span data-thread-root="'+reply.rootId+'" data-reply-to="'+reply.toId+'"></span>'+html;
}

export function readComment(record) {
  const match=reference.exec(record.html);
  if (!match || match[1]===record.id || match[2]===record.id) return record;
  return {...record,html:record.html.slice(match[0].length),reply:{rootId:match[1],toId:match[2]}};
}

// Resolve only against this project's signed comments and embedded records.
// One flat list per root keeps long discussions readable on a narrow panel.
export function commentThreads(entries,legacy) {
  const byId=new Map(entries.map(row=>[row.id,row]));
  const roots=[], replies=new Map();
  for (const row of entries) {
    const rootId=row.reply?.rootId;
    if (!rootId || byId.get(rootId)?.reply) {
      roots.push(row);
      continue;
    }
    if (!replies.has(rootId)) {
      replies.set(rootId,[]);
      if (!byId.has(rootId) && !legacy.has(rootId)) roots.push({id:rootId,missing:true});
    }
    replies.get(rootId).push(row);
  }
  for (const rows of replies.values()) rows.sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
  return {byId,roots,replies};
}
