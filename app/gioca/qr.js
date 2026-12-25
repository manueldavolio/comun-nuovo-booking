"use client";
export async function makeQR(text){
  const factory=(await import("qrcode-generator")).default;
  const qr=factory(0,"M");qr.addData(text);qr.make();
  return qr.createDataURL(8,32);
}

export async function scanQR(form,done){
  const video=form.querySelector("video"),status=form.querySelector("[data-cam-status]");
  if(!navigator.mediaDevices?.getUserMedia)throw Error("Fotocamera non disponibile. Inserisci il codice.");
  const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:720}},audio:false});
  let timer,observer;
  const stop=()=>{clearTimeout(timer);stream.getTracks().forEach(t=>t.stop());observer?.disconnect();video.srcObject=null;video.hidden=true};
  if(!form.isConnected){stop();return}
  observer=new MutationObserver(()=>{if(!form.isConnected)stop()});
  observer.observe(document.body,{childList:true});
  form.closest("dialog").addEventListener("close",stop,{once:true});
  document.addEventListener("visibilitychange",stop,{once:true});
  try{
    video.srcObject=stream;video.hidden=false;await video.play();
    const decode=(await import("jsqr")).default;
    const canvas=document.createElement("canvas"),g=canvas.getContext("2d",{willReadFrequently:true});
    status.textContent="Inquadra il QR di Tap&Play.";
    const until=Date.now()+45000;
    function frame(){
      if(!form.isConnected||!video.srcObject)return stop();
      if(Date.now()>until){stop();done("");return}
      if(video.readyState>=2&&video.videoWidth){
        canvas.width=Math.min(800,video.videoWidth);canvas.height=Math.round(canvas.width*video.videoHeight/video.videoWidth);
        g.drawImage(video,0,0,canvas.width,canvas.height);
        const result=decode(g.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
        if(result?.data?.match(/^TP1-[A-F0-9]{16}$/)){stop();done(result.data.slice(4));return}
      }
      timer=setTimeout(frame,220);
    }
    frame();
  }catch(error){stop();throw error}
}
