'use strict'
const outputSizes={'3:4':[720,960],'9:16':[720,1280],'1:1':[960,960],'4:5':[768,960],'16:9':[1728,972]}
let outputRatio='3:4',outputFPS=60
function setOutput(r,f){
 outputRatio=r;outputFPS=Number(f)
 localStorage.setItem('output_'+P.id,JSON.stringify([r,outputFPS]))
 $('#output').textContent=r+' · '+outputFPS+' fps'
 const [w,h]=outputSizes[r],box=$('#viewport')
 box.style.setProperty('--frameWidth',Math.min(100,75*h/w)+'%')
 box.style.setProperty('--frameHeight',Math.min(100,100*w/h/.75)+'%')
 box.style.aspectRatio=w+'/'+h
 fitOutput()
}
function fitOutput(){
 const box=$('#viewport'),[w,h]=outputSizes[outputRatio]
 const monitor=$('#monitor'),height=parseFloat(getComputedStyle(monitor).gridTemplateRows.split(' ')[1])
 box.style.width=Math.min(monitor.clientWidth-24,height*w/h)+'px'
}
function outputSettings(exporting){
 const ratios=Object.keys(outputSizes).map(r=>'<option '+(r===outputRatio?'selected':'')+'>'+r+'</option>').join('')
 dialog(exporting?'Export to Memory':'Output frame','<h3>'+esc(P.name)+'</h3><div class="fields"><label>Canvas<select id="ratioSelect">'+ratios+'</select></label><label>Frame rate<select id="fpsSelect"><option value="60">60 fps</option><option value="30">30 fps</option></select></label></div>'+(exporting?'<label>Video encoder<select id="videoEncoder"><option value="cpu">CPU · Original quality</option><option value="gpu">NVIDIA GPU · NVENC</option></select></label><p>NVIDIA mode also tries hardware decoding for compatible sources. Composition and audio use the CPU.</p>':'')+'<div id="formatDemo"><div></div></div><p id="formatText"></p><p>The edit stays at 60 fps. Other shapes fit the complete 3:4 picture with dark margins to keep captions visible.</p>'+btn(exporting?'render':'setFormat',exporting?'Save export':'Preview frame',exporting?'upload':'check','accent'))
 $('#fpsSelect').value=outputFPS
 const update=()=>{
  const r=$('#ratioSelect').value,[w,h]=outputSizes[r]
  const el=$('#formatDemo');el.style.aspectRatio=w+'/'+h;el.style.width=Math.min(245,134*w/h)+'px'
  el.firstChild.style.width=Math.min(100,75*h/w)+'%'
  el.firstChild.style.height=Math.min(100,100*w/h/.75)+'%'
  $('#formatText').textContent=w+' × '+h+' · H.264 · Stereo AAC'
 }
 $('#ratioSelect').onchange=update;update()
}
let changed=[],events=[],codeTab='all',lastDraft=null
function codeUpdate(prev=null){
 if(!P)return
 if(prev&&prev.id!==P.id){events=[];changed=[];lastDraft=null}
 if(!prev||prev.rev!==P.rev||prev.id!==P.id){
  changed=prev?.id===P.id?Object.keys({...prev.sheet,...J}).filter(k=>JSON.stringify(prev.sheet[k])!==JSON.stringify(J[k])):[]
  events.unshift('r'+P.rev+'   '+(changed.join(', ')|| (prev?.id===P.id?'Project settings':'Opened')))
  events=events.slice(0,12)
 }
 paintCode()
}
function paintCode(){
 if($('#codePane').hidden||!P)return
 const sheet=draftSheet||J
 const el=$('#codeBody'),scroll=el.scrollTop
 $('#codeInfo').textContent='Rev '+P.rev+'   ·   '+(draftSheet?'Inspector preview':'Saved locally')
 $('#codeHistory').textContent=events.join('\n')
 const entries=Object.entries(sheet).filter(([k])=>codeTab==='all'||changed.includes(k)||JSON.stringify(sheet[k])!==JSON.stringify(J[k]))
 el.innerHTML=entries.length?'{\n'+entries.map(([k,v])=>{
 const highlight=changed.includes(k)||JSON.stringify(sheet[k])!==JSON.stringify(J[k])
 const value=Array.isArray(v)&&v.length?'[\n    '+v.map(x=>JSON.stringify(x)).join(',\n    ')+'\n  ]':JSON.stringify(v)
 return '<span class="'+(highlight?'diff':'')+'">  <b>'+esc(JSON.stringify(k))+'</b>: '+esc(value)+'</span>'
 }).join(',\n')+'\n}':'No changes since opening this project.'
 el.scrollTop=scroll
}
function toggleCode(){
 const pane=$('#codePane');pane.hidden=!pane.hidden;document.body.classList.toggle('coding',!pane.hidden)
 if(!pane.hidden)paintCode()
 fitOutput();draw()
}
function cameraBar(e){
 const bar=$('#cameraBar'),index=num('key'),len=e[1]-e[0]
 bar.innerHTML='<div class="row">'+btn('point:prev','‹','','','Previous keyframe')+'<span class="space">Point '+(index+1)+' / '+e[4].length+'</span>'+btn('point:remove','Remove','','small')+btn('point:next','›','','','Next keyframe')+'</div><div id="keyRail"><i></i>'+e[4].map(([t],n)=>'<button data-point="'+n+'" class="'+(index===n?'current':'')+'" style="left:'+Math.min(100,t/len*100)+'%" title="Frame '+t+' · Drag to retime"></button>').join('')+'</div>'
 const rail=$('#keyRail')
 rail.onpointerdown=ev=>{
  const pin=ev.target.closest('[data-point]')
  if(!pin||busy||pending)return
  if(draftSheet)return toast('Apply or revert the Inspector preview first.')
  const i=+pin.dataset.point,keys=e[4],rect=rail.getBoundingClientRect(),rev=P.rev,id=P.id
  let t=keys[i][0]
  pauseAll();pin.setPointerCapture(ev.pointerId)
  pin.onpointermove=m=>{
   if(Math.abs(m.clientX-ev.clientX)<3)return
   t=clamp(Math.round(len*(m.clientX-rect.left)/rect.width),i?keys[i-1][0]+1:0,i+1<keys.length?keys[i+1][0]-1:len)
   pin.style.left=t/len*100+'%';pin.title='Frame '+t
   bar.querySelector('.space').textContent='Frame '+t
  }
  pin.onpointercancel=()=>inspector()
  pin.onpointerup=async()=>{
   pin.onpointermove=null
   if(id!==P.id||P.rev!==rev)return
   try{
    if(t!==keys[i][0]){const j=structuredClone(J);j.shots[sel[1]][4][i][0]=t;await commit(j)}
    gotoPoint(i)
   }catch(err){inspector();fail(err)}
  }
 }
 updateRail()
}
function updateRail(){
 const cursor=$('#keyRail i')
 if(cursor&&sel[0]==='shots'){const s=J.shots[sel[1]];cursor.style.left=100*clamp((F-s[0])/(s[1]-s[0]),0,1)+'%'}
}
function gotoPoint(n){
 const s=J.shots[sel[1]]
 $('#key').value=clamp(n,0,s[4].length-1);$('#key').onchange()
}
async function pointAction(op){
 if(draftSheet||pending)throw Error('Apply or revert the Inspector preview first.')
 const i=num('key'),j=structuredClone(J),keys=j.shots[sel[1]][4]
 if(op!=='remove')return gotoPoint(i+(op==='prev'?-1:1))
 if(keys.length===1)throw Error('Each shot needs one camera point.')
 keys.splice(i,1);await commit(j);gotoPoint(i)
}
function mediaCard(it){
 return '<div class="mediaCard" title="'+esc(it.name)+'"><button class="thumb" data-a="clip:'+it.id+'"><img loading="lazy" src="poster?id='+it.id+'&t='+(it.group==='Episodes'?12:.4)+'" alt="">'+icon('play')+'</button><div><strong>'+esc(it.name)+'</strong><small>'+esc(it.group)+'</small>'+btn('new:'+it.id,'','plus','','Create project')+'</div></div>'
}
function soundCard(it){
 return '<div class="audioCard" data-sound="'+it.id+'" draggable="true" title="'+esc(it.name)+' · Drag to timeline">'+btn('listen:'+it.id,'','play','audition','Preview sound')+'<div><strong>'+esc(it.name)+'</strong><small>'+esc(it.group)+'</small></div>'+btn('sound:'+it.id,'','plus','','Add at playhead')+'<progress max="1" value="0"></progress></div>'
}
function listenUI(){
 for(const row of $$('.audioCard')){
  const current=row.dataset.sound===listen.dataset.id,playing=current&&!listen.paused
  if(row.classList.contains('playing')!==playing){
   row.classList.toggle('playing',playing);row.querySelector('.audition').innerHTML=icon(playing?'pause':'play')
  }
  row.querySelector('progress').value=current&&listen.duration?listen.currentTime/listen.duration:0
 }
}
function dragHint(x,y,t,label){
 const d=$('#dragHint');d.hidden=false;d.textContent=label+'  ·  '+frameTime(t)
 d.style.left=Math.max(6,Math.min(innerWidth-d.offsetWidth-10,x+12))+'px';d.style.top=Math.max(6,y-44)+'px'
}
function clearFeedback(){
 $('#dragHint').hidden=true;document.body.classList.remove('moving')
 $('.lifted')?.classList.remove('lifted');$('#scroll').classList.remove('dropAudio')
}
function installUI(){
 new ResizeObserver(fitOutput).observe($('#monitor'))
 for(const k of ['play','pause','timeupdate','ended'])listen.addEventListener(k,listenUI)
 let dragged=null
 document.addEventListener('dragstart',e=>{
  const row=e.target.closest('.audioCard');if(!row)return
  dragged=row.dataset.sound;e.dataTransfer.setData('text/plain',dragged);e.dataTransfer.effectAllowed='copy'
  $('#scroll').classList.add('dropAudio')
 })
 document.addEventListener('dragover',e=>{
  if(!dragged)return
  e.preventDefault();e.stopPropagation()
  const valid=e.target.closest('#tracks')
  e.dataTransfer.dropEffect=valid?'copy':'none'
  if(valid)dragHint(e.clientX,e.clientY,clamp(xToF(e.clientX),0,J.length-1),'Add sound')
  else $('#dragHint').hidden=true
 },true)
 document.addEventListener('drop',e=>{
  if(!dragged)return
  e.preventDefault();e.stopPropagation()
  const id=dragged;dragged=null;clearFeedback()
  if(!e.target.closest('#tracks')||busy||pending||draftSheet)return toast('Drop on a ready timeline.')
  seek(xToF(e.clientX));act('sound:'+id).catch(fail)
 },true)
 document.addEventListener('dragend',()=>{dragged=null;clearFeedback()})
 window.onpointercancel=()=>{if(grab){grab=null;clearFeedback();draw()}}
}
