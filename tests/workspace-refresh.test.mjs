import test from 'node:test';
import assert from 'node:assert/strict';
import {watchWorkspace} from '../workspace-sync.js';

test('轮询期间已收到本地保存确认时，忽略旧响应，下一轮继续读取新版本',async t=>{
  const browser={window:new EventTarget(),document:Object.assign(new EventTarget(),{
    hidden:false,getElementById:()=>null
  }),localStorage:{getItem:()=>null}};
  for(const [key,value] of Object.entries(browser)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else delete globalThis[key]});
  }
  let poll,respond,revision='a'.repeat(32);
  const requests=[],applied=[];
  t.mock.method(globalThis,'setInterval',callback=>{poll=callback});
  t.mock.method(globalThis,'fetch',url=>{
    requests.push(new URL(url).searchParams.get('revision'));
    return new Promise(resolve=>{
      respond=id=>resolve(Response.json({revision:id.repeat(32),updatedAt:'2026-12-25T00:00:00Z',data:{}}));
    });
  });
  watchWorkspace('board',()=>revision,next=>applied.push(next.revision));
  const stale=poll();
  revision='b'.repeat(32);
  respond('a');
  await stale;
  assert.deepEqual(applied,[]);
  const latest=poll();
  respond('c');
  await latest;
  assert.deepEqual(requests,['a'.repeat(32),revision]);
  assert.deepEqual(applied,['c'.repeat(32)]);
});
