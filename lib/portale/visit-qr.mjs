// Fixed QR Model 2, version 1-L, byte mode, mask 0. Only the opaque 16-byte
// admission token is rendered. The surrounding quiet zone belongs to the SVG.
export function visitQR(code) {
  if(typeof code!=="string"||!/^[A-F0-9]{16}$/.test(code)) throw Error("Codice QR non valido");
  const words=[0x41]; // 4 mode bits + top 4 bits of length 16
  let low=0;
  for(const char of code) {
    const n=char.charCodeAt(0);
    words.push(low | (n>>4));
    low=(n&15)<<4;
  }
  words.push(low,0xec); // terminator and one pad byte, 19 data codewords

  // Seven error correction codewords over GF(256).
  function product(a,b) {
    let v=0;
    while(b) {
      if(b&1) v^=a;
      b>>=1;
      a=(a<<1)^((a&128)?0x11d:0);
    }
    return v;
  }
  const generator=[127,122,154,164,11,68,117], remainder=Array(7).fill(0);
  for(const data of words) {
    const factor=data^remainder.shift();
    remainder.push(0);
    generator.forEach((v,i)=>{remainder[i]^=product(v,factor)});
  }
  words.push(...remainder);

  const cells=Array.from({length:21},()=>Array(21).fill(null));
  for(const [x,y] of [[3,3],[17,3],[3,17]]) {
    for(let i=-4;i<=4;i++) for(let j=-4;j<=4;j++) {
      if(!cells[y+i]||x+j<0||x+j>20)continue;
      const edge=Math.max(Math.abs(i),Math.abs(j));
      cells[y+i][x+j]=edge===3||edge<=1;
    }
  }
  for(let i=8;i<13;i++) cells[6][i]=cells[i][6]=i%2===0;
  // Redundant format information for L / mask 0.
  for(let i=0;i<15;i++) {
    const dark=!!((0x77c4>>i)&1);
    cells[i<6?i:i<8?i+1:i+6][8]=dark;
    cells[8][i<8?20-i:i===8?7:14-i]=dark;
  }
  cells[13][8]=true;
  let bit=0, up=true;
  for(let right=20;right>0;right-=2) {
    if(right===6)right--;
    for(let row=0;row<21;row++) {
      const y=up?20-row:row;
      for(let x=right;x>=right-1;x--) {
        if(cells[y][x]!==null) continue;
        const dark=!!(words[bit>>3]&(128>>(bit&7)));
        cells[y][x]=dark!==((x+y)%2===0);
        bit++;
      }
    }
    up=!up;
  }
  return cells;
}

// Camera fallback for browsers without BarcodeDetector. Only reads the
// fixed symbols above. A damaged or unrecognised symbol yields no admission.
function readCells(cells){
  let bits="";
  let up=true;
  for(let right=20;right>0;right-=2){
    if(right===6)right--;
    for(let i=0;i<21;i++){
      const y=up?20-i:i;
      for(let x=right;x>=right-1;x--){
        if(x===6||y===6||(x<9&&(y<9||y>12))||(x>12&&y<9))continue;
        bits+=cells[y][x]!==((x+y)%2===0)?"1":"0";
      }
    }
    up=!up;
  }
  if(bits.slice(0,12)!=="010000010000")return;
  let code="";
  for(let n=12;n<140;n+=8)code+=String.fromCharCode(parseInt(bits.slice(n,n+8),2));
  if(!/^[A-F0-9]{16}$/.test(code))return;
  const expected=visitQR(code);
  if(expected.every((row,y)=>row.every((v,x)=>cells[y][x]===v)))return code;
}

export function scanVisitFrame({data,width,height}){
  let min=255,max=0;
  const pixels=new Uint8Array(width*height);
  for(let i=0;i<pixels.length;i++){
    const v=pixels[i]=(data[4*i]+2*data[4*i+1]+data[4*i+2])>>2;
    if(v<min)min=v;
    if(v>max)max=v;
  }
  if(max-min<48)return;
  const mid=(min+max)/2;
  const black=(x,y)=>x>=0&&y>=0&&x<width&&y<height&&pixels[width*y+x]<mid;
  const finders=[];
  for(let y=1;y<height-1;y+=2){
    // Finder bars have width ratio 1:1:3:1:1, horizontally and vertically.
    let runs=[],from=0,dark=black(0,y);
    for(let x=1;x<width;x++){
      if(black(x,y)===dark)continue;
      runs.push(x-from);from=x;dark=!dark;
      if(runs.length>5)runs.shift();
      if(dark||runs.length!==5)continue;
      const unit=runs[2]/3;
      if(unit<2||!runs.every((n,i)=>i===2||Math.abs(n-unit)<unit*.5))continue;
      const cx=Math.round(x-runs[4]-runs[3]-runs[2]/2);
      let top=y,bottom=y;
      while(black(cx,top-1))top--;
      while(black(cx,bottom+1))bottom++;
      if(Math.abs(bottom-top+1-3*unit)>unit)continue;
      const cy=Math.round((top+bottom)/2);
      const near=finders.find(f=>Math.hypot(f.x-cx,f.y-cy)<unit);
      if(near)near.n++;
      else if(finders.length<100)finders.push({x:cx,y:cy,n:1});
    }
  }
  const points=finders.filter(p=>p.n>=2).sort((a,b)=>b.n-a.n).slice(0,8);
  for(const a of points)for(const b of points)for(const c of points){
    if(a===b||a===c||b===c)continue;
    const dx=(b.x-a.x)/14,dy=(b.y-a.y)/14,ex=(c.x-a.x)/14,ey=(c.y-a.y)/14;
    const area=dx*ey-dy*ex;
    if(area<4||Math.abs(dx*ex+dy*ey)>.18*area)continue;
    const sample=(x,y)=>black(Math.round(a.x+(x-3)*dx+(y-3)*ex),Math.round(a.y+(x-3)*dy+(y-3)*ey));
    const cells=Array.from({length:21},(_,y)=>Array.from({length:21},(_,x)=>sample(x,y)));
    const value=readCells(cells);
    if(value)return value;
  }
}
