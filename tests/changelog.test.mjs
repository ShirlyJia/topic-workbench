import test from 'node:test';
import assert from 'node:assert/strict';
import {releases} from '../changelog/log.js';

const release=version=>releases.find(r=>r.version===version);
const example=(version,title)=>release(version).changes.find(change=>change.title===title);

test('版本记录固定在进度功能引入前和结项展示调整后的代码',()=>{
  assert.equal(release('v1.0').revision,'7ae3622bda6999125e6f4f536988fbf978c91093');
  assert.equal(release('v2.0').revision,'3e38651caac33c48089f0742dc92a4bea1bfd6d0');
  assert.equal(new Set(releases.map(r=>r.version)).size,releases.length);
  const dates=releases.map(r=>r.date);
  assert.deepEqual(dates,[...dates].sort().reverse());
});

test('每条更新都能独立演示并从相同示例重新开始',()=>{
  for(const {changes} of releases){
    assert.ok(changes.length);
    for(const change of changes){
      assert.ok(['新增','重构','修复'].includes(change.type));
      assert.ok(change.title&&change.text&&change.hint);
      const html=change.draw(Object.freeze({...change.initial}));
      assert.match(html,/data-cl-key=/);
      assert.doesNotMatch(html,/<(?:form|a|iframe|script)\b|(?:undefined|\[object Object\])/);
      assert.equal(change.draw({...change.initial}),html);
    }
  }
});

test('v1.0 共用优先级，分开保留每个位置和看板的备注',()=>{
  const canvas=example('v1.0','自由画板').draw({priority:'P0'});
  assert.equal(canvas.match(/value="P0" selected/g).length,2);
  assert.match(canvas,/对比两版推理耗时/);
  assert.match(canvas,/准备压测报告/);
  const ledger=example('v1.0','行动看板');
  const note={weekly0:'"><em>仅本板</em>'};
  assert.match(ledger.draw(note),/&quot;&gt;&lt;em&gt;仅本板&lt;\/em&gt;/);
  assert.doesNotMatch(ledger.draw({...note,board:'speed'}),/仅本板/);
  assert.doesNotMatch(ledger.draw({}),/仅本板/);
});

test('v1.0 的延期保留首次日期，撤销保留同事随后修改的负责人',()=>{
  assert.match(example('v1.0','延期记录').draw({shifted:'yes'}),/12\/16 → 12\/18.*补测/);
  const undo=example('v1.0','多人协作时的撤销');
  assert.match(undo.draw({}),/data-level="P0"/);
  assert.match(undo.draw({undone:'yes'}),/data-level="P1".*负责人　乔安/);
});

test('同一项目在 v1.0 按分组出现，在 v2.0 的关注区只出现一次',()=>{
  const old=example('v1.0','画板内的项目列表');
  assert.equal(old.draw({priority:'P1'}).match(/批量推理加速/g).length,2);
  const search=example('v2.0','查找项目');
  const criteria={query:'加速 林舟',priority:'P0',area:'算法关注'};
  assert.equal(search.results(criteria).match(/批量推理加速/g).length,1);
  for(const group of ['模型验证','性能优化'])assert.match(search.results({...criteria,group}),/批量推理加速/);
  assert.match(search.results({...criteria,priority:'P2'}),/没有匹配/);
  assert.match(search.results({priority:'长期'}),/跟进反馈，按需拆题/);
  assert.doesNotMatch(search.draw({query:'"><em>文字</em>'}),/<em>/);
});

test('v2.0 的负责人筛选跨视图生效，阶段筛选只在流程图生效',()=>{
  const {draw,initial}=example('v2.0','切换视图时的筛选');
  const selected={...initial,owner:'林舟'};
  assert.match(draw(selected),/缺失值填补/);
  assert.doesNotMatch(draw(selected),/批量推理加速/);
  const board=draw({...selected,mode:'board'});
  assert.match(board,/批量推理加速/);
  assert.doesNotMatch(board,/并行预测/);
  assert.match(draw({...selected,mode:'calendar',day:'12/30'}),/批量推理加速/);
  assert.match(draw({}),/并行预测/);
});

test('v2.0 的工程排期可撤销，切换结项状态优先显示相应记录',()=>{
  const engineering=example('v2.0','工程接手与排期');
  assert.match(engineering.draw({step:'2'}),/data-cl-value="1">撤销排期/);
  assert.match(engineering.draw({step:'1'}),/已签收/);
  assert.match(engineering.draw({step:'3'}),/成果与历史/);
  const history=example('v2.0','成果与历史');
  for(const [status,name] of Object.entries({completed:'成果记录',terminated:'终止原因',frozen:'冻结原因'})){
    const preview=history.draw({status});
    assert.ok(preview.includes(name)&&preview.indexOf(name)<preview.indexOf('项目状态　'));
  }
});
