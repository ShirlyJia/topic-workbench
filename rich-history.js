// A text offset alone cannot distinguish the end of one line from the start
// of the next (or several empty lines). Keep paths, never detached DOM nodes.
function boundary(editor,node,offset){
  const path=[],type=node.nodeType;
  while(node!==editor){
    path.push(Array.prototype.indexOf.call(node.parentNode.childNodes,node));
    node=node.parentNode;
  }
  return {path:path.reverse(),type,offset};
}
function resolve(editor,point,index){
  if(!point)return null;
  const node=point.path.reduce((parent,i)=>parent?.childNodes[i],editor);
  if(node?.nodeType!==point.type||point.offset>(node.length??node.childNodes.length))return null;
  const prefix=document.createRange();prefix.selectNodeContents(editor);prefix.setEnd(node,point.offset);
  return prefix.toString().length===index?[node,point.offset]:null;
}
export function textSelection(editor) {
  const selection=window.getSelection(),range=selection?.rangeCount?selection.getRangeAt(0):null;
  if(!range||!editor.contains(range.commonAncestorContainer))return null;
  const prefix=document.createRange();prefix.selectNodeContents(editor);prefix.setEnd(range.startContainer,range.startOffset);
  const start=prefix.toString().length,from=boundary(editor,range.startContainer,range.startOffset);
  return {start,end:start+range.toString().length,from,
    to:range.collapsed?from:boundary(editor,range.endContainer,range.endOffset),
    backward:!range.collapsed&&selection.anchorNode===range.endContainer&&selection.anchorOffset===range.endOffset};
}
export function restoreTextSelection(editor,bookmark) {
  const range=document.createRange();range.selectNodeContents(editor);range.collapse(false);
  if(bookmark){
    // Normalization (e.g. replacing a font tag or decorating a link) may
    // change the path. Fall back to the same side of the text boundary.
    function locate(point,index){
      const exact=resolve(editor,point,index);if(exact)return exact;
      const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT);
      let offset=0,last;
      while(walker.nextNode()){
        const node=walker.currentNode;
        if(index<offset+node.length||(index===offset+node.length&&point?.offset!==0))return [node,index-offset];
        offset+=node.length;last=node;
      }
      return last?[last,last.length]:null;
    }
    const start=locate(bookmark.from,bookmark.start),end=bookmark.to===bookmark.from&&bookmark.start===bookmark.end?start:locate(bookmark.to,bookmark.end);
    if(start){range.setStart(...start);if(end)range.setEnd(...end);else range.collapse(true);}
  }
  editor.focus({preventScroll:true});const selection=window.getSelection();
  if(bookmark?.backward)selection.setBaseAndExtent(range.endContainer,range.endOffset,range.startContainer,range.startOffset);
  else{selection.removeAllRanges();selection.addRange(range);}
}
/** Per-field undo, including DOM operations such as tables, tasks and image resizing. */
export function createRichHistory(editor,{read,restore,onState}) {
  let entries=[],index=0,depth=0,lastKind='',lastAt=0,restoring=false;
  const snapshot=()=>({html:read(),selection:textSelection(editor)});
  const update=()=>onState?.({undo:index>0,redo:index<entries.length-1});
  const boundary=()=>{lastKind='';lastAt=0;};
  const remember=()=>{if(!restoring&&entries[index]?.html===read()){const selection=textSelection(editor);if(selection)entries[index].selection=selection;}};
  function record(kind=''){
    if(depth||restoring)return;
    const next=snapshot();if(next.html===entries[index]?.html){remember();return;}
    const now=Date.now(),typing=['insertText','deleteContentBackward','deleteContentForward'].includes(kind);
    const merge=typing&&kind===lastKind&&now-lastAt<800&&index===entries.length-1&&index>0;
    entries.splice(index+1);if(merge)entries[index]=next;else{entries.push(next);index++;}
    // Bound image-heavy history without discarding the current value.
    let bytes=entries.reduce((sum,item)=>sum+item.html.length*2,0);
    while(entries.length>2&&(entries.length>80||bytes>16*1024*1024)){bytes-=entries.shift().html.length*2;index--;}
    lastKind=typing?kind:'';lastAt=now;update();
  }
  function move(delta){
    if(depth||restoring||index+delta<0||index+delta>=entries.length)return false;
    remember();index+=delta;restoring=true;
    try{restore(entries[index].html);restoreTextSelection(editor,entries[index].selection);}finally{restoring=false;boundary();update();}
    return true;
  }
  const reset=()=>{entries=[snapshot()];index=0;boundary();update();};reset();
  return {record,remember,boundary,reset,undo:()=>move(-1),redo:()=>move(1),begin(){if(!depth)remember();depth++;boundary();},end(){depth=Math.max(0,depth-1);if(!depth)record();}};
}
