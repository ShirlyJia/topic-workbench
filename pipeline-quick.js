// A drop supplies a destination, never a result, an approval or a receipt.
// Derive the smallest set of questions from the same card used for transition().
import {priorities,targets,tracks,stageFields,actionNames,launchLabel,waitingBefore,canRetry,reviewerOf} from './pipeline-model.js';
import {planDefaults,planDates,savedStandard,meaningful,oneName,references} from './pipeline-reuse.js';
import {todayDate,isDeliveryDate} from './delivery-model.js';
import {validWorkLink} from './schedule-stages.js';
import {planPeople} from './plan-follow-up.js';
import {projectAssignees} from './project-assignee.js';
import {priorityOptions as levels} from './project-priorities.js';

const cleanName=s=>oneName([{name:s}]);
const day=d=>isDeliveryDate(d)?d:'';
const link=s=>validWorkLink(s)?s:'';
const choice=(all,k)=>Object.hasOwn(all,k)?k:'';
const distinct=xs=>[...new Set(xs.filter(Boolean))];
const same=(x,y)=>x&&y&&x.normalize('NFKC').replace(/\s/g,'').toLowerCase()===y.normalize('NFKC').replace(/\s/g,'').toLowerCase();
const reasons={
  freeze:'冻结原因',resume:'恢复条件与下一步',withdraw:'撤回原因',missing:'需要补齐的材料',
  cancel:'撤销排期的原因',requeue:'重新排期的原因',ship:'交付版本和验收结果',stop:'停止投入的原因',
  updateLong:'本次进展',retest:'复现差异与补验要求',reschedule:'改期原因'
};
const asPairs=items=>items.map(n=>[n,n]);
const uniqueNames=people=>distinct((people||[]).map(o=>cleanName(o.name)));
const staleDate=(v,min)=>day(v)&&v>=min?v:'';

// Only formal handovers write "… · finding · kit". Never mine links from
// arbitrary feedback, evidence, manual board moves or an older unrelated item.
function previousKit(p){
  const event=p.scheduleHistory?.findLast(e=>e.pipelineAction===actionNames.prepare||e.pipelineAction===actionNames.next);
  if(event?.pipelineAction!==actionNames.prepare||event.toNode!=='accept'||!event.note?.includes(' 交付给 '))return '';
  const parts=event.note.split(' · ');
  const url=parts.at(-1);
  return parts.length>=3&&/^https?:\/\/[^\s]+$/i.test(url)?link(url):'';
}
function priorOwner(p,node){
  const actions=['plan','amend','next','retry','back','scene'].map(k=>actionNames[k]);
  const event=p.scheduleHistory?.findLast(e=>e.toNode===node&&(e.pipelineAction===launchLabel||actions.includes(e.pipelineAction)));
  return cleanName(event?.owners);
}
function datePicks(p,plan,min){
  const choices=new Map(),nodes=p.flow?.nodes||[];
  const add=(date,label)=>{if(staleDate(date,min)&&!choices.has(date))choices.set(date,date+' · '+label)};
  add(plan?.targetDate,'期望日');
  const current=nodes.findIndex(n=>n.id===p.flow.currentId);
  if(current>=0)for(const n of nodes.slice(current+1)){
    if(!n.closesProject)add(n.estimatedDate,'节点 '+n.title);
    if(choices.size>=3)break;
  }
  return [...choices];
}

export function quickTransfer(state,r,intent,edits={},today=todayDate()){
  const {p,info}=r,m=p.pipeline||{},action=intent.action,then=intent.then;
  const values={},fields=[],summary=[],confirmations=[];
  const selected=key=>Object.hasOwn(edits,key);
  const set=(key,original)=>values[key]=selected(key)?edits[key]:original??'';
  const field=(key,label,type='text',extra={})=>fields.push({key,label:label||stageFields[key],type,...extra});
  const need=(key,original,label,type,extra)=>{
    const value=set(key,original);
    if(!original||selected(key))field(key,label,type,extra);
    return value;
  };
  const person=(key,original,label,people=[])=>need(key,cleanName(original),label,'person',{picks:asPairs(people)});
  const date=(key,d,label)=>need(key,day(d),label,'date');
  const note=(label,original='',picks=[])=>need('note',original,label,'note',{picks});
  const priority=()=>need('priority',choice(levels,r.priority),'优先级','select',{options:levels});
  const draft=p.scheduleDraft,stage=p.scheduleStage;
  const team=uniqueNames([...(draft?.owners||[]),...(draft?.otherOwners||[]),...(stage?.owners||[]),...(info.current?.assignees||[]),...projectAssignees(p)]);
  const people=distinct([...team,...r.people.map(cleanName)]);
  const ownerFor=(f,plan)=>{
    // Multiple people on the selected item are not an instruction to pick the first one.
    if(m.owner&&(!plan||m.planId===plan.id))return m.owner;
    if(!f.owner)return '';
    if(info.role||m.planId&&m.planId===plan?.id&&info.lead)return f.owner;
    const group=[draft?.owners,stage?.owners,plan&&planPeople(plan),info.current?.assignees,projectAssignees(p)].find(g=>g?.length);
    return group&&!oneName(group)?'':f.owner;
  };
  const oldKit=action==='prepare'||action==='verify'||action==='resolve'?previousKit(p):'';
  const evidence=(key,initial,title)=>{
    const picks=new Map(references(p,key).map(x=>[x.url,x.title]));
    if(key==='kit'&&oldKit){
      picks.delete(oldKit);
      return need(key,initial,title,'text',{picks:[[oldKit,'沿用上次交接材料'],...picks]});
    }
    if(key==='work'&&link(m.receipt))picks.set(m.receipt,'用签收链接作工作项');
    return need(key,initial,title,'text',{picks:[...picks]});
  };
  const finding=(key='finding')=>{
    const current=meaningful(m.finding);
    const record=meaningful(p.result);
    const saved=action==='record'||!m.step?record:'';
    const picks=[[record,'原卡结论'],[meaningful(r.plan?.note),'本轮计划备注']].filter(([v])=>v);
    need(key,current||saved,action==='record'?'已验收结论':'可复核结论','note',{picks});
  };
  const contacts=()=>{
    const assigned=info.algorithmOwner||(m.track==='algorithm'?m.owner:'');
    const sole=action==='record'&&!assigned&&p.participatingTeams?.length===1&&p.participatingTeams[0]==='algorithm'&&
      people.length===1&&people[0]===info.projectName&&!same(info.projectName,info.contact)?info.projectName:'';
    if(sole)confirmations.push('请确认原卡负责人 '+sole+' 负责算法交付');
    const sender=person('algorithmOwner',assigned||sole,'算法交付人',team);
    const receiver=cleanName(info.contact);
    person('contact',same(sender,receiver)?'':receiver,'工程对接人',team.filter(n=>!same(n,sender)));
    if(sender&&receiver&&!same(sender,receiver))summary.push(sender+' → '+receiver);
    else if(sender&&!selected('algorithmOwner'))summary.push(sender+' 交付');
  };
  const planning=['plan','grade','retry','next'].includes(action);
  if(planning){
    const {plans}=info,fresh=['retry','next'].includes(action);
    if(plans.choose||plans.broken){
      const options=Object.fromEntries(plans.open.map(q=>[q.id,(meaningful(q.title)||'未命名计划')+(q.estimatedDate?' · '+q.estimatedDate:'')]));
      options['@new']='另建计划';
      field('planId',plans.broken?'原计划已移除，请重新关联':'选择本轮计划','select',{options});
      if(!selected('planId')||!Object.hasOwn(options,edits.planId)){
        return {values,fields,summary,confirmations,direct:false,choosing:true};
      }
    }
    const plan=selected('planId')?plans.open.find(q=>q.id===edits.planId)||null:r.plan;
    values.planId=plan?.id||'';
    const f=planDefaults(r,action,plan);
    const rank=priority();
    const owner=person('owner',ownerFor(f,plan),'负责人',distinct([...uniqueNames(plan?planPeople(plan):[]),...team]));
    // Only a conflicting numbered follow-up needs an explicit correction.
    if(action==='next'&&m.round&&!f.round)need('round','','下一轮轮次','round');
    else set('round',f.round);
    const planningDay=action==='grade'?'':p.researchCycle?.startDate||(!r.draft&&r.phase==='inbox'?today:'');
    const ddl=date('ddl',staleDate(f.ddl,planningDay),'预计完成日期');
    if(!ddl||selected('ddl'))fields.at(-1).picks=datePicks(p,plan,planningDay);
    if(ddl&&ddl===f.ddl&&(!plan?.dateConfirmed||f.fromFlow)){
      confirmations.push('确认后，'+(f.fromFlow?'节点日期':'预计日期')+' '+ddl+' 将作为本轮交期。');
    }
    const goal=need('expect',meaningful(f.expect),'本轮目标');
    if(!goal&&meaningful(p.name))fields.at(-1).picks=[[p.name,'采用项目名称']];
    if(plan?.dateConfirmed&&ddl&&ddl!==plan.estimatedDate)need('reason','','改期原因');
    if(owner&&!selected('owner'))summary.push(owner);
    if(rank&&!selected('priority'))summary.push(levels[rank]+(values.round&&!selected('round')?' 第 '+values.round+' 轮':''));
    else if(values.round&&!selected('round'))summary.push('第 '+values.round+' 轮');
    if(ddl&&!selected('ddl')&&!confirmations.length)summary.push(ddl);
    if(action!=='grade'){
      const track=r.confirmedTrack||intent.track||(!intent.fromIntake&&(r.draft||m.track)?r.track:'');
      need('track',track,'研发方向','select',{options:tracks});
      if(track&&intent.fromIntake)summary.push(tracks[track]);
      const {existing,start,askAlgorithm}=planDates(r,action,today);
      if(values.track==='algorithm'&&askAlgorithm){
        set('algorithmStart',selected('start')&&!existing?edits.start:start);
        // A suggested historical day must remain visible and require a click
        // on the confirm button, even when all other facts are available.
        if(existing||!start||selected('algorithmStart')||selected('start')){
          field('algorithmStart','开始日期','date',{min:existing,max:today});
        }
        if(!existing)values.start=values.algorithmStart;
      }else if(!existing){
        need('start',start,'开始日期','date',{max:r.algorithmStart||today});
      }
      if(fresh&&!m.algorithmStart)values.algorithmStart=today;
      values.reviewer=reviewerOf(m);
      values.standard=savedStandard(m,action)||goal;
      values.limit=String(m.limit??'').trim();
      values.dest=choice(targets,edits.dest)||choice(targets,m.dest)||'transfer';
      values.stopRule=m.stopRule||'';
    }
    if(goal&&!selected('expect'))summary.push(goal);
  }else if(action==='record'){
    priority();
    person('reviewer',reviewerOf(m),'原验收人',team);contacts();
  }else if(action==='verify'||action==='resolve'){
    const options={pass:'达标 → '+targets[m.dest],...(canRetry(m)?{retry:'退回补验'}:{}),freeze:'冻结',stop:'终止',...(action==='verify'?{dispute:'发起裁决'}:{})};
    const decision=need('decision',choice(options,intent.decision),'验收结果','select',{options});
    if(intent.decision)summary.push(options[decision]);
    if(m.reviewer)summary.push(m.reviewer+' 验收');
    if(action==='resolve')person('lead','','裁决人');
    if(decision==='pass'&&m.dest==='transfer')contacts();
    if(decision==='pass'&&['paper','product'].includes(m.dest)){
      person('writer',m.writer,'成果负责人',team);
      date('writerDate','','提交日期');
      need('after','','验证通过后','select',{options:{finish:'研究结项',transfer:'交给工程'}});
    }
    const picks=decision==='retry'&&m.question?[[m.question,'沿用工程补验要求']]:[];
    need('verdict','',action==='resolve'?'裁决依据':decision==='retry'?'补验要求与原因':'判定依据','note',{picks});
    if(decision==='freeze')need('restart','','重启条件');
  }else if(action==='withdraw'&&r.draft){
    // A provisional placement has no accepted assignment to reverse.
    // Record the actual operation. The complete draft remains in initialDraft.
    values.note='撤回暂存 · '+r.label+' → 立项定级';
  }else if(action==='long'||action==='updateLong'){
    person('trackOwner',m.trackOwner||r.lead,'跟进人',team);
    note('关注的问题或最新进展',action==='long'?(meaningful(p.summary)||meaningful(p.name)):'');
  }else if(action==='scene'||action==='back'){
    const backwards=action==='back';
    const prior=priorOwner(p,backwards?'base':'algo');
    const picks=asPairs(people.filter(n=>!same(n,prior)));
    if(prior)picks.unshift([prior,(backwards?'上次基模 · ':'上次算法 · ')+prior]);
    need('newOwner','',backwards?'基模接手人':'算法验证人','person',{picks});
    date('ddl',r.delivery?.kind!=='delivered'?staleDate(r.delivery?.date,today):'','下次交付日');
    if(!p.researchCycle?.startDate)date('start','','开始日期');
    const text=meaningful(r.plan?.note);
    note('移交内容与未决问题','',text?[[text,'本轮计划备注']]:[]);
  }else if(action==='retest'){
    person('owner',m.owner||m.algorithmOwner||r.lead,'研发负责人',team);
    if(m.standard&&m.finding&&m.evidence)person('reviewer',reviewerOf(m),'验收人',team);
    note(reasons.retest);
  }else if(action==='receive'){
    person('newOwner',m.contact,'工程接手人',team);
    if(m.contact)summary.push((m.algorithmOwner||'算法')+' → '+m.contact);
    evidence('receipt','','签收凭据或工作项链接');
    values.note=values.receipt;
    need('confirmed',false,'工程方已明确签收，计入落地并转待排期','check');
  }else if(action==='schedule'||action==='reschedule'){
    const rank=priority();
    const name=person('newOwner',r.lead||m.receiver,'工程负责人',team);
    const work=action==='schedule'?link(info.work):link(stage?.link);
    evidence('work',work,'工程工作项');
    date('startDate',action==='schedule'&&!m.received?day(info.startDate):'','工程开工日');
    if(name)summary.push(name);
    if(action==='reschedule')note(reasons.reschedule);
    else if(waitingBefore(state.projects,p).length||rank&&rank!==p.priority&&priorities.includes(p.priority))need('reason','','越级排期或调整优先级的原因');
  }else if(action==='freeze'){
    note(reasons.freeze);need('restart','','重启条件');
  }else if(reasons[action])note(reasons[action]);
  else if(!['submit','publish','prepare'].includes(action))return null;
  if(['submit','publish','record'].includes(action)||then==='submit'){
    if(action!=='record')person('reviewer',reviewerOf(m),'验收人',team);
    finding();
    evidence('evidence',meaningful(m.evidence),'证据或报告');
    if(action==='record')confirmations.push('提交即确认原结论已验收');
  }
  if(action==='prepare'||then==='prepare'){
    if(action==='prepare'){
      contacts();
      if(!m.finding)finding();
    }
    evidence('kit',link(m.kit),'交接材料链接');
    date('replyBy',staleDate(m.replyBy,today),'工程答复日');
    need('materials',false,'已核对代码或模型、评测结果和复现说明','check');
    values.code=values.metrics=values.repro=values.materials===true;
  }
  const context=[];
  const fact=(label,text)=>{if(text&&!context.some(x=>x.text===text))context.push({label,text})};
  if(['verify','resolve','prepare','receive','missing','retest'].includes(action)){
    if(['verify','resolve'].includes(action))fact('复现疑点',m.question);
    if(action==='prepare')fact('退回反馈',m.feedback);
    if(['verify','resolve','retest'].includes(action))fact('验收标准',m.standard);
    fact('结论',m.finding);
    fact('交接材料',m.kit);
    if(!m.kit&&(m.question||m.feedback))fact('上次交接材料',oldKit);
    fact('评测证据',m.evidence);
  }
  if(action==='retry')fact('补验要求',m.verdict);
  if(action==='schedule')fact('签收凭据',link(m.receipt));
  return {values,fields,summary,confirmations,context,direct:!fields.length&&!confirmations.length};
}
