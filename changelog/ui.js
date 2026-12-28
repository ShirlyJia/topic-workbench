// Shared markup only. Each release keeps its own examples and rules.
const paths={
  close:'M5 5l14 14M19 5 5 19',
  reset:'M3 11a9 9 0 1 1 2.5 7M3 5v6h6',
  next:'M9 5l7 7-7 7',
  demo:'M4 3h16q2 0 2 2v12H2V5q0-2 2-2ZM9 21h6m-3-4v4M10 7l5 3-5 3Z',
  user:'M4 21a8 8 0 0 1 16 0M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4m8-4v4M7 14h3m4 0h3m-10 3h3',
  copy:'M9 9h11v11H9zM4 15V4h11',
  base:'m3 7 9-5 9 5-9 5ZM3 12l9 5 9-5M3 17l9 5 9-5',
  algo:'M2 3h7v7H2zM15 14h7v7h-7ZM9 6h6q3 0 3 3v5M6 10v5q0 3 3 3h6',
  delivery:'M12 2 2.5 7v10l9.5 5 9.5-5V7ZM3 7l9 5 9-5m-9 5v10M7 4.5l10 5',
  engineering:'m7 6-5 6 5 6m10-12 5 6-5 6M14 3l-4 18',
  arrow:'M4 12h16m-6-6 6 6-6 6',
  check:'m5 12 5 5L20 6'
};
export const icon=(name,size=16)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const rank=level=>`<span class="cl-rank" data-level="${level}">${level}</span>`;
export const action=(key,value,text,cls='cl-primary')=>
  `<button type="button" class="${cls}" data-cl-key="${key}" data-cl-value="${value}">${text}</button>`;
export function choices(key,options,value,label,{toggle=false}={}){
  return `<div class="cl-choices" role="group" aria-label="${label}">${options.map(([id,name])=>
    `<button type="button" data-cl-key="${key}" data-cl-value="${id}" ${toggle?'data-cl-toggle':''} aria-pressed="${value===id}">${name}</button>`).join('')}</div>`;
}
export function picker(key,items,value,label){
  return `<select aria-label="${label}" data-cl-key="${key}">${items.map(item=>{
    const [id,name]=Array.isArray(item)?item:[item,item];
    return `<option value="${id}"${value===id?' selected':''}>${name}</option>`;
  }).join('')}</select>`;
}
