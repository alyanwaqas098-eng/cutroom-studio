'use strict'
// A local timeline clock drives the source decoders, captions and Web Audio.
// The MP4 player stays separate so the full-resolution review is always available.
const StudioLive=(()=>{
 const canvas=document.querySelector('#stage'),ctx=canvas.getContext('2d',{alpha:false})
 const W=720,H=960,tmp=document.createElement('canvas'),mask=tmp.getContext('2d',{willReadFrequently:true})
 tmp.width=270;tmp.height=360
 const skull=new Image();skull.src='emblem'
 const bounded=(x,a,b)=>Math.max(a,Math.min(b,x)),ease=x=>(x=bounded(x,0,1),x*x*(3-2*x))
 let model,sheet,active=false,running=false,priming=false,clock,gain,anchor=0,raf=0,serial=0
 let front=0,last=null,origin='',preload=0,warning='',audioKey='',lastPos=0,lastSound=0,paintQueued=0
 const decoded=new Map(),sprites=new Map(),strips=new Map(),voices=new Map()
 const players=[0,1].map(()=>{
   let v=document.createElement('video')
   v.muted=true;v.playsInline=true;v.preload='auto'
   v.onseeked=v.onloadeddata=()=>{if(!running)refresh()}
   v.onerror=()=>{if(active&&v.src){stop();warn('Live decode unavailable. Use Build HQ for this source.')}}
   return v
 })
 function warn(s){if(warning!==s){warning=s;toast(s)}}
 function refresh(){
  if(active&&!running&&!paintQueued)paintQueued=requestAnimationFrame(()=>{paintQueued=0;if(active&&!running)paint(F)})
 }
 function memo(map,key,max,fn){
  if(!map.has(key)){
   const entry={value:null}
   map.set(key,entry)
   entry.promise=fn().then(result=>{entry.value=result;refresh();return result}).catch(e=>{entry.value=false;warn(e.message);return false})
   if(map.size>max)map.delete(map.keys().next().value)
  }
  const val=map.get(key);map.delete(key);map.set(key,val)
  return val
 }
 function wordArt(row){
  return memo(sprites,JSON.stringify(row),32,async()=>{
   const res=await fetch('wordart',{method:'POST',headers:{'X-Cutroom':'1'},body:JSON.stringify(row)})
   if(!res.ok)throw Error('Check the caption text and timing.')
   return Promise.all((await res.json()).map(async([t,x,y,face,src])=>{
    const im=new Image();im.src='data:image/png;base64,'+src;await im.decode()
    return {t,x,y,face,im}
   }))
  })
 }
 function captions(t){
  for(const row of sheet.captions){
   if(t<row[0]||t>=row[1])continue
   const labels=wordArt(row).value
   if(!labels){
    const lines=row[4].split('|')
    ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=6;ctx.strokeStyle='#141419';ctx.fillStyle='white';ctx.font='800 '+Math.round(row[3]*1.35)+'px Outfit, sans-serif'
    lines.forEach((l,i)=>{
     let text=l.split(' ').filter(z=>+z.split(':')[0]<=t).map(z=>z.split(':').slice(2).join(':')).join(' ')
     let y=row[2]*H+(i-(lines.length-1)/2)*row[3]*1.65
     ctx.strokeText(text,W/2,y,650);ctx.fillText(text,W/2,y,650)
    })
    ctx.restore();continue
   }
   const exit=Math.min(1,(row[1]-t)/.09)
   for(const {t:when,im,x,y,face} of labels){
    if(when>t)continue
    const age=t-when,hit=face==='hit',soft=['script','note','serif'].includes(face)
    const r=Math.min(1,age/(hit?.084:soft?.145:.115)+.19)
    const z=1-(hit?.44:.25)*(1-r)**2+(hit?.134:['race','script'].includes(face)?.06:.025)*Math.sin(Math.PI*Math.min(1,age/(hit?.18:.22)))
    const jitter=face==='tremor'?Math.max(0,1-age/.38):0
    ctx.globalAlpha=Math.min(1,r*1.24)*exit
    ctx.drawImage(im,x+im.width*(1-z)/2+Math.sin(age*71)*5*jitter,y+im.height*(1-z)/2+32*(1-r)**2-9*(1-exit)**2+Math.cos(age*58)*3*jitter,im.width*z,im.height*z)
   }
   ctx.globalAlpha=1
  }
 }
 function overlay(row,f){
  const [a,b,id,blend,opacity,offset]=row
  if(f<a||f>=b||!opacity)return
  const k=byId[id]?.still?0:f-a+offset
  const im=overlayPart(id,Math.floor(k/30)).value
  if(!im)return
  const y=Math.min(im.naturalHeight-360,Math.floor((k%30)/4)*360)
  ctx.save();ctx.globalAlpha=opacity/100
  if(blend==='green'){
   mask.clearRect(0,0,270,360);mask.drawImage(im,0,-y)
   const buf=mask.getImageData(0,0,270,360),v=buf.data
   for(let i=0;i<v.length;i+=4){
    const mx=Math.max(v[i],v[i+2])
    v[i+3]*=bounded((87-v[i+1]+mx)*4/255,0,1);v[i+1]=Math.min(mx+12,v[i+1])
   }
   mask.putImageData(buf,0,0);ctx.drawImage(tmp,0,0,W,H)
  }else{
   ctx.globalCompositeOperation=blend==='normal'?'source-over':blend
   ctx.drawImage(im,0,y,270,360,0,0,W,H)
  }
  ctx.restore()
 }
 function overlayPart(id,n){
  return memo(strips,id+'-'+n,12,async()=>{
   const im=new Image();im.src='layer?id='+encodeURIComponent(id)+'&slice='+n;await im.decode();return im
  })
 }
 function ahead(f){
  for(let row of sheet.captions)if(row[0]*60<f+115&&row[1]*60>f)wordArt(row)
  for(let [a,b,id,,,o] of sheet.overlays||[]){
   if(a>f+55||b<=f)continue
   const k=byId[id]?.still?0:Math.max(0,f-a)+o
   overlayPart(id,Math.floor(k/30))
   if(!byId[id]?.still&&a-o+30*(Math.floor(k/30)+1)<b)overlayPart(id,Math.floor(k/30)+1)
  }
 }
 function rect(v,cx,cy,height,dy,dh){
  const h=Math.min(model.info.h,model.info.w*dh/W,Math.max(8,height)),w=h*W/dh
  const x=bounded(cx-w/2,0,model.info.w-w),y=bounded(cy-h/2,0,model.info.h-h)
  ctx.drawImage(v,x,y,w,h,0,dy,W,dh)
 }
 function composite(v,s,f){
  const [a,b,k,speed,keys]=s
  let [,x,y,h]=keyAt(s,f-a)
  for(let [hit,force] of sheet.shake){
   let u=f-hit
   if(u>=0&&u<16){let amp=force*(1-u/16)**2;x+=amp*Math.sin(2.39*u);y+=amp*Math.cos(1.7*u);h-=2.4*amp}
  }
  for(const [l,r,factor] of sheet.punch||[])if(l<=f&&f<r)h/=1+(factor-1)*Math.sin(Math.PI*(f-l)/(r-l))**2
  if(storyMode){
   const scale=Math.min(W/model.info.w,H/model.info.h)
   const w=model.info.w*scale,h=model.info.h*scale
   ctx.fillStyle='#0c0e13';ctx.fillRect(0,0,W,H);ctx.drawImage(v,(W-w)/2,(H-h)/2,w,h);return
  }
  const fx=comboActive(sheet,f)
  for(const [kind,z,w] of fx){
   if(kind==='push')h/=1+.32*w*Math.sin(Math.PI*z)**2
   if(kind==='impact')h/=1+.37*w*(1-z)**3
   if(kind==='drift'){const g=Math.sin(Math.PI*z);x+=h*.11*w*Math.sin(2*Math.PI*z)*g;h/=1+.27*w*g}
   if(kind==='shake'){const amp=h*.03*w*(1-z)**2;x+=amp*Math.sin(z*27);y+=amp*Math.cos(z*22);h-=3*amp}
  }
  const split=sheet.split.find(q=>q[0]<=f&&q[1]>f),u=f-sheet.finish
  ctx.save()
  ctx.filter=storyMode?'none':u>=0?'saturate(49%) contrast(116%) sepia(17%) brightness(94%)':'contrast(106.7%) brightness(98%) saturate('+(sheet.colorStrength??100)+'%)'
  if(split){
   const dt=f-(sheet.split_hit??-99)
   for(let i=0;i<2;i++){
    let [px,py,ph]=split.slice(2+3*i,5+3*i)
    if(dt>=0&&dt<14){px+=14*Math.sin(1.85*dt)*(1-dt/14)**2;py+=8*Math.cos(2.4*dt)*(1-dt/14)**2}
    rect(v,px,py,ph*(1-.07*ease((f-split[0])/(split[1]-split[0]))),i*480,480)
   }
   ctx.fillStyle='#080909';ctx.fillRect(0,478,W,4)
  }else rect(v,x,y,h,0,H)
  ctx.restore()
  for(const [hit,color,length] of sheet.tints){
   let dt=f-hit
   if(dt>=0&&dt<length){ctx.globalAlpha=.84*(1-dt/length);ctx.fillStyle=color==='red'?'#f51d03':'#07c516';ctx.fillRect(0,0,W,H);ctx.globalAlpha=1}
  }
  for(const hit of sheet.wipes){
   let dt=f-hit
   if(dt>=-8&&dt<28){
    if(dt>=0&&dt<26){ctx.save();ctx.filter='grayscale('+Math.round(96*(1-dt/26))+'%) blur('+Math.max(0,5-dt*.4)+'px)';ctx.drawImage(canvas,0,0);ctx.restore()}
    if(dt<10){
     ctx.fillStyle='rgba(255,255,255,.7)'
     for(let i=0;i<12;i++){let yy=(i*167+dt*72+H)%H;ctx.drawImage(canvas,0,yy,W,7,(i%4-2)*24,yy,W,7);ctx.fillRect(0,yy,W,i%3+1)}
     if(Math.abs(dt)<3){ctx.fillRect(0,360+dt*150,W,25);ctx.fillStyle='#ffffff40';ctx.fillRect(0,0,W,H)}
    }
   }
  }
  if(u>=0){
   let grad=ctx.createRadialGradient(360,450,110,360,500,650)
   grad.addColorStop(0,'#0000');grad.addColorStop(1,'#090506a0');ctx.fillStyle=grad;ctx.fillRect(0,0,W,H)
   if(sheet.skull&&skull.naturalWidth)ctx.drawImage(skull,296,451,128,128)
  }
  for(const row of sheet.overlays||[])overlay(row,f)
  ctx.save()
  for(const [kind,z,w] of fx){
   ctx.save()
   if(kind==='dip'){ctx.globalAlpha=w*Math.sin(Math.PI*z)**2;ctx.fillStyle='#000';ctx.fillRect(0,0,W,H)}
   if(['red','green','flash'].includes(kind)){
    ctx.globalAlpha=w*(kind==='flash'?(1-z)**3:.84*(1-z));ctx.fillStyle=kind==='red'?'#f51d03':kind==='green'?'#07c516':'white';ctx.fillRect(0,0,W,H)
   }
   if(['wipe','focus','mono'].includes(kind)){
    ctx.filter=kind==='mono'?'grayscale('+w*(1-z)**2+')':'blur('+(kind==='wipe'?6:9)*w*Math.sin(Math.PI*z)+'px)'
    ctx.drawImage(canvas,0,0)
    if(kind==='wipe'){ctx.globalAlpha=w*Math.max(0,1-Math.abs(z-.23)*4);ctx.fillStyle='#ffffff88';ctx.fillRect(0,0,W,H)}
   }
   ctx.restore()
  }
  for(const [kind,z,w] of fx)if(kind==='emphasis'){const m=1+.22*w*Math.sin(Math.PI*z);ctx.translate(W/2,H*.69);ctx.scale(m,m);ctx.translate(-W/2,-H*.69)}
  captions(f/60)
  ctx.restore()
  if(u>=0){
   if(u<20){
    const hh=Math.max(4,Math.round(360/(1+95*(1-u/20)**2)))
    mask.drawImage(canvas,0,0,270,hh);ctx.globalAlpha=1-ease((u-10)/10);ctx.drawImage(tmp,0,0,270,hh,0,0,W,H);ctx.globalAlpha=1
   }
   ctx.fillStyle='rgba(255,250,240,'+(u<2?.62:.28*Math.max(0,1-u/28))+')';ctx.fillRect(0,0,W,H)
   if(f>=sheet.length-31){ctx.fillStyle='rgba(0,0,0,'+ease((f-sheet.length+31)/30)+')';ctx.fillRect(0,0,W,H)}
  }
 }
 function sourceFrame(s,f){
  let k=Math.floor(s[2]+(f-s[0])*model.info.fps*s[3]/60+.00001)
  if(sheet.hold&&f>=sheet.hold[0])k=Math.min(k,sheet.hold[1])
  return k
 }
 function sourceTime(s,f){return Math.min(model.info.seconds-.001,(sourceFrame(s,f)+.08)/model.info.fps)}
 function position(v,t){
  if(v.readyState===0&&v.preload==='none')return
  if(Math.abs(v.currentTime-t)>.006)v.currentTime=Math.max(0,t)
 }
 function paint(f){
  if(!active||!sheet)return
  const idx=sheet.shots.findIndex(s=>s[0]<=f&&f<s[1]),s=sheet.shots[idx]
  if(!s)return
  const want=sourceTime(s,f),cut=last!==s,other=players[1-front]
  if(cut&&Math.abs(other.currentTime-want)+.012<Math.abs(players[front].currentTime-want)){
   players[front].pause();front=1-front
  }
  const v=players[front];last=s
  const freeze=sheet.hold&&f>=sheet.hold[0]&&sourceFrame(s,f)===sheet.hold[1]
  const play=running&&s[3]>=.0625&&s[3]<=16&&!freeze
  if(!play||Math.abs(v.currentTime-want)>(cut?.055:.105)){
   if(!play)v.pause()
   if(!v.seeking||!play||cut)position(v,want)
  }
  if(play){
   if(v.playbackRate!==s[3])v.playbackRate=s[3]
   if(v.paused&&!v.ended)v.play().catch(err=>{if(err.name!=='AbortError')warn('Video playback unavailable. Try Build HQ.')})
  }
  if(v.readyState>=2&&v.videoWidth&&!v.seeking){
   composite(v,s,f);canvas.hidden=false;still.hidden=true;$('#waiting').hidden=true
  }
  if(cut||f>=preload){
   preload=f+10;ahead(f)
   if(s[1]-f<90){
    const next=sheet.shots[idx+1],standby=players[1-front]
    if(next){standby.pause();position(standby,sourceTime(next,next[0]))}
   }
  }
 }
 // Stereo audio windows are decoded once, then cues are scheduled against the
 // audio device clock. Motion can skip a picture without slowing speech.
 function setupSound(){
  if(clock)return
  clock=new AudioContext({latencyHint:'interactive'})
  gain=clock.createGain();gain.gain.value=video.muted?0:1
  const limit=clock.createDynamicsCompressor();limit.threshold.value=-4;limit.ratio.value=18;limit.attack.value=.002;limit.release.value=.12
  gain.connect(limit);limit.connect(clock.destination)
 }
 function samples(id,n){
  const key=id+'&block='+n
  return memo(decoded,key,20,async()=>{
   const r=await fetch('pcm?id='+key)
   if(!r.ok)throw Error('Live audio unavailable. Check the source or use Build HQ.')
   const data=new Int16Array(await r.arrayBuffer())
   if(!data.length)return null
   const b=clock.createBuffer(2,data.length/2,24000)
   let peak=.0001
   for(let ch=0;ch<2;ch++){
    let arr=b.getChannelData(ch)
    for(let i=0;i<arr.length;i++){arr[i]=data[i*2+ch]/32768;peak=Math.max(peak,Math.abs(arr[i]))}
   }
   return {b,peak}
  })
 }
 function bed(t){
  const knots=sheet.bed
  if(t<=knots[0][0])return knots[0][1]
  for(let i=1;i<knots.length;i++){
   const [s,x]=knots[i-1],[e,y]=knots[i]
   if(t<=e)return x+(y-x)*(t-s)/(e-s||1)
  }
  return knots.at(-1)[1]
 }
 function windows(t){
  const rows=[]
  for(const [a,s,e] of sheet.audio)rows.push([a,a+e-s,model.source,s,'source',0])
  for(const [a,id,offset,db,length] of [...sheet.sounds,...comboSounds(sheet)])rows.push([a-offset,a-offset+length,id,0,'cue',db])
  // Replace the mix with the captured audio in protected intervals.
  for(const [i,lock] of model.locks.entries()){
   if(!lock.pcm)continue
   const a=lock.a/60,b=lock.b/60
   for(let m=rows.length-1;m>=0;m--){
    const [l,r,id,s,type,level]=rows[m]
    if(l>=b||r<=a)continue
    rows.splice(m,1)
    if(l<a)rows.push([l,a,id,s,type,level])
    if(r>b)rows.push([b,r,id,s+b-l,type,level])
   }
   rows.push([a,b,model.id+'&rev='+model.rev+'&lock='+i,0,'lock',0])
  }
  let list=[]
  for(const [i,[l,r,id,s,type,level]] of rows.entries()){
   if(r<=t||l>t+2)continue
   for(let n=Math.floor((s+Math.max(0,t-l))/12);n*12<s+r-l&&n*12<s+t+2-l;n++){
    const a=Math.max(l,l+n*12-s),b=Math.min(r,l+(n+1)*12-s,sheet.length/60)
    if(a>=b)continue
    list.push({key:i+'-'+n,a,b,from:s+a-l-12*n,type,level,entry:samples(id,n),l,r})
   }
  }
  return list
 }
 function silence(){
  for(const obj of voices.values())try{obj.stop()}catch{}
  voices.clear()
 }
 function schedule(){
  const t=clock.currentTime-anchor
  for(const {key,a,b,from,type,level,entry,l,r} of windows(Math.max(0,t))){
   if(voices.has(key)||!entry.value)continue
   const start=Math.max(a,t),{b:buffer,peak}=entry.value
   const offset=Math.max(0,from+start-a),dur=Math.min(b-start,buffer.duration-offset)
   if(dur<=0)continue
   let node=clock.createBufferSource(),vol=clock.createGain()
   node.buffer=buffer;node.connect(vol);vol.connect(gain)
   const db=x=>10**(x/20)
   const amp=at=>{
    let k=type==='cue'?db(level)/peak:type==='source'?db(bed(at)):1
    if(type==='source')k*=bounded(Math.min(at-l,r-at)/.0075,0,1)
    if(type==='cue')k*=bounded((r-at)/.075,0,1)
    if(type!=='lock')k*=bounded((sheet.length/60-at)/.5,0,1)
    return k
   }
   vol.gain.setValueAtTime(amp(start),Math.max(0,anchor+start))
   for(let at=start+.01;at<start+dur;at+=.01)vol.gain.linearRampToValueAtTime(amp(at),anchor+at)
   vol.gain.linearRampToValueAtTime(amp(start+dur),anchor+start+dur)
   voices.set(key,node);node.onended=()=>{node.disconnect();vol.disconnect()}
   node.start(Math.max(0,anchor+start),offset,dur)
  }
 }
 function refreshMix(){
  const key=JSON.stringify([model.source,model.locks,sheet.audio,sheet.bed,sheet.sounds,comboSounds(sheet),sheet.length])
  if(key===audioKey)return
  audioKey=key;silence()
  if(running)schedule()
 }
 function stop(){
  serial++;cancelAnimationFrame(raf)
  running=priming=false;silence()
  for(const v of players)v.pause()
  if(active){$('#play').innerHTML=icon('play');$('#waiting').hidden=true}
 }
 function show(on){
  if(!on){stop();active=false;canvas.hidden=true;last=null;return}
  stamp='';clearTimeout(wait);video.pause();still.hidden=true;$('#waiting').hidden=true
  active=true;canvas.hidden=false
  if(origin!==model.source){
   origin=model.source;last=null
   ctx.fillStyle='#101116';ctx.fillRect(0,0,W,H)
   $('#waiting').hidden=false
   for(const v of players)v.src='asset?id='+encodeURIComponent(origin)
  }
  paint(F)
 }
 function update(p,j,on){
  if(!on||model?.id!==p.id)stop()
  model=p;sheet=j;refreshMix();preload=0
  show(on)
 }
 function move(f){if(active){preload=0;paint(f)}}
 function step(){
  if(!running)return
  const t=clock.currentTime-anchor
  if(t>=sheet.length/60){stop();F=sheet.length-1;paint(F);pos();return}
  const f=bounded(Math.floor(t*60),0,sheet.length-1)
  if(f!==F||!last){F=f;paint(F);pos()}
  if(t-lastSound>.06){schedule();lastSound=t}
  if(t-lastPos>.18){
   const head=$('.head'),scroll=$('#scroll')
   if(head&&scroll){const r=head.getBoundingClientRect(),s=scroll.getBoundingClientRect();if(r.left>s.right||r.left<s.left)scroll.scrollLeft+=r.left-s.left-50}
   lastPos=t
  }
  raf=requestAnimationFrame(step)
 }
 async function play(){
  if(running||priming){stop();paint(F);return}
  if(F>=sheet.length-1)F=0
  const ticket=++serial
  listen.pause();setupSound();priming=true;$('#play').innerHTML=icon('pause')
  try{
   const wake=clock.resume()
   paint(F);ahead(F)
   const needs=windows(F/60).filter(x=>x.a<=F/60+.35).map(x=>x.entry.promise)
   const v=players[front]
   if(v.readyState<2||v.seeking)needs.push(new Promise(done=>v.addEventListener(v.seeking?'seeked':'loadeddata',done,{once:true})))
   await wake
   await Promise.race([Promise.all(needs),new Promise(r=>setTimeout(r,1500))])
   if(ticket!==serial)return
   anchor=clock.currentTime-F/60+.035;lastPos=lastSound=-10
   running=true;priming=false;schedule();paint(F);step()
  }catch(e){stop();throw e}
 }
 function mute(){if(gain)gain.gain.value=video.muted?0:1}
 window.addEventListener('pagehide',stop)
 return {play,update,stop,move,mute,get active(){return active},get playing(){return running||priming}}
})()
