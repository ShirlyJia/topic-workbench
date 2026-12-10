export const attentionAreaNames = {
  product:'产品关注', algorithm:'算法关注', foundation:'基模关注', other:'其他项目'
};

const headings = new Map([
  ['产品关注','product'], ['产品侧关注','product'],
  ['算法关注','algorithm'], ['落地关注','algorithm'], ['落地侧关注','algorithm'], ['算法侧关注','algorithm'],
  ['基模关注','foundation'], ['基模侧关注','foundation']
]);
const headingArea = value => headings.get((value||'').split(/\r?\n/,1)[0].replace(/^[\s:：]+|[\s:：]+$/g,''));
const inBox = (point,box) => point.x>=box.x && point.x<=box.x+box.w && point.y>=box.y && point.y<=box.y+box.h;
const centerX = box => box.x+box.w/2;
const lineX = (line,y) => line.x+(line.x2-line.x)*(y-line.y)/(line.y2-line.y);

function findDivider(items,foundation,algorithm) {
  const y=(foundation.y+algorithm.y)/2;
  const left=Math.min(centerX(foundation),centerX(algorithm)),right=Math.max(centerX(foundation),centerX(algorithm));
  const midpoint=(left+right)/2;
  return items.filter(line=>{
    if(line.type!=='line')return false;
    const height=Math.abs(line.y2-line.y);
    return height>Math.max(foundation.h,algorithm.h) && Math.abs(line.x2-line.x)<height/4 &&
      y>=Math.min(line.y,line.y2)-16 && y<Math.max(line.y,line.y2) && lineX(line,y)>left && lineX(line,y)<right;
  }).sort((a,b)=>Math.abs(lineX(a,y)-midpoint)-Math.abs(lineX(b,y)-midpoint))[0];
}

export function canvasAttentionAreas({canvasItems=[],frames=[]}) {
  const boxes=canvasItems.filter(item=>item.type==='outline');
  const areas=[];
  for(const box of [...boxes,...frames]){
    const area=headingArea(box.title||box.name);
    if(area)areas.push({area,contains:point=>inBox(point,box)});
  }

  const labels=new Map();
  for(const item of canvasItems){
    if(item.type!=='text')continue;
    const area=headingArea(item.text);
    if(!area)continue;
    if(!labels.has(area))labels.set(area,item);
    const box=boxes.filter(box=>inBox(item,box)).sort((a,b)=>a.w*a.h-b.w*b.h)[0];
    if(box)areas.push({area,contains:point=>inBox(point,box)});
  }

  const foundation=labels.get('foundation'),algorithm=labels.get('algorithm');
  const divider=foundation&&algorithm&&findDivider(canvasItems,foundation,algorithm);
  if(divider){
    const foundationLeft=centerX(foundation)<centerX(algorithm);
    const top=Math.min(divider.y,divider.y2),bottom=Math.max(divider.y,divider.y2);
    const inside=(point,left)=>point.y>=top&&point.y<=bottom&&(point.x<lineX(divider,point.y))===left;
    areas.push(
      {area:'foundation',contains:point=>inside(point,foundationLeft)},
      {area:'algorithm',contains:point=>inside(point,!foundationLeft)}
    );
  }

  return {
    ids:Object.keys(attentionAreaNames).filter(id=>areas.some(area=>area.area===id)),
    locate:point=>areas.find(area=>area.contains(point))?.area||'other'
  };
}
