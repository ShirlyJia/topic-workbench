import {DEFAULT_OUTLINE_COLOR,NOTE_YELLOW} from './canvas-items.js?v=20261030-detail';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hex=value=>/^#[0-9a-f]{6}$/i.test(value||'');

/** One named family, with restrained tones for surfaces, accents and readable ink. */
export const COLOR_PRESETS=Object.freeze([
  {name:'灰色',accent:'#646a73',surface:'#f2f3f5',ink:'#4e5969'},
  {name:'蓝色',accent:'#3370ff',surface:'#eaf0ff',ink:'#1456f0'},
  {name:'绿色',accent:'#34a853',surface:'#e8f5e9',ink:'#237b42'},
  {name:'黄色',accent:'#d99904',surface:'#fbf4df',ink:'#865b03'},
  {name:'橙色',accent:'#ed6d0c',surface:'#fff3e5',ink:'#a44904'},
  {name:'红色',accent:'#f54a45',surface:'#fef0f0',ink:'#c02a26'},
  {name:'紫色',accent:'#8d55ed',surface:'#f5f0fe',ink:'#7a35f0'},
  {name:'青色',accent:'#14a89d',surface:'#e6f7f4',ink:'#087f76'},
  {name:'粉色',accent:'#e8529c',surface:'#fff0f6',ink:'#b83280'}
].map(Object.freeze));

// Keep the old ink presets as aliases for existing outlines.
const outlineChoices=[
  ['暖灰','#817b73'],
  ['雾蓝',DEFAULT_OUTLINE_COLOR],
  ['苔绿','#728373'],
  ['砂金','#938057'],
  ['陶棕','#a17b65'],
  ['砖红','#a36e66'],
  ['烟紫','#867698'],
  ['湖青','#678483'],
  ['藕粉','#9d788a']
].map(([name,value])=>({name,value}));
const outlineSwatches=new Map(outlineChoices.flatMap((choice,index)=>[
  [choice.value,choice],[COLOR_PRESETS[index].ink,choice]
]));

const tagFamilies=[
  ['石墨','#687786','#424e5e'],
  ['靛蓝','#5478c3','#385997'],
  ['湖蓝','#4a89ad','#286987'],
  ['青绿','#468f86','#247268'],
  ['松绿','#579069','#326d4c'],
  ['琥珀','#ac812b','#8a621c'],
  ['陶橙','#be754f','#9e4e31'],
  ['砖红','#be6158','#a04743'],
  ['莓粉','#b46388','#933f66'],
  ['烟紫','#876db1','#634a94']
];
const tagLevels=['柔和','强调'];
const tagChoices=tagLevels.flatMap((level,index)=>tagFamilies.map(([name,...tones])=>
  ({name,level,value:tones[index],bold:index===1})));
export const DEFAULT_TAG_COLOR=tagChoices[0].value;
const tagSwatches=new Map(tagChoices.map(choice=>[choice.value,choice]));
const previousFamilies=[0,1,4,5,6,7,9,3,8];
const previousTagSwatches=new Map(COLOR_PRESETS.map(({accent},index)=>[accent,tagChoices[previousFamilies[index]]]));
const frameChoices=tagFamilies.map(([name,value])=>({name,value}));
const frameSwatches=new Map(frameChoices.map(choice=>[choice.value,choice]));
for(const [index,{accent,surface}] of COLOR_PRESETS.entries()){
  const choice=frameChoices[previousFamilies[index]];
  frameSwatches.set(accent,choice);
  frameSwatches.set(surface,choice);
}

const legacyFamilies = [
  [['#74736c','#8c8981','#b8afa0'],['#e9e8e4'],0],
  [['#6284a0'],['#e0e9f1','#e0e4e6'],1],
  [['#668777'],['#e0eae2','#e5e5de'],2],
  [['#b18b50'],[],3],
  [['#9b8671','#b77d68'],['#eee5d5','#f1e2da','#e7e4db'],4],
  [['#9080a1'],['#e9e3ef'],6],
  [['#65898b','#738b91'],['#deebea'],7],
  [['#ad7e86'],['#f0e1e5'],8]
];
const oldColors = new Map();
for (const [accents,surfaces,index] of legacyFamilies) {
  for (const color of accents) oldColors.set(color,COLOR_PRESETS[index].accent);
  for (const color of surfaces) oldColors.set(color,COLOR_PRESETS[index].surface);
}

/** Restyle previous preset colors at display time, retaining the existing tag records. */
export function tagColorVisual(value){
  const color=hex(value)?value.toLowerCase():DEFAULT_TAG_COLOR;
  return tagSwatches.get(color)||previousTagSwatches.get(oldColors.get(color)||color)||{name:'当前颜色',value:color};
}
export function tagColorStyle(value){
  const {value:color,bold}=tagColorVisual(value);
  return '--tag-color:'+color+(bold?';--tag-fill:20%;--tag-edge:34%':'');
}

export function frameColorVisual(value){
  if(!hex(value))return frameChoices[0];
  const color=value.toLowerCase();
  return frameSwatches.get(color)||frameSwatches.get(oldColors.get(color))||{name:'当前颜色',value:color};
}

export function outlineColorVisual(value){
  const color=hex(value)?value.toLowerCase():DEFAULT_OUTLINE_COLOR;
  return outlineSwatches.get(color)||{name:'当前颜色',value:color};
}

/** Replace only former built-in colors. User-defined colors retain their value. */
export function applyProfessionalColors(input) {
  const data = JSON.parse(JSON.stringify(input));
  const update = row => {
    if (!row) return;
    for (const key of ['color','backgroundColor']) {
      const replacement = oldColors.get(row[key]?.toLowerCase());
      if (replacement) row[key] = replacement;
    }
  };
  for (const row of [...(data.tags||[]),...(data.frames||[]),...(data.quickBoards||[])]) {
    update(row);update(row.frameSync);
  }
  return data;
}

export function accentForSurface(value) {
  const current = COLOR_PRESETS.find(p=>p.surface.toLowerCase()===value.toLowerCase());
  if (current) return current.accent;
  const legacy = {'#e9e8e4':'#74736c','#e0e9f1':'#6284a0','#e0eae2':'#668777',
    '#eee5d5':'#9b8671','#f1e2da':'#b77d68','#e9e3ef':'#9080a1','#deebea':'#65898b','#f0e1e5':'#ad7e86'};
  return legacy[value.toLowerCase()] || value;
}

export function colorChoices(variant='accent'){
  if(variant==='tag')return tagChoices;
  if(variant==='frame')return frameChoices;
  if(variant==='outline')return outlineChoices;
  if(variant==='note')return [{name:'浅黄',value:NOTE_YELLOW},...colorChoices('surface')];
  const key=['accent','surface','ink'].includes(variant)?variant:'accent';
  return COLOR_PRESETS.map(p=>({name:p.name,value:p[key]}));
}

function pickerSwatch(value,variant){
  if(variant==='tag')return tagColorVisual(value);
  if(variant==='frame')return frameColorVisual(value);
  if(variant==='outline')return outlineColorVisual(value);
  return colorChoices(variant).find(option=>option.value.toLowerCase()===value.toLowerCase())||{name:'当前颜色',value};
}
const swatchLabel=option=>[option.level,option.name].filter(Boolean).join(' · ');
function swatchStyle(value,variant){
  if(variant==='frame')return '--frame-color:'+value;
  if(variant==='outline')return 'color:'+value;
  return 'background:'+value;
}

/** Keep existing custom colors intact until a user chooses a named replacement. */
export function colorPickerMarkup(value,attribute,id,label,options={}){
  if(!/^data-[a-z][a-z0-9-]*$/.test(attribute))throw Error('颜色控件属性无效');
  const variant=['accent','surface','ink','note','tag','frame','outline'].includes(options.variant)?options.variant:'accent';
  const selected=hex(value)?value:variant==='outline'?DEFAULT_OUTLINE_COLOR:colorChoices(variant)[0].value;
  const swatch=pickerSwatch(selected,variant);
  const key=attribute+':'+id+':'+(options.inputId||'');
  return '<span class="color-control preset-color-control" data-color-control>'+
    '<input type="hidden" data-color-value '+attribute+'="'+esc(id)+'"'+(options.name?' name="'+esc(options.name)+'"':'')+(options.inputId?' id="'+esc(options.inputId)+'"':'')+' value="'+esc(selected)+'">'+
    '<button type="button" class="preset-color-trigger" data-color-trigger data-color-key="'+esc(key)+'" data-color-variant="'+variant+'" data-color-label="'+esc(label)+'" aria-label="'+esc(label)+'" aria-haspopup="menu" aria-expanded="false" title="'+esc(label)+' · '+esc(swatchLabel(swatch))+'">'+
    '<span class="preset-color-dot" style="'+swatchStyle(swatch.value,variant)+'" aria-hidden="true"></span></button></span>';
}

/** Delegation survives app rerenders. The menu lives outside the transformed canvas. */
export function installColorPickers(){
  let current=null;
  const matchingTrigger=key=>[...document.querySelectorAll('[data-color-trigger]')].find(el=>el.dataset.colorKey===key);
  function close(restoreFocus=false){
    if(!current)return;
    const {menu,trigger,key}=current;current=null;
    trigger.setAttribute('aria-expanded','false');
    if(typeof menu.hidePopover==='function'&&menu.matches(':popover-open'))menu.hidePopover();
    menu.remove();
    if(restoreFocus)(trigger.isConnected?trigger:matchingTrigger(key))?.focus({preventScroll:true});
  }
  function position(){
    if(!current)return;
    const {menu,trigger}=current;
    if(!trigger.isConnected){close();return;}
    const r=trigger.getBoundingClientRect(),width=menu.offsetWidth,height=menu.offsetHeight;
    menu.style.left=Math.max(8,Math.min(r.left,window.innerWidth-width-8))+'px';
    const below=r.bottom+7;
    menu.style.top=Math.max(8,Math.min(below+height<=window.innerHeight-8?below:r.top-height-7,window.innerHeight-height-8))+'px';
  }
  function open(trigger){
    if(current?.trigger===trigger){close(true);return;}
    close();
    const input=trigger.closest('[data-color-control]')?.querySelector('[data-color-value]');
    if(!input)return;
    const menu=document.createElement('div');menu.className='preset-color-menu';menu.dataset.colorMenu='';menu.setAttribute('role','menu');menu.setAttribute('aria-label',trigger.dataset.colorLabel||'选择颜色');
    const variant=trigger.dataset.colorVariant,tag=variant==='tag',choices=colorChoices(variant),selected=pickerSwatch(input.value,variant);
    menu.dataset.colorVariant=variant;
    const custom=!choices.some(p=>p.value.toLowerCase()===selected.value.toLowerCase())&&hex(selected.value);
    const option=p=>'<button type="button" class="preset-color-option" role="menuitemradio" aria-label="'+esc(swatchLabel(p))+'" aria-checked="'+(p.value.toLowerCase()===selected.value.toLowerCase())+'" data-color-choice="'+p.value+'">'+
      (tag?'<span class="tag-color-swatch" style="'+tagColorStyle(p.value)+'">'+esc(p.name)+'</span>':
        '<span class="preset-color-sample" style="'+swatchStyle(p.value,variant)+'" aria-hidden="true"></span><span>'+esc(p.name)+'</span>')+
      '<span class="preset-color-check" aria-hidden="true">✓</span></button>';
    if(tag){
      menu.classList.add('tag-color-menu');
      menu.innerHTML=(custom?'<div class="tag-color-current">'+option(selected)+'</div>':'')+
        tagLevels.map(level=>'<div role="group" aria-label="'+level+'"><div class="tag-color-level" aria-hidden="true">'+level+'</div>'+
          choices.filter(p=>p.level===level).map(option).join('')+'</div>').join('');
    }else menu.innerHTML=(custom?[selected,...choices]:choices).map(option).join('');
    const hasPopover=typeof menu.showPopover==='function';
    if(hasPopover)menu.setAttribute('popover','manual');
    // Stay inside a modal's non-inert subtree even when the menu enters the top layer.
    (trigger.closest('dialog[open]')||document.body).append(menu);
    current={menu,trigger,input,key:trigger.dataset.colorKey};trigger.setAttribute('aria-expanded','true');
    if(hasPopover)menu.showPopover();
    position();
    (menu.querySelector('[aria-checked="true"]')||menu.querySelector('button')).focus({preventScroll:true});
  }
  const click=e=>{
    const choice=e.target.closest('[data-color-choice]');
    if(choice&&current?.menu.contains(choice)){
      e.preventDefault();e.stopImmediatePropagation();
      const {input,trigger,key}=current,value=choice.dataset.colorChoice;
      if(!hex(value))return;
      close();
      if(value.toLowerCase()!==input.value.toLowerCase()){
        input.value=value;
        const variant=trigger.dataset.colorVariant,swatch=pickerSwatch(value,variant);
        trigger.querySelector('.preset-color-dot').style.cssText=swatchStyle(swatch.value,variant);
        trigger.title=(trigger.dataset.colorLabel||'选择颜色')+' · '+swatchLabel(swatch);
        input.dispatchEvent(new Event('change',{bubbles:true}));
      }
      (trigger.isConnected?trigger:matchingTrigger(key))?.focus({preventScroll:true});
      return;
    }
    const trigger=e.target.closest('[data-color-trigger]');
    if(trigger){e.preventDefault();e.stopImmediatePropagation();open(trigger);}
  };
  const pointer=e=>{if(current&&!current.menu.contains(e.target)&&!current.trigger.contains(e.target))close();};
  const keydown=e=>{
    if(!current)return;
    if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close(true);return;}
    if(e.key==='Tab'){close(true);return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    e.preventDefault();e.stopImmediatePropagation();
    const buttons=[...current.menu.querySelectorAll('[data-color-choice]')],index=buttons.indexOf(document.activeElement);
    const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
    buttons[next].focus({preventScroll:true});
  };
  document.addEventListener('click',click,true);document.addEventListener('pointerdown',pointer,true);document.addEventListener('keydown',keydown,true);
  window.addEventListener('resize',position);document.addEventListener('scroll',position,true);
  return()=>{close();document.removeEventListener('click',click,true);document.removeEventListener('pointerdown',pointer,true);document.removeEventListener('keydown',keydown,true);window.removeEventListener('resize',position);document.removeEventListener('scroll',position,true);};
}
