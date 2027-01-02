"use client";
import {useId} from "react";
import {icons} from "../../public/centri/icons.mjs";

const symbols={
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  bulb:'<path d="M9 18h6m-5 3h4M8 15c0-3-3-3-3-7a7 7 0 0 1 14 0c0 4-3 4-3 7ZM12 15v-5l2-2m-2 2-2-2"/>',
  power:'<path d="M12 2v10M6 5a9 9 0 1 0 12 0"/>',
  gate:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3v4m7-7v3m-4 4h4v-1M6.5 6.5v.1m11-.1v.1m-11 11v.1"/>',
  promo:'<path d="M4 8h5l11-5v15L9 14H4a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2ZM9 8v6m-4 0 2 7h4l-2-7"/>',
  up:'<path d="M5 19 19 5M5 5h14v14"/>',
  building:'<path d="M3 21h18M5 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17m0-12h3a1 1 0 0 1 1 1v11M9 7h3m-3 4h3m-3 4h3m-2 6v-2"/>',
  pie:'<path d="M10 3a9 9 0 1 0 11 11H10Zm4-1v8h8a9 9 0 0 0-8-8Z"/>',
  cash:'<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.01M18 12h.01"/>',
  exit:'<path d="M15 5H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10M10 12h12m-5-5 5 5-5 5"/>',
};
export function Icon({name,size=19}){
  const key={heat:"flame",chevron:"chevronDown"}[name]||name;
  return <svg width={size} height={size} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{__html:symbols[key]||icons[key]||icons.court}}/>;
}

const seq=n=>Array.from({length:n},(_,i)=>i);
const palettes={
  futsal:["#132858","#3854b2","#296fa9","#46bdeb","#173984","#80caff"],
  basket:["#441b35","#9f4552","#cc6234","#ffb65d","#7c2829","#ffc684"],
  grass:["#073e39","#108477","#0e964b","#75d966","#056451","#a7f5a0"],
  tennis:["#262554","#5751b2","#515ad4","#8c97ff","#34398a","#bdbbff"]
};
export function sportArt(venue){
  const fields=venue.courts||venue.fields||[];
  const sports=Array.isArray(fields)?fields.flatMap(x=>x.sports||[]):[];
  if(sports.includes("Basket")||sports.includes("Pallavolo"))return "basket";
  if(sports.some(x=>/tennis|padel|pickleball/i.test(x)))return "tennis";
  return sports.includes("Calcetto")&&fields.some(x=>x.indoor!==false)?"futsal":"grass";
}

// Schematic courts, derived only from the public sports of the selected venue.
// The playing surface is 200 × 100 drawing units, projected in an oblique view.
export function Court({kind}){
  const id="hc"+useId().replace(/[^a-zA-Z0-9]/g,""),[sky,haze,deep,light,rim,edge]=palettes[kind];
  const ball=kind==="basket",net=kind==="tennis",grass=kind==="grass";
  const fill=k=>"url(#"+id+k+")";
  const xy=(x,y)=>[132+x*.95-y*.67,79-x*.30-y*.45];
  function flood(x,y,h){
    const [a,b]=xy(x,y);
    return <g transform={`translate(${a} ${b})`}>
      <path d={`M-1 0V-${h}`} stroke="#0c1a31" strokeWidth="3"/>
      <path d={`M0 0V-${h}`} stroke={edge} strokeWidth=".95"/>
      <g transform={`translate(0 -${h}) skewY(-16)`}>
        <rect x="-9" y="-3" width="19" height="8" fill="#101c33" rx="1"/>
        {seq(5).map(i=><path key={i} stroke="#fcffff" strokeWidth="2.1" d={`M${-7+3.5*i} -2v5`}/>)}
        <ellipse rx="25" ry="17" fill={fill("beam")}/>
      </g>
    </g>;
  }
  return <svg aria-hidden="true" viewBox="0 0 360 150" preserveAspectRatio="xMidYMid slice" className="hn-art">
    <defs>
      <linearGradient id={id+"bg"} x1="0" x2="1" y1=".9" y2="0"><stop stopColor={sky}/><stop offset="1" stopColor={haze}/></linearGradient>
      <linearGradient id={id+"floor"} x2=".7" y2="1"><stop stopColor={deep}/><stop offset="1" stopColor={light}/></linearGradient>
      <radialGradient id={id+"beam"}><stop stopColor="white" stopOpacity=".72"/><stop offset="1" stopColor={edge} stopOpacity="0"/></radialGradient>
      <pattern id={id+"grid"} width="25" height="25" patternUnits="userSpaceOnUse" patternTransform="matrix(.95 -.3 -.67 -.45 0 0)"><path d="M0 25V0H25" stroke="#fff" opacity=".23" fill="none" strokeWidth=".8"/></pattern>
      <linearGradient id={id+"shade"} x1="0" y1=".3" x2=".11" y2="1"><stop stopColor="#041226" stopOpacity="0"/><stop offset="1" stopColor="#041226" stopOpacity=".92"/></linearGradient>
    </defs>
    <rect width="360" height="150" fill={fill("bg")}/>
    <rect width="360" height="150" fill={fill("grid")}/>
    <g transform="translate(13 45)">
      <g transform="matrix(.95 -.3 -.67 -.45 132 79)">
        <rect x="-12" y="-18" width="230" height="131" rx="7" fill="#061528" opacity=".47" transform="translate(-8 -13)"/>
        {seq(7).map(i=><rect key={i} x="-13" y="-13" width="226" height="126" rx="5" fill={i===6?edge:i===2?deep:rim} transform={`translate(${i-6} ${(i-6)*1.48})`}/>)}
        <rect x="-12" y="-12" width="224" height="124" rx="4" fill={rim}/>
        <rect x="-9" y="-9" width="218" height="118" rx="2" fill={fill("floor")}/>
        {grass&&seq(5).map(i=><rect key={i} x={i*40} width="20" height="100" fill="#fff" opacity=".12"/>)}
        {ball&&seq(20).map(i=><path key={i} d={`M-9 ${i*5}h218`} stroke="#632616" opacity=".21" strokeWidth=".55"/>)}
        <g stroke="white" strokeWidth="1.35" fill="none" opacity=".94">
          <path d="M0 0h200v100H0Z M100 0V100"/>
          {net?<path d="M0 12H200M0 88H200M46 12V88M154 12V88M46 50H154"/>:<>
            <circle cx="100" cy="50" r={ball?13:15}/>
            <circle cx="100" cy="50" r="1" fill="white"/>
            {[0,1].map(n=><g key={n} transform={n?"translate(200) scale(-1 1)":""}>
              {ball?<><path d="M0 33h39v34H0" fill="#aa3334"/><circle cx="39" cy="50" r="12"/><path d="M0 6h13a44 44 0 0 1 0 88H0M10 42v16"/><circle cx="14" cy="50" r="3"/></>:
              <><path d="M0 20H32V80H0 M0 37H11V63H0 M32 38a15 15 0 0 1 0 24"/><circle cx="22" cy="50" r="1.2" fill="white"/><path d="M0 6a6 6 0 0 0 6-6M0 94a6 6 0 0 1 6 6"/></>}
            </g>)}
          </>}
        </g>
      </g>
      {net?<path d="M227 49v-15l-67-45V4" stroke="white" fill="#060d2b88"/>:[0,200].map(x=>{
        const [u,v]=xy(x,50);
        return <g key={x} transform={`translate(${u} ${v}) scale(${x?-1:1} 1)`}>
          {ball?<><path d="M-5 0v-16l9-3" stroke="#192853" strokeWidth="2.4" fill="none"/><path d="M4-24l8 6v9l-8-6Z" fill="#fffc" stroke="white"/><ellipse cx="11" cy="-14" rx="4" ry="1.8" fill="none" stroke="#fd3821" strokeWidth="1.8"/></>:
          <><path d={"M-6 "+(x?4:-4)+"v-9l12 "+(x?-8:8)+"v9"} stroke="white" strokeWidth="1.6" fill="#fff3"/><path d="M-6 -4l-6 2v9l12-3L6 4" stroke="#eafaff" opacity=".62" strokeWidth=".8" fill="#fff2"/></>}
        </g>;
      })}
      {flood(-9,100,24)}{flood(-8,-7,31)}{flood(199,-8,32)}
    </g>
    <rect width="360" height="150" fill={fill("shade")}/>
  </svg>;
}
