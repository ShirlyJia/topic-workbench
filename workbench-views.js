import {isHistoryProject} from './project-lifecycle.js';
import {DEFAULT_HISTORY_FILTER,resultsTimelineMarkup} from './results-timeline.js';
import {mountRichEditors, flushRichEditors, destroyRichEditors} from './rich-text.js?v=20261030-card-preview';
import {colorPickerMarkup} from './color-presets.js';
import {createScheduleView} from './schedule-view.js';
import {deliveryCases} from './delivery-model.js';
import {deliveryPageMarkup} from './delivery-view.js';

const $ = id => document.getElementById(id);
export function colorControl(value, attribute, id, label) {
  const variant=attribute==='data-tag-color'?'tag':attribute==='data-frame-color'?'frame':'accent';
  return colorPickerMarkup(value,attribute,id,label,{variant});
}

export function createWorkbenchViews(api) {
  const {getState,openProject,canMaintain,matches} = api;
  const schedule=createScheduleView($('workbenchView'),{...api,flush:()=>flush()&&api.flush()});
  let historyFilter=DEFAULT_HISTORY_FILTER;
  function flush(){
    const view=$('workbenchView');
    if(!flushRichEditors(view))return false;
    for(const el of view.querySelectorAll('[data-timeline-pid][data-pending]')){
      if(!api.commitInline(el))return false;
    }
    return true;
  }
  function renderNav(){
    const state=getState();
    $('resultsCount').textContent=state.projects.filter(isHistoryProject).length;
    const overdue=deliveryCases(state).filter(r=>r.state.kind==='overdue'&&!r.removed).length;
    $('deliveryCount').textContent=overdue;$('deliveryCount').hidden=!overdue;
    for(const [id,selected] of [['canvasNav',state.display==='canvas'&&!document.body.classList.contains('list-view')],['listView',document.body.classList.contains('list-view')],['scheduleNav',state.display==='schedule'],['resultsNav',state.display==='results'],['deliveryNav',state.display==='delivery']]){
      $(id).classList.toggle('active',selected);selected?$(id).setAttribute('aria-current','page'):$(id).removeAttribute('aria-current');
    }
  }
  function render(){
    if(!flush())return;
    destroyRichEditors($('workbenchView'));
    renderContent();
    api.afterRender?.();
  }
  function renderContent(){
    const state=getState(),view=$('workbenchView');
    view.hidden=!['results','delivery','schedule'].includes(state.display);if(view.hidden)return;
    if(state.display==='schedule'){schedule.render();return;}
    if(state.display==='delivery'){
      const focused=view.querySelector('[data-delivery-filter]:focus')?.dataset.deliveryFilter;
      view.innerHTML=deliveryPageMarkup(state,{filter:state.deliveryFilter,query:state.deliveryQuery,editable:canMaintain()});
      if(focused)view.querySelector('[data-delivery-filter="'+focused+'"]')?.focus({preventScroll:true});
      return;
    }
    renderResults(view);
  }
  function renderResults(view){
    view.innerHTML=resultsTimelineMarkup(getState(),matches,historyFilter,{editable:canMaintain()});
    if(canMaintain())mountRichEditors(view,{onCommit:api.commitInline,onError:api.notify});
  }

  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-project-open],[data-reopen-project],[data-history-filter]');if(!b)return;
    if(b.hasAttribute('data-history-filter')){
      if(!flush())return;
      const filter=b.dataset.historyFilter;
      historyFilter=historyFilter===filter?'all':filter;
      render();
      $('workbenchView').scrollTop=0;
      $('workbenchView').querySelector('[data-history-filter="'+filter+'"]')?.focus({preventScroll:true});
      return;
    }
    if(b.hasAttribute('data-project-open')){
      if(openProject(b.dataset.projectOpen)&&b.hasAttribute('data-edit-teams')){
        $('detailBody').querySelector('.project-teams input')?.focus();
      }
      return;
    }
    if(b.hasAttribute('data-reopen-project')){if(canMaintain()&&flush())api.reopen(b.dataset.reopenProject);return;}
  });
  return {render,renderNav,flush,historyFilter:()=>historyFilter,setHistoryFilter:filter=>{historyFilter=filter;render();}};
}
