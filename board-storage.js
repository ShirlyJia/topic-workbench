import {currentWorkbenchAccount,workbenchAccountReady,requestWorkbenchWorkspace as request} from './workspace-account.js?v=20261210-canvas-view';

const $=id=>document.getElementById(id);
let active=false,stop=false;
function render(state) {
  const {revision,remaining,pinned,rolling,bytes,limit}=state;
  $('usage').textContent='当前版本 '+revision.slice(0,8)+' · 数据库已用 '+(bytes/1e6).toFixed(2)+' / '+(limit/1e6)+' MB';
  $('usage').classList.toggle('warn',bytes>=limit*.8);
  $('progress').max=Math.max(1,pinned+remaining);
  $('progress').value=pinned;
  $('progress').hidden=!remaining;
  $('start').parentElement.hidden=!remaining;
  $('start').parentElement.style.display=remaining?'flex':'none';
  $('counts').textContent='每日恢复点 '+rolling+' 个。'+(pinned?'另有 '+pinned+' 份受保护的旧版本。':'')+(remaining?'待整理 '+remaining+' 版。':'');
  $('start').disabled=active||!remaining;
  return remaining;
}
async function stats(){
  try {return render(await request('board-storage'));}
  catch(e){$('usage').textContent=e.message;return null;}
}
$('backup').onclick=async()=>{
  $('backup').disabled=true;
  try{
    const {data,revision}=await request('board');
    if(!Array.isArray(data?.projects))throw Error('未取得完整画板。');
    const blob=new Blob([JSON.stringify(data)],{type:'application/json'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='workbench-board-'+revision.slice(0,8)+'.json';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    $('download').textContent='已生成 '+revision.slice(0,8)+' 版，'+data.projects.length+' 个项目，共 '+blob.size+' 字节。';
  }catch(e){$('download').textContent=e.message;}
  finally{$('backup').disabled=false;}
};
$('refresh').onclick=stats;
$('pause').onclick=()=>{stop=true;$('pause').disabled=true;};
$('start').onclick=async()=>{
  if(active)return;
  active=true;stop=false;
  $('pause').disabled=false;
  $('refresh').disabled=$('start').disabled=true;
  let failures=0;
  try{
    do{
      $('status').textContent='正在逐版还原并核对内容…';
      try{
        const state=await request('board-storage',{method:'PUT',body:{task:'compact'}});
        failures=0;
        if(!render(state))break;
      }catch(error){
        if(!error.temporary||++failures>4)throw error;
        $('status').textContent='连接中断，正在重试。';
        await new Promise(resolve=>setTimeout(resolve,1000*2**failures));
      }
    }while(!stop);
    $('status').textContent=stop?'已暂停，可继续整理。':'所有旧版均已完成核对。';
  }catch(error){$('status').textContent='整理暂停。'+error.message;}
  finally{active=false;$('refresh').disabled=false;$('pause').disabled=true;await stats();}
};
await workbenchAccountReady;
if(currentWorkbenchAccount()?.role==='editor'){
  $('backup').disabled=$('refresh').disabled=false;
  await stats();
}else $('usage').textContent='请先使用工作台管理员账号登录。';
