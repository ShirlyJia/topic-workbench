import {esc} from './stage-settings.js';
import {validWorkLink} from './schedule-stages.js';
import {quickTransfer} from './pipeline-quick.js';
import {targets,tracks,actionNames,launchLabel,nextMonth} from './pipeline-model.js';

const titles={
  grade:'立项定级',record:'核实原结论',back:'转回基模',scene:'转算法验证',prepare:'提交交接',
  receive:'工程签收',missing:'退回补件',retest:'退回补验',schedule:'工程排期',ship:'完成交付',
  verify:'核对验收结果',resolve:'确认裁决',retry:'安排补验',next:'安排下一轮',long:'转长期跟踪',
  submit:'提交验收',publish:'提交成果'
};
const heading=(intent,values)=>{
  if(intent.action==='retest'&&intent.recheck)return '退回核验';
  if(intent.then==='submit')return '提交验收';
  if(intent.then==='prepare')return '核实并提交交接';
  if(intent.action==='plan'&&intent.repair)return '补充研发计划';
  if(intent.action==='plan'&&intent.fromIntake)return launchLabel;
  if(intent.action==='plan')return values.track?'转入'+tracks[values.track]:'确认开研';
  if(intent.decision&&intent.label)return intent.zone==='package'?'转入算法交付':intent.label;
  return titles[intent.action]||actionNames[intent.action];
};
const confirmText=(intent,q)=>{
  if(q.choosing)return '选择计划';
  if(intent.then)return heading(intent,q.values);
  if(intent.action==='plan')return intent.repair?'保存计划':'开始研发';
  if(['verify','resolve'].includes(intent.action))return '确认结果';
  return titles[intent.action]||actionNames[intent.action];
};
const read=form=>Object.fromEntries([...form.querySelectorAll('[name]')].filter(x=>!x.disabled).map(x=>
  [x.name,x.type==='checkbox'?x.checked:x.value.trim()]));
export const startWarning='<p class="pq-confirm" data-start-warning role="status" hidden>已超过一个月。没有可复核结果时，需转回基模。</p>';
export function checkStart(form){
  const warning=form.querySelector('[data-start-warning]');
  if(!warning)return;
  const algo=form.querySelector('[name=algorithmStart]');
  const boundary=nextMonth(algo.value||form.querySelector('[name=start]')?.value);
  warning.hidden=algo.disabled||!boundary||boundary>=algo.max;
}
function input(f,value){
  const {key,label,type,options,picks=[]}=f;
  if(type==='check')return `<label class="pq-check pq-wide"><input type="checkbox" name="${key}" ${value===true?'checked':''} required>${esc(label)}</label>`;
  const common=`name="${key}" required`;
  const props=type==='date'?`${f.min?'min="'+esc(f.min)+'"':''} ${f.max?'max="'+esc(f.max)+'"':''}`:
    type==='person'?'list="pl-people" data-pl-person maxlength="80" autocomplete="off"':
    type==='round'?'inputmode="numeric" maxlength="4" pattern="[1-9][0-9]{0,3}"':'maxlength="2000"';
  const field=type==='select'?`<select ${common}><option value="">请选择</option>${Object.entries(options).map(([k,t])=>
    `<option value="${esc(k)}" ${k===value?'selected':''}>${esc(t)}</option>`).join('')}</select>`:
    type==='note'?`<textarea ${common} rows="2" maxlength="2000">${esc(value)}</textarea>`:
    `<input ${common} type="${type==='date'?'date':'text'}" ${props} value="${esc(value)}">`;
  const wide=type==='note'||['expect','planId','decision','work','receipt','evidence','reason','restart'].includes(key);
  const buttons=picks.length?`<div class="pq-picks">${picks.map(([v,t])=>`<button type="button" data-pq-fill="${key}" data-value="${esc(v)}" title="${esc(t)}">${esc(t)}</button>`).join('')}</div>`:'';
  const warning=key==='algorithmStart'?startWarning:'';
  return `<div class="pq-field${wide?' pq-wide':''}"><label class="form-field"><span>${esc(label)}</span>${field}</label>${buttons}${warning}</div>`;
}
function contextBlock(context=[]){
  const lines=[],links=[];
  for(const {label,text} of context){
    if(validWorkLink(text)&&/^https?:\/\/\S+$/i.test(text)){
      links.push(`<a href="${esc(text)}" target="_blank" rel="noopener noreferrer" title="${esc(text)}">${esc(label)} ↗</a>`);
    }else lines.push(`<div><b>${esc(label)}</b>${esc(text)}</div>`);
  }
  if(links.length)lines.push(`<div class="pq-links">${links.join('')}</div>`);
  return lines.length?`<div class="pq-context">${lines.join('')}</div>`:'';
}
function render(r,intent,q){
  const {fields,values,summary,confirmations}=q;
  const facts=[...new Set(summary.filter(Boolean))];
  const destination=['plan','next'].includes(intent.action)&&values.dest?`<label class="pq-dest">验收后<select name="dest" aria-label="达标去向">${Object.entries(targets).map(([key,name])=>
    `<option value="${key}" ${values.dest===key?'selected':''}>${name}</option>`).join('')}</select></label>`:'';
  const agreement=values.dest?[values.reviewer&&values.reviewer+' 验收',!destination&&targets[values.dest],
    values.limit&&'最多补验 '+values.limit+' 次',!facts.includes(values.standard)&&values.standard]
    .filter(Boolean).map(t=>`<span>${esc(t)}</span>`).join(''):'';
  const line=facts.join('　·　');
  const details=!agreement&&line&&line.length<24?`<div class="pq-facts">${esc(line)}</div>`:facts.length||agreement?`<details class="pq-facts"><summary>${esc(line||'查看验收约定')}</summary><div>${facts.map(x=>'<span>'+esc(x)+'</span>').join('')}${agreement}</div></details>`:'';
  return `<div class="pq-name">${esc(r.p.name)}</div>${details}${contextBlock(q.context)}
    ${confirmations.map(t=>`<p class="pq-confirm">${esc(t)}</p>`).join('')}
    ${fields.length?`<div class="pq-grid">${fields.map(f=>input(f,f.key==='planId'?q.selectedPlan:values[f.key])).join('')}</div>`:''}
    <div class="pq-bottom">${destination||'<span></span>'}<button type="button" data-pq-edit>更多设置</button></div>`;
}

// A click is still a deliberate way to review or change the carried values.
// Only a drag onto one unambiguous target may bypass the dialog.
export function quickEditor({api,r,intent,state,commit,full,setupPeople,ensureCurrent}){
  const m=r.p.pipeline||{};
  if(intent.action==='plan'&&m.step==='work')intent={...intent,repair:true};
  if(intent.action==='retest'&&m.standard&&m.finding&&m.evidence)intent={...intent,recheck:true};
  const initial=quickTransfer(state,r,intent);
  if(!initial)return false;
  const direct=initial.direct&&intent.drag===true;
  let error='';
  if(direct){
    try{commit(initial.values,true);return true}
    catch(e){error=e.message}
  }
  let edits={},q=initial;
  const current=()=>quickTransfer(ensureCurrent(),r,intent,edits);
  const headingText=heading(intent,q.values);
  api.editor(headingText,`<div class="pl-form pq-form"><div data-pq-body>${render(r,intent,q)}</div><datalist id="pl-people"></datalist></div>`,()=>{
    edits={...edits,...read(form)};
    const final=current();
    if(final.choosing)throw Error('请选择本轮计划');
    const missing=final.fields.find(f=>!edits[f.key]);
    if(missing)throw Error('请填写'+missing.label);
    return commit(final.values,false);
  },confirmText(intent,q));
  const form=document.querySelector('#editorFields .pq-form'),body=form.querySelector('[data-pq-body]');
  const message=document.getElementById('editorError');
  const submit=document.getElementById('editorSubmit');
  const reset=()=>{
    body.innerHTML=render(r,intent,q);
    document.getElementById('editorTitle').textContent=heading(intent,q.values);
    submit.disabled=!!q.choosing;submit.textContent=confirmText(intent,q);
    checkStart(body);
  };
  checkStart(body);
  if(q.choosing)submit.disabled=true;
  if(error){message.hidden=false;message.textContent=error}
  setupPeople(form,state,api,r);
  form.addEventListener('click',event=>{
    const control=event.target.closest('button');
    if(!control)return;
    if(control.hasAttribute('data-pq-edit')){
      edits={...edits,...read(form)};
      try{
        const next=current();
        if(next.choosing)full();
        else full({...next.values,...read(form)});
      }catch(e){message.hidden=false;message.textContent=e.message}
      return;
    }
    if(!control.dataset.pqFill)return;
    const field=form.querySelector('[name="'+control.dataset.pqFill+'"]');
    field.value=control.dataset.value;
    field.dispatchEvent(new Event('input',{bubbles:true}));
    if(field.name==='ddl')field.dispatchEvent(new Event('change',{bubbles:true}));
    if(field.isConnected)field.focus();
  });
  form.addEventListener('input',e=>{
    message.hidden=true;
    if(e.target.name==='algorithmStart')checkStart(body);
  });
  form.addEventListener('change',event=>{
    const name=event.target.name;
    if(!['planId','priority','decision','track','ddl'].includes(name))return;
    const visible=read(form);
    edits={...edits,...visible};
    if(name==='track'&&!r.p.researchCycle?.startDate){
      const start=visible.start??visible.algorithmStart;
      if(start!==undefined)edits.start=edits.algorithmStart=start;
    }
    if(name==='planId')edits={planId:edits.planId};
    try{
      const next=current();
      // Editing a confirmed date can reveal a required change reason.
      if(name==='ddl'&&next.fields.some(f=>f.key==='reason')===q.fields.some(f=>f.key==='reason'))return;
      q=next;q.selectedPlan=edits.planId;reset();
    }catch(e){message.hidden=false;message.textContent=e.message}
  });
  return true;
}
