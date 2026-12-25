export default function Schermi(){
  return <main style={{background:"#ccd5e2",display:"flex",gap:14,padding:10,overflow:"auto",height:"100dvh"}}>
    {[320,390,540].map(width=><iframe key={width} title={width+"px"} src="/gioca" width={width} style={{flexShrink:0,border:0,height:"100%"}}/>)}
  </main>
}
