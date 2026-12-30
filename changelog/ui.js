const paths={
  close:'M5 5l14 14M19 5 5 19',
  zoom:'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',
  back:'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5'
};
export const icon=(name,size=16)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;

const groupNames={新增:'新增',重构:'调整',修复:'修复'};
export function releaseNotes({changes}){
  return Object.entries(groupNames).map(([type,label])=>{
    const items=changes.filter(entry=>entry.type===type).map(({title,text})=>
      `<li><strong>${title}</strong><p>${text}</p></li>`).join('');
    return items?`<section class="cl-group-notes"><h3>${label}</h3><ul>${items}</ul></section>`:'';
  }).join('');
}

export function snapshotButtons({snapshots}){
  return snapshots.map(({label},i)=>
    `<button type="button" data-cl-snapshot="${i}" aria-controls="clSnapshot">${label}</button>`).join('');
}
