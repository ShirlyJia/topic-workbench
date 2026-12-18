/** Resolve links locally. The saved canvas text remains plain text, including the card URL. */
const publicBoard='https://shirlyjia.github.io/topic-workbench/';
const boardPath=url=>url.pathname.replace(/\/index\.html$/, '/').replace(/\/$/, '');

function projectTitle(href,projects,base){
  let url;
  try{url=new URL(href);}catch{return;}
  if(url.username||url.password||!/^https?:$/.test(url.protocol))return;
  const matchesBoard=[publicBoard,base].some(address=>{
    if(!address)return false;
    const board=new URL(address);
    return url.origin===board.origin&&boardPath(url)===boardPath(board);
  });
  if(!matchesBoard)return;
  const id=url.searchParams.get('project');
  return id&&projects.find(p=>p.id===id)?.name?.trim();
}

function precedingTitle(text,title){
  const label=text.trimEnd();
  const gap=text.slice(label.length);
  if(label.slice(-title.length).toLowerCase()===title.toLowerCase()&&gap&&/^[ \t]*(?:\r?\n[ \t]*)?$/.test(gap))return label.length-title.length;
  return text.length;
}

// Workbench copy supplies “title URL”. Older annotations also put the URL on the next line.
export function canvasTextParts(text,projects,base=globalThis.location?.href){
  const parts=[];
  let start=0;
  for(const match of text.matchAll(/https?:\/\/[a-z0-9._~:/?&=%+#@!-]+/gi)){
    const href=match[0].replace(/[.!?]+$/,'');
    const title=projectTitle(href,projects,base);
    if(!title)continue;
    const before=text.slice(start,match.index);
    const from=start+precedingTitle(before,title);
    if(from>start)parts.push({text:text.slice(start,from)});
    start=match.index+href.length;
    parts.push({text:title,href,source:text.slice(from,start)});
  }
  if(start<text.length)parts.push({text:text.slice(start)});
  return parts;
}

function appendParts(container,parts,editing){
  for(const part of parts){
    if(!part.href){container.append(part.text);continue;}
    const link=document.createElement('a');
    link.className='canvas-project-link';link.href=part.href;link.draggable=false;
    link.textContent=part.text;link.title='打开项目 · '+part.text;
    if(editing)link.dataset.canvasSource=part.source;
    container.append(link);
  }
}

export function renderCanvasText(container,text,projects){
  appendParts(container,canvasTextParts(text,projects),false);
}

// Browsers represent Enter as a div or a br. The last br in an empty block is a caret stop.
export function canvasTextSource(root){
  let text='',afterBlock=false;
  for(const node of root.childNodes){
    if(node.nodeType===Node.COMMENT_NODE)continue;
    const block=node.nodeName==='DIV'||node.nodeName==='P';
    if(node.previousSibling&&(block||afterBlock))text+='\n';
    // A URL needs a boundary before another link or an English word typed against it.
    else if(node.previousSibling?.dataset?.canvasSource&&(node.dataset?.canvasSource||/^[a-z0-9_~:/&=%+#@-]|^[.!?]+[a-z0-9]/i.test(node.textContent)))text+=' ';
    if(node.nodeType===Node.TEXT_NODE)text+=node.data;
    else if(node.nodeName==='BR'){if(node.nextSibling)text+='\n';}
    else if(node.nodeType===Node.ELEMENT_NODE)text+=node.dataset.canvasSource??canvasTextSource(node);
    afterBlock=block;
  }
  return text;
}

function clipboardText(data,projects){
  const text=data.getData('text/plain');
  const html=data.getData('text/html');
  if(!html||!/<a\b/i.test(html)||canvasTextParts(text,projects).some(part=>part.href))return text;
  // Read named links in an inert template. Never insert clipboard markup into the document.
  const template=document.createElement('template');
  template.innerHTML=html;
  let found=false;
  for(const link of template.content.querySelectorAll('a[href]')){
    const href=link.getAttribute('href');
    if(!projectTitle(href,projects,location.href))continue;
    link.replaceWith(href);found=true;
  }
  if(!found)return text;
  template.content.querySelectorAll('script,style,template').forEach(el=>el.remove());
  template.content.querySelectorAll('[data-canvas-source]').forEach(el=>el.removeAttribute('data-canvas-source'));
  return canvasTextSource(template.content).trim();
}

// A separate paste after a hand-typed title should link the existing line immediately.
function selectPrecedingTitle(input,selection,title){
  if(!selection.isCollapsed)return;
  const prefix=selection.getRangeAt(0).cloneRange();
  prefix.setStart(input,0);
  const text=canvasTextSource(prefix.cloneContents());
  if(precedingTitle(text,title)===text.length)return;
  // Range.toString() counts text nodes only, unlike visual lines separated by divs.
  let offset=prefix.toString().trimEnd().length-title.length;
  const walker=document.createTreeWalker(input,NodeFilter.SHOW_TEXT);
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    if(offset<node.length){
      if(offset<0||node.parentElement.closest('a'))return;
      prefix.setStart(node,offset);
      selection.removeAllRanges();selection.addRange(prefix);
      return;
    }
    offset-=node.length;
  }
}

function moveCaretAfterLink(input){
  const selection=window.getSelection();
  if(!selection?.isCollapsed)return;
  const node=selection.focusNode;
  const link=(node?.nodeType===1?node:node?.parentElement)?.closest('.canvas-project-link');
  if(link&&input.contains(link)){
    const range=document.createRange();range.setStartAfter(link);range.collapse(true);
    selection.removeAllRanges();selection.addRange(range);
  }
}

export function setupCanvasTextEditor(input,text,projects){
  input.contentEditable='true';
  input.setAttribute('role','textbox');input.setAttribute('aria-multiline','true');
  input.dataset.placeholder='输入文字或粘贴项目链接…';
  appendParts(input,canvasTextParts(text,projects),true);
  // Chrome can move a non-editable link outside the current line during insertion.
  // Lock the name only once it is in the editor, including after undo/redo.
  const lockLinks=()=>input.querySelectorAll('a.canvas-project-link:not([contenteditable])').forEach(link=>link.contentEditable='false');
  lockLinks();
  input.addEventListener('input',event=>{
    lockLinks();
    if(event.inputType==='historyRedo'||event.inputType==='historyUndo')queueMicrotask(()=>moveCaretAfterLink(input));
  });
  // Focusing the anchor would blur the editor and replace the link before click fires.
  input.addEventListener('pointerdown',event=>{
    if(event.target.closest('a.canvas-project-link'))event.preventDefault();
  });
  input.addEventListener('drop',event=>event.preventDefault());
  input.addEventListener('beforeinput',event=>{
    if(event.inputType?.startsWith('format'))event.preventDefault();
  });
  input.addEventListener('paste',event=>{
    event.preventDefault();
    const value=clipboardText(event.clipboardData,projects);
    if(!value)return;
    const parts=canvasTextParts(value,projects);
    const fragment=document.createElement('div');
    // New links need only their URL. Future renames are picked up from the board.
    for(const part of parts)if(part.href)part.source=part.href;
    appendParts(fragment,parts,true);
    const selection=window.getSelection();
    if(!selection?.rangeCount||!input.contains(selection.anchorNode))return;
    if(parts[0]?.href)selectPrecedingTitle(input,selection,parts[0].text);
    // Use the browser's edit transaction so paste remains undoable.
    if(!document.execCommand('insertHTML',false,fragment.innerHTML)){
      const range=selection.getRangeAt(0),last=fragment.lastChild,content=document.createDocumentFragment();
      content.append(...fragment.childNodes);
      range.deleteContents();range.insertNode(content);
      range.setStartAfter(last);range.collapse(true);selection.removeAllRanges();selection.addRange(range);
      input.dispatchEvent(new Event('input',{bubbles:true}));
    }
    moveCaretAfterLink(input);
  });
}
