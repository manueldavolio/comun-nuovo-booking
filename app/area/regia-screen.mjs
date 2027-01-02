// Display projections never include raw booking titles, contact details or prices.
// Only scripted fixtures or a public display label supplied by the demo can be named.
export const clockTime=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(Math.floor(n%60)).padStart(2,"0");
export const clipTime=n=>clockTime(Math.max(0,Math.floor(n)));
export const isFootball=e=>/calcio|calcetto|futsal/i.test(e.sport)||e.bgt;
const tidy=s=>typeof s==="string"?s.trim().replace(/\s+/g," ").slice(0,64):"";
export function displayEvents({events,fields,rooms,guided}){
  return events.filter(e=>!e.block&&e.start<e.end&&fields.some(f=>f.id===e.fieldId)).map(e=>{
    const title=tidy(e.publicTitle)||(guided&&e.bgt?tidy(e.title):"");
    const sport=tidy(e.sport)||"Sport";
    const teams=e.bgt&&title?title.replace(/^BGT\s*[·:–-]\s*/i,"").split(/\s+(?:-|–|—|vs\.?)\s+/i):[];
    const roomIds=e.roomIssue?[]:Array.isArray(e.roomIds)?e.roomIds:[e.room];
    return {id:e.id,bgt:!!e.bgt,fieldId:e.fieldId,
      field:fields.find(f=>f.id===e.fieldId).name,room:rooms.filter(r=>roomIds.includes(r.id)).map(r=>r.name).join(" · "),
      title:title||(e.bgt?"Gara BGT · ":"")+sport,sport,start:e.start,end:e.end,
      teams:teams.length===2&&teams.every(Boolean)?teams:null};
  }).sort((a,b)=>a.start-b.start||a.end-b.end);
}
export function eventStatus(e,minute){
  return minute>=e.end?"Conclusa":minute>=e.start?"In corso":"In programma";
}
export function mainEvent(events,minute,focus){
  const pool=focus&&events.some(x=>x.fieldId===focus)?events.filter(x=>x.fieldId===focus):events;
  const current=pool.filter(x=>x.start<=minute&&minute<x.end);
  return current.find(x=>x.bgt)||current[0]||pool.find(x=>x.start>minute)||[...pool].sort((a,b)=>b.end-a.end)[0];
}
export const tour=[
  {from:0,to:9,label:"Gol · prima azione",at:7.6},
  {from:9,to:18,label:"Parata in tuffo",at:16.5},
  {from:18,to:27,label:"Gol in contropiede",at:25.6}
];
export function validClip(start,end,duration){
  return [start,end,duration].every(Number.isFinite)&&start>=0&&end<=duration+.001&&end-start>=.5&&end-start<=60;
}
export function validScore(a,b){return [a,b].every(v=>/^\d{1,2}$/.test(String(v)))}
const blend=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const follow=(keys,t)=>{
  for(let i=1;i<keys.length;i++){
    const [time,...b]=keys[i],[prev,...a]=keys[i-1];
    if(time>=t)return blend(a,b,Math.max(0,(t-prev)/(time-prev)));
  }
  return keys.at(-1).slice(1);
};
// Three independent tactical sequences, using a common 100 × 50 pitch.
export function actionAt(seconds,seven=false){
  const index=Math.max(0,Math.min(2,Math.floor(seconds/9))),t=Math.min(9,Math.max(0,seconds-index*9));
  const stop=index===1;
  const path=[[0,23,30],[1.2,32,28],[2.2,43,9],[3.1,50,8],[4.4,62,24],[5.3,69,24],[6.3,80,36],[7,84,33],[7.6,stop?96:101,stop?23:21],[7.9,stop?91:101,stop?27:21],[9,stop?86:100.5,stop?38:22]];
  const xy=([x,y])=>[stop?100-x:x,index===2?50-y:y];
  const ball=xy(follow(path,t));
  const attacker=[
    [4+Math.sin(t*.8),25+Math.cos(t)],
    [Math.min(31,21+t*7.5)+t*1.1,30-t*.85],
    [Math.min(49,31+t*6),9+Math.max(0,t-3)*2],
    [Math.min(69,43+t*4.2),26-t*.5],
    [Math.min(83,51+t*4.6),37-Math.max(0,t-6)*3]
  ];
  const defender=[
    [97-Math.min(1,Math.max(0,t-7)*2),25+Math.sin(t*.85)+Math.max(-2,Math.min(0,(7-t)*5))],
    [39+t*2.7,30+Math.sin(t)*3],[46+t*3.1,16-Math.sin(t)*4],
    [61+t*2.6,22+Math.cos(t)*3],[74+t*1.8,35-Math.sin(t)*3]
  ];
  if(seven){attacker.push([22+t*2,16],[42+t*3,45]);defender.push([64+t*2,7],[59+t*3,42])}
  const teams=stop?[defender,attacker]:[attacker,defender];
  return {index,ball,teams:teams.map(team=>team.map(xy)),finish:t>=7.6?(stop?"PARATA":"GOL"):""};
}
export function drawAction(ctx,t,seven){
  const {teams,ball,index,finish}=actionAt(t,seven);
  ctx.save();
  ctx.fillStyle="#0a222d";ctx.fillRect(0,0,960,500);
  ctx.translate(40,30);ctx.scale(8.8,8.8);
  for(let i=0;i<10;i++){
    ctx.fillStyle=i%2?"#087354":"#0b805c";ctx.fillRect(i*10,0,10.05,50);
  }
  const shade=ctx.createRadialGradient(50,22,10,50,25,60);
  shade.addColorStop(0,"#8effac23");shade.addColorStop(1,"#011f35b8");
  ctx.fillStyle=shade;ctx.fillRect(0,0,100,50);
  const circle=(x,y,r,fill)=>{
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
    if(fill){ctx.fillStyle=fill;ctx.fill()}else ctx.stroke();
  };
  ctx.lineWidth=.25;ctx.strokeStyle="#ddfff2ac";
  ctx.strokeRect(0,0,100,50);ctx.beginPath();ctx.moveTo(50,0);ctx.lineTo(50,50);ctx.stroke();circle(50,25,7.5);
  for(const x of [10,50,90])circle(x,25,.35,"#fff");
  for(const x of [0,100]){
    ctx.save();ctx.translate(x,0);if(x)ctx.scale(-1,1);
    ctx.strokeRect(0,10,15,30);ctx.strokeRect(0,18,6,14);ctx.strokeRect(0,20,-2,10);
    ctx.fillStyle="#d6f8ef42";ctx.fillRect(-2,20,2,10);ctx.restore();
  }
  for(const [side,team] of teams.entries())for(const [i,[x,y]] of team.entries()){
    circle(x+.35,y+.5,1.93,"#00163061");
    circle(x,y,1.8,"#f7fffe");
    circle(x,y,1.54,side?"#ff633a":"#124bdf");
    ctx.fillStyle="#fff";ctx.font="bold 1.8px Arial";ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.fillText(String(i+1),x,y+.12);
  }
  for(let n=6;n>0;n--){
    const point=actionAt(Math.max(index*9,t-n*.027),seven).ball;
    circle(...point,1-n*.12,"#fff8bd93");
  }
  circle(ball[0]+.23,ball[1]+.3,1,"#001d2bbb");circle(...ball,1,"#eeff6e");circle(...ball,.62,"#fff");
  ctx.restore();
  if(finish){
    ctx.fillStyle="#0b1c3e";ctx.beginPath();ctx.roundRect(380,212,200,76,15);ctx.fill();
    ctx.fillStyle="#cff755";ctx.font="bold 34px Arial";ctx.textAlign="center";ctx.fillText(finish,480,262);
  }
}
