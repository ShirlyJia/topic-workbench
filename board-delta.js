// A transport optimization only. Local draft storage always has the entire
// ticket. Offsets refer to the exact serialized, authenticated base revision.
const split = text => text.split(/(data:image\/[a-z\d.+-]+;base64,[a-z\d+/]+={0,2}|(?=\{"(?:id|pid)":))/gi).filter(Boolean);
export async function boardRequest(ticket,source) {
  if(!source||source.revision!==ticket.baseRevision||!source.raw||!globalThis.crypto?.subtle)return ticket;
  const current=JSON.stringify(ticket.data);
  if(current.length<4096)return ticket;
  const positions=new Map();
  let index=0;
  for(const piece of split(source.raw)){
    positions.set(piece,index);
    index+=piece.length;
  }
  const parts=[];
  for(const piece of split(current)){
    const start=positions.get(piece),last=parts.at(-1);
    if(start===undefined||piece.length<16){
      if(typeof last==='string')parts[parts.length-1]+=piece;
      else parts.push(piece);
    }else if(Array.isArray(last)&&last[0]+last[1]===start)last[1]+=piece.length;
    else parts.push([start,piece.length]);
  }
  if(parts.length>20000||JSON.stringify(parts).length>=current.length*.9)return ticket;
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(current));
  const sha=btoa(String.fromCharCode(...new Uint8Array(hash)));
  return {baseRevision:ticket.baseRevision,writeId:ticket.writeId,delta:{parts,sha}};
}
