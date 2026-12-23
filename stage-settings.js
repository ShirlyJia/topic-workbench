import {stages,stageNames,stageColumns,stageRule,validateColumns} from './schedule-stages.js';

export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const opt=(id,name,selected)=>`<option value="${id}"${selected?' selected':''}>${esc(name)}</option>`;
const flag=(key,title,value)=>`<label><input type="checkbox" data-flag="${key}"${value?' checked':''}>${title}</label>`;
function checks(phase,rule){
  const requirements={
    handoff:'确认接手需提供工程接手人、交接链接和依据。',
    engineering:'正式排期需提供优先级、负责人、工作项和开工日。',
    ended:'确认结束需选择去向并填写结果或原因。'
  };
  return `<div class="sb-flags">${rule.flexible?
    flag('owner','进入时填负责人',rule.owner)+flag('note','进入时填说明',rule.note):
    `<span>${requirements[phase]}</span>`}
    ${phase==='ended'?'':flag('exitNote','转出时填说明',rule.exitNote)}</div>`;
}
function readColumn(el){
  const id=el.dataset.config,phase=el.querySelector('select')?.value;
  const result={id,name:el.querySelector('[data-column-name]').value.trim(),...(phase?{phase}:{})};
  const rule={},defaults=stageRule(phase||id);
  for(const input of el.querySelectorAll('[data-guide]')){
    if(input.value.trim())rule[input.dataset.guide]=input.value.trim();
  }
  for(const input of el.querySelectorAll('[data-flag]')){
    if(input.checked!==defaults[input.dataset.flag])rule[input.dataset.flag]=input.checked;
  }
  if(Object.keys(rule).length)result.rule=rule;
  return result;
}
export function editColumns({getState,editor,update,canMaintain},{focus,after,rulesFor}={}){
  const config=stageColumns(getState().scheduleStages),initial=JSON.stringify(config);
  const defaults=stageNames();
  const occupied=id=>getState().projects.some(p=>p.scheduleStage?.column===id||p.scheduleDraft?.id===id);
  function row(c){
    const {id,name,phase}=c;
    const locked=phase&&occupied(id),rule=stageRule(id,[c]);
    return `<div data-config="${id}">
      ${phase?`<select aria-label="对应流程"${locked?' disabled title="移出全部项目后可调整流程"':''}>${stages.filter(s=>s.id!=='ended').map(s=>opt(s.id,s.name,s.id===phase)).join('')}</select>`:`<span>${defaults[id]}</span>`}
      <input data-column-name aria-label="${esc(defaults[id]||'自定义阶段')}的显示名称" placeholder="阶段名称" value="${esc(name)}" maxlength="16" required>
      <button type="button" data-edit-rule aria-expanded="false" aria-controls="rule-${id}" aria-label="编辑${esc(name)}规则">规则${c.rule?' ·':''}</button>
      <button type="button" data-shift="-1" aria-label="向左移">↑</button><button type="button" data-shift="1" aria-label="向右移">↓</button>
      ${phase?`<button type="button" data-remove-column aria-label="移除空阶段"${locked?' disabled title="请先移出该阶段的项目"':''}>×</button>`:''}
      <div class="sb-guide" id="rule-${id}" hidden>
        <label class="form-field"><span>进入条件</span><textarea rows="2" data-guide="enter" maxlength="600" placeholder="例如，离线评测通过，准备好复现材料">${esc(rule.enter)}</textarea></label>
        <label class="form-field"><span>${id==='ended'?'归档说明':'转出条件'}</span><textarea rows="2" data-guide="leave" maxlength="600" placeholder="${id==='ended'?'如何记录最终结果':'例如，工程确认接口和样例后转交'}">${esc(rule.leave)}</textarea></label>
        <div data-checks>${checks(phase||id,rule)}</div>
      </div>
    </div>`;
  }
  editor('管理阶段',`<p class="sb-explain">点「规则」写交接要求。文字会在流转时提示，勾选项在正式确认时检查。</p>
    <div class="sb-config-head"><span>对应流程</span><span>显示名称</span></div>
    <div class="sb-config">${config.map(row).join('')}</div>
    <div class="sb-config-tools"><button type="button" class="sb-reset" data-new-column>＋ 新增阶段</button>
    <button type="button" class="sb-reset" data-reset-columns>恢复默认名称和顺序</button></div>`,()=>{
    if(!canMaintain()||JSON.stringify(stageColumns(getState().scheduleStages))!==initial)throw Error('阶段配置已更新，请重新打开');
    const next=[...box.children].map(readColumn);
    validateColumns(next);
    for(const c of config)if(c.phase&&occupied(c.id)&&!next.some(s=>s.id===c.id&&s.phase===c.phase))throw Error('请先移出该阶段内的项目');
    if(JSON.stringify(next)===initial)return true;
    const ok=update(()=>{getState().scheduleStages=next;},'已更新阶段和规则',{rollbackOnSaveFailure:true});
    if(ok&&inserted)document.querySelector(`[data-lane="${inserted}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});
    return ok;
  });
  const box=document.querySelector('#editorFields .sb-config');
  let inserted;
  function expand(el){
    const opening=el.querySelector('.sb-guide').hidden;
    for(const row of box.children){
      const show=opening&&row===el;
      row.querySelector('.sb-guide').hidden=!show;
      row.querySelector('[data-edit-rule]').setAttribute('aria-expanded',String(show));
    }
    if(opening)el.scrollIntoView({block:'nearest'});
  }
  const add=id=>{
    inserted='custom-'+crypto.randomUUID();
    const el=box.querySelector(`[data-config="${id}"]`)||box.lastElementChild;
    const phase=el.querySelector('select')?.value||el.dataset.config;
    el.insertAdjacentHTML('afterend',row({id:inserted,name:'',phase:phase==='ended'?'research':phase}));
    expand(el.nextElementSibling);
    el.nextElementSibling.querySelector('[data-column-name]').focus();
  };
  box.addEventListener('change',e=>{
    if(!e.target.matches('select'))return;
    const phase=e.target.value,row=e.target.closest('[data-config]');
    const next=stageRule(phase);
    next.exitNote=row.querySelector('[data-flag=exitNote]').checked;
    row.querySelector('[data-checks]').innerHTML=checks(phase,next);
    if(row.querySelector('.sb-guide').hidden)expand(row);
  });
  box.addEventListener('click',e=>{
    const button=e.target.closest('button');if(!button)return;
    const el=button.parentNode;
    if(button.hasAttribute('data-edit-rule'))return expand(el);
    if(button.hasAttribute('data-remove-column')){el.remove();return;}
    if(button.dataset.shift==='-1')el.previousElementSibling?.before(el);
    else el.nextElementSibling?.after(el);
    button.focus();
  });
  box.nextElementSibling.querySelector('[data-new-column]').onclick=()=>add('research');
  box.nextElementSibling.querySelector('[data-reset-columns]').onclick=()=>{
    const custom=[...box.querySelectorAll('[data-remove-column]')].map(b=>b.parentNode);
    for(const {id,name} of stages){
      const el=box.querySelector(`[data-config="${id}"]`);
      el.querySelector('[data-column-name]').value=name;box.append(el);
    }
    box.lastElementChild.before(...custom);
  };
  if(after)add(after);
  if(focus)box.querySelector(`[data-config="${focus}"] [data-column-name]`)?.select();
  if(rulesFor)expand(box.querySelector(`[data-config="${rulesFor}"]`));
}
