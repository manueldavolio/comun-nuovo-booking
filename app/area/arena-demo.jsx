"use client";
import {useId} from "react";

// One ground plane, two vertical elevations and upright fixtures share this projection.
const xy=(x,y,z=0)=>[24+x+.82*y,129-.274*x+.40*y-z];
const at=(...coords)=>"translate("+xy(...coords).join(" ")+")";
const floor=(...coords)=>at(...coords)+" matrix(1 -.274 .82 .40 0 0)";
const front=(...coords)=>at(...coords)+" skewY(-15.323)";
const side=(...coords)=>at(...coords)+" matrix(.82 .4 0 1 0 0)";
const repeat=(n,render)=>Array.from({length:n},(_,i)=>render(i));

export default function ArenaDemo({indoor,lighting,heating,access,occupied,fault,kind}){
  const id="arena"+useId().replace(/[^a-zA-Z0-9]/g,"");
  const paint=name=>"url(#"+id+name+")";
  const warm=indoor&&heating,lit=lighting&&!fault,basket=kind==="basket",grass=kind==="grass";
  const [base,bright,key]=basket?["#995042","#f8b462","#b3343a"]:grass?["#006546","#5acd68","#006856"]:["#0552a4","#3ec3f4","#154c9b"];
  const glow=(name,color)=> <radialGradient id={id+name}>
    <stop stopColor={color}/><stop offset="1" stopColor={color} stopOpacity="0"/>
  </radialGradient>;
  const fade=(name,from,to)=> <linearGradient id={id+name} x2=".28" y2="1">
    <stop stopColor={from}/><stop offset="1" stopColor={to}/>
  </linearGradient>;

  function flood(x,y,h,near){
    return <g transform={at(x,y,h)}>
      <path d={"M0 0V"+h} stroke="#081634" strokeWidth="4"/>
      <path d={"M-1 0V"+h} stroke="#abcfed" strokeWidth="1.6"/>
      <g transform="skewY(-15)">
        <rect x="-14" y="-6" width="28" height="12" rx="2" fill="#0b1633" stroke="#7195c6"/>
        {repeat(6,i=><rect key={i} x={-11+i*3.9} y="-3.5" width="2.8" height="7" rx=".8"
          fill={lit?"#fff":fault?"#ff6558":"#526c99"}/>)}
        <path d="M-12 0H12" stroke="#263c67" strokeWidth=".7"/>
      </g>
      <g opacity={lit?1:0}>
        <path d={near?"M-12 0l-78 32 116 5L12 0Z":"M-12 0l-5 64 108-8L12 0Z"} fill={paint("beam")}/>
        <ellipse rx="47" ry="26" fill={paint("halo")} opacity=".76"/>
        <ellipse rx="21" ry="12" fill={paint("white")}/>
      </g>
    </g>;
  }
  function endFixture(right){
    const x=right?270:22,dir=right?-1:1;
    return basket?<g transform={at(x,88)}>
      <path d={`M${-8*dir} ${2*dir}v-21l${14*dir} ${-4*dir}`} stroke="#0f2347" strokeWidth="4" fill="none"/>
      <g transform={`translate(${6*dir} ${-2*dir}) matrix(.82 .4 0 1 0 0)`}>
        <rect x="-10" y="-28" width="20" height="13" fill="#c6ecff" fillOpacity=".72" stroke="#fafaff" strokeWidth="1.8"/>
        <rect x="-4" y="-22" width="8" height="6" fill="none" stroke="#d54120"/>
      </g>
      <ellipse cx={10*dir} cy={-16-3*dir} rx="4" ry="2" stroke="#ff4f1b" strokeWidth="2" fill="none"/>
    </g>:<g>
      <path d={`M${xy(x,76)}v-14L${xy(x-8*dir,76,11)}v11Z M${xy(x,76,14)}L${xy(x-8*dir,76,11)}L${xy(x-8*dir,100,11)}L${xy(x,100,14)}Z`}
        fill="#c3e3ff" fillOpacity=".48" stroke="#c3e3ff"/>
      <path d={`M${xy(x,76)}v-14L${xy(x,100,14)}v14`} stroke="white" fill="none" strokeWidth="2"/>
      <rect transform={side(x-8*dir,76,11)} width="24" height="11" fill={paint("net")}/>
    </g>;
  }

  return <svg id={id} viewBox="0 0 480 240" width="100%" aria-hidden="true" focusable="false" style={{display:"block",height:"auto"}}>
    <style>{`@media(prefers-reduced-motion:no-preference){#${id} g,#${id} rect{transition:opacity .55s,fill .4s}#${id} .door{transition:transform .65s}}`}</style>
    <defs>
      {glow("shade","#02091b")}{glow("halo","#45bdff")}{glow("white","#fff")}
      {glow("sun","#ff8b22")}{glow("mint","#39ffb3")}{glow("alarm","#ff403c")}
      {fade("floor",base,bright)}{fade("facade","#385783","#152949")}
      <linearGradient id={id+"beam"} x2="0" y2="1"><stop stopColor="#baf0ff" stopOpacity=".5"/><stop offset="1" stopColor="#baf0ff" stopOpacity="0"/></linearGradient>
      <pattern id={id+"net"} width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 3V0H3" fill="none" stroke="#fff" strokeWidth=".9"/></pattern>
      <pattern id={id+"ribs"} width="6" height="26" patternUnits="userSpaceOnUse"><path d="M1 0V26" stroke="#bce3ff" opacity=".23"/></pattern>
      <clipPath id={id+"entrance"}><rect width="34" height="22"/></clipPath>
    </defs>

    {/* Base and facade */}
    <ellipse cx="243" cy="155" rx="245" ry="70" fill={paint("shade")} transform="rotate(-8 243 155)"/>
    <g transform={floor(0,0,-29)}>
      <rect x="-7" y="-6" width="306" height="176" rx="7" fill="#04102a"/>
      <rect x="-3" y="-3" width="298" height="168" rx="4" fill="#284a75" stroke="#5680ae"/>
    </g>
    <g transform={side(0,0)}>
      <rect width="162" height="28" fill="#192d53"/>
      <rect width="162" height="28" fill={paint("ribs")}/>
      <path d="M0 3H162M0 24H162" stroke="#061634" strokeWidth="3"/>
      {repeat(4,i=><g key={i} transform={"translate("+(9+i*38)+" 7)"}>
        <rect width="30" height="13" rx="2" fill="#071833"/>
        {repeat(3,j=><rect key={j} x={3+9*j} y="2" width="6.5" height="9" fill={lit?"#9de9ff":"#395581"}/>)}
      </g>)}
    </g>
    <g transform={front(0,162)}>
      <rect width="292" height="28" fill={paint("facade")}/>
      <path d="M0 3H292M0 24H292" stroke="#061634" strokeWidth="3"/>
      <rect width="292" height="28" fill={paint("ribs")}/>
      {repeat(7,i=><g key={i} transform={"translate("+(7+i*40+(i>2?12:0))+" 7)"}>
        {i!==3&&<><rect width="32" height="13" rx="1" fill="#071832"/>
          {indoor&&i<3?repeat(3,j=><rect key={j} x="2" y={2+j*3.7} width="28" height="2.2" fill={warm?"#ffd98c":"#506c97"}/>):
            repeat(4,j=><rect key={j} x={2+j*7.5} y="2" width="5.6" height="9" fill={lit?"#91e3ff":"#35567a"}/>)}
        </>}
      </g>)}
      <g opacity={warm?1:0}><ellipse cx="61" cy="14" rx="91" ry="24" fill={paint("sun")} opacity=".64"/></g>
    </g>

    {/* Cutaway gym, grandstand and court */}
    <g transform={floor(0,0)}>
      <rect width="292" height="162" fill="#43618b" stroke="#81afe2" strokeWidth="1.5"/>
      <rect x="3" y="3" width="286" height="156" fill="#142648"/>
      <g transform="translate(22 26)">
        <rect x="-11" y="-7" width="270" height="138" fill={key}/>
        <rect width="248" height="124" fill={paint("floor")}/>
        {grass?repeat(6,i=><rect key={i} x={i*41.3} width="20.7" height="124" fill="#fff" opacity=".13"/>):
          basket&&repeat(21,i=><path key={i} d={"M0 "+i*6+"h248"} stroke="#76381e" opacity=".25"/>)}
        <g fill="none" stroke="#fff" strokeWidth="1.65">
          <path d="M0 0H248V124H0ZM124 0V124"/>
          <circle cx="124" cy="62" r={basket?15:19}/>
          <circle cx="124" cy="62" r="1" fill="white"/>
          {[false,true].map(right=><g key={String(right)} transform={right?"translate(248) scale(-1 1)":""}>
            {basket?<><path d="M0 42H47V82H0Z" fill={key}/><circle cx="47" cy="62" r="15"/><path d="M0 7h15a55 55 0 0 1 0 110H0"/></>:
              <><path d="M0 22H37V102H0M0 46H14V78H0M37 48a17 17 0 0 1 0 28"/><circle cx="26" cy="62" r="1.3"/></>}
          </g>)}
        </g>
      </g>
      <g opacity={lit?0:.61}><rect x="2" y="2" width="288" height="158" fill="#061534"/></g>
      <g opacity={lit?1:0}>{[54,236].map(x=><ellipse key={x} cx={x} cy="81" rx="100" ry="74" fill={paint("white")} opacity=".29"/>)}</g>
      <g opacity={warm?1:0}><ellipse cx="149" cy="27" rx="148" ry="39" fill={paint("sun")} opacity=".55"/></g>
    </g>
    {indoor&&<g transform={front(0,0,34)}>
      <rect width="292" height="34" fill={paint("facade")} stroke="#6284b6" strokeWidth="1.5"/>
      <rect width="292" height="34" fill={paint("ribs")}/>
      <path d="M0 0H292" stroke="#a8c7ed" strokeWidth="2"/>
      {[12,62,185,235].map(x=><g key={x} transform={"translate("+x+" 6)"}>
        <rect width="45" height="12" rx="2" fill="#091b3a"/>
        {repeat(6,i=><rect key={i} x={2+i*7} y="2" width="5" height="8" fill={warm?"#ffc265":"#6086ad"}/>)}
        <g opacity={warm?1:0}><ellipse cx="22" cy="12" rx="42" ry="25" fill={paint("sun")} opacity=".77"/></g>
      </g>)}
    </g>}
    {repeat(3,i=><g key={i} transform={front(5,5+i*6,15-i*5)}>
      <path d="M0 0H282" stroke="#0b1c3e" strokeWidth="7"/>
      {repeat(4,j=><path key={j} d={"M"+(j*73)+" 0h62"} stroke={i===1?"#4479cc":"#7493cb"} strokeWidth="4.3" strokeDasharray="5 1.3"/>)}
    </g>)}
    {endFixture(false)}{endFixture(true)}
    <g opacity={occupied?1:0}>
      {[[73,109],[111,58],[127,108],[168,81],[194,122],[231,68]].map(([x,y],i)=><g key={i} transform={at(x,y)}>
        <ellipse cx="2" cy="0" rx="7" ry="2.3" fill="#091934" opacity=".38"/>
        <path d="M-3 0l3-6 3 6" fill="none" stroke="#152448" strokeWidth="2.3" strokeLinecap="round"/>
        <path d="M0-5v-6" stroke={i<3?"#d4ff58":"#fff"} strokeWidth="6" strokeLinecap="round"/>
        <circle cy="-14" r="2.8" fill="#152448"/>
      </g>)}
      <circle transform={at(159,84,2)} r="2.7" fill={basket?"#ff7426":"#fff"} stroke="#0d2251"/>
    </g>

    {/* Floodlights and entrance */}
    {flood(24,7,44,false)}{flood(248,7,37,false)}{flood(10,156,57,true)}{flood(274,156,53,true)}
    <g transform={floor(120,162,-28)}>
      <rect width="52" height="23" fill="#344c73" stroke="#739ccd"/>
      <path d="M0 4H52M0 9H52M0 14H52M0 19H52" stroke="#1b3258" strokeWidth="2"/>
      <g opacity={access?1:0}><rect width="52" height="22" fill={paint("mint")}/><path d="M20 14l6-6 6 6" stroke="white" strokeWidth="2.5" fill="none"/></g>
    </g>
    <g transform={front(129,163,-4)}>
      <rect x="-4" y="-3" width="42" height="26" fill="#0d2243" stroke="#6b95c1" strokeWidth="2"/>
      <rect width="34" height="22" fill="#173358"/>
      <g opacity={access?1:0}><rect width="34" height="22" fill={paint("mint")}/><ellipse cx="17" cy="10" rx="49" ry="32" fill={paint("mint")} opacity=".69"/></g>
      <g clipPath={paint("entrance")}>
        {[-1,1].map(dir=><g key={dir} className="door" style={{transform:"translateX("+(access?dir*14:0)+"px)"}}>
          <rect x={dir===1?17:0} width="17" height="22" fill="#42608b" stroke="#0c2046"/>
          <rect x={dir===1?19:2} y="2" width="13" height="14" fill="#132449"/>
          <path d={"M"+(dir===1?19:2)+" 10h13"} stroke="#758aad"/>
        </g>)}
      </g>
      <rect x="-5" y="-5" width="44" height="3" rx="1" fill={access?"#68ffc7":"#87a5d6"}/>
      <rect x="-4" y="2" width="2" height="16" fill={access?"#8bffbd":"#ff8b58"}/>
    </g>
    <g transform={at(146,5,21)} opacity={fault?1:0}>
      <ellipse rx="52" ry="35" fill={paint("alarm")}/>
      <path d="M0-16l17 30h-34Z" fill="#f34139" stroke="white" strokeWidth="2" strokeLinejoin="round"/>
      <path d="M0-5v7m0 5v.1" stroke="white" strokeWidth="3.5" strokeLinecap="round"/>
    </g>
  </svg>;
}
