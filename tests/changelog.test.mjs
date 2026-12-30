import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {releases} from '../changelog/log.js';
import {releaseNotes,snapshotButtons} from '../changelog/ui.js';

const release=version=>releases.find(r=>r.version===version);

test('版本记录按时间倒序排列，保留两个版本的代码位置',()=>{
  assert.equal(release('v1.0').revision,'7ae3622bda6999125e6f4f536988fbf978c91093');
  assert.equal(release('v2.0').revision,'3e38651caac33c48089f0742dc92a4bea1bfd6d0');
  assert.equal(new Set(releases.map(r=>r.version)).size,releases.length);
  const dates=releases.map(r=>r.date);
  assert.deepEqual(dates,[...dates].sort().reverse());
});

test('更新内容按新增、调整和修复分组，可直接阅读所有条目',()=>{
  const labels={新增:'新增',重构:'调整',修复:'修复'};
  for(const entry of releases){
    assert.ok(entry.summary.trim());
    const html=releaseNotes(entry);
    const sections=[...html.matchAll(/<h3>([^<]+)<\/h3>([\s\S]*?)<\/section>/g)];
    assert.deepEqual(sections.map(m=>m[1]),Object.keys(labels)
      .filter(type=>entry.changes.some(c=>c.type===type)).map(type=>labels[type]));
    assert.equal(html.match(/<li>/g).length,entry.changes.length);
    for(const {title,text,type} of entry.changes){
      const section=sections.find(m=>m[1]===labels[type]);
      assert.ok(section&&section[2].includes(title)&&section[2].includes(text));
    }
    assert.doesNotMatch(html,/<(?:button|input|select|iframe)\b|示例/);
  }
});

test('快照按当时的界面归档，区分版本日期和用于还原的存档日期',()=>{
  const v1=release('v1.0'),v2=release('v2.0');
  assert.deepEqual(v1.snapshots.map(s=>s.label),['自由画板','行动看板','项目列表','延期记录']);
  assert.deepEqual(v2.snapshots.map(s=>s.label),['项目看板','流程图','日历','查找项目','成果与历史']);
  assert.match(v1.source,/12 月 21 日.*还原.*匿名/);
  assert.match(v2.source,/12 月 23 日.*还原.*匿名/);
  assert.equal(v2.date,'2026-12-28');
});

test('每张快照都有独立的选择按钮和图片说明',()=>{
  for(const entry of releases){
    assert.ok(entry.snapshots.length);
    const buttons=[...snapshotButtons(entry).matchAll(/data-cl-snapshot="(\d+)" aria-controls="clSnapshot">([^<]+)<\/button>/g)];
    assert.deepEqual(buttons.map(([,index,label])=>[Number(index),label]),entry.snapshots.map((s,i)=>[i,s.label]));
    for(const shot of entry.snapshots)assert.ok(shot.alt.trim()&&shot.label.trim());
  }
});

test('每张快照对应一张独立的本地图片，不附带项目数据文件',()=>{
  const sources=releases.flatMap(({version,snapshots})=>snapshots.map(({src})=>{
    assert.ok(src.startsWith(`changelog/snapshots/${version}-`));
    const image=readFileSync(new URL('../'+src,import.meta.url));
    assert.equal(image.toString('hex',0,8),'89504e470d0a1a0a');
    const width=image.readUInt32BE(16),height=image.readUInt32BE(20);
    assert.ok(width>=1280&&height>=720);
    for(let pos=8;pos+8<=image.length;pos+=12+image.readUInt32BE(pos)){
      assert.doesNotMatch(image.toString('ascii',pos+4,pos+8),/^(tEXt|zTXt|iTXt|eXIf)$/);
    }
    return src.split('/').at(-1);
  }));
  assert.deepEqual(sources.sort(),readdirSync(new URL('../changelog/snapshots/',import.meta.url)).sort());
});
