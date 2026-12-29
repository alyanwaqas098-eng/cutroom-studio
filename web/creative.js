'use strict'
let storyMode=false,comboEdit=null,comboIndex=-1,comboProject=null,comboUrl='',inspectToken=0
function storySummary(){
 const board=P.storyboard
 if(!board)return ''
 return '<details><summary>Original story plan · '+board.beats.length+' beats</summary>'+board.beats.map(b=>'<p>'+btn('crSeek:'+b.frame,b.role,'play','ghost')+' '+esc(b.evidence)+'</p>').join('')+'</details>'
}
function exportReport(m){
 if(!m.quality)return ''
 const q=m.quality,p=q.performance
 return '<div class="sdIntro"><b>'+q.frames+' frames · '+q.fps+' fps · '+q.peakDb+' dBFS</b><p>'+p.elapsed+'s local job · '+p.reused+' of '+p.frames+' frames reused · '+esc(p.encoder.toUpperCase())+' mode · '+esc(p.decoder||'cached')+'</p>'+(q.ceiling?'<p>Peak at or above full scale. Check the audio.</p>':'')+(q.silent?'<p>Silent audio track. Verify this is intentional.</p>':'')+'</div>'
}
const layerLabels={dip:'Dip to black',push:'Slow push',impact:'Impact zoom',drift:'Lateral glide',shake:'Camera shake',red:'Red verdict',green:'Green verdict',wipe:'Rewind',flash:'Light flash',mono:'Desaturate',focus:'Focus blur',emphasis:'Caption accent',sound:'Sound cue'}
const comboActive=(sheet,f)=>(sheet.groups||[]).flatMap(g=>g.layers.filter(l=>l.on&&l.kind!=='sound'&&f>=g.at+l.offset&&f<g.at+l.offset+l.length).map(l=>[l.kind,(f-g.at-l.offset)/l.length,l.amount/100]))
const comboSounds=sheet=>(sheet.groups||[]).flatMap(g=>g.layers.filter(l=>l.on&&l.kind==='sound').map(l=>[(g.at+l.offset)/60,l.asset,l.anchor,l.amount,l.length/60]))
function comboBlocks(){
 return (J.groups||[]).map((g,i)=>{
  const active=g.layers.filter(l=>l.on)
  const a=Math.max(0,g.at+Math.min(0,...active.map(l=>l.offset))),b=Math.min(J.length,g.at+Math.max(1,...active.map(l=>l.offset+l.length)))
  return '<button class="comboBar" data-a="crGroup:'+i+'" style="'+width(a,b)+'" title="'+esc(g.name)+'">'+esc(g.name)+'</button>'
 }).join('')
}
function toggleStory(on){
 pauseAll()
 storyMode=on
 const model=on?{...P,locks:[]}:P
 const sheet=on?{...J,captions:[],overlays:[],groups:[],tints:[],punch:[],shake:[],sounds:[],wipes:[],split:[],finish:J.length,bed:[[0,0]],shots:J.shots.map(([a,b,k,s])=>[a,b,k,s,[[0,P.info.w/2,P.info.h/2,Math.min(P.info.h,P.info.w*4/3)]]])}:J
 StudioLive.update(model,sheet,true)
 showMode()
}
function comboHome(recipes){
 const current=(J.groups||[]).map((g,i)=>btn('crGroup:'+i,g.name+' · '+(g.at/60).toFixed(2)+'s','','secondary')).join('')
 dialog('Effect combinations','<p>Place the playhead at the event. Open a combination to set timing and sound before applying it.</p><div class="comboGrid">'+Object.entries(recipes).map(([k,g])=>'<button data-a="crPreset:'+k+'"><b>'+esc(g.name)+'</b><small>'+g.layers.length+' layers</small><p>'+esc(g.rule)+'</p></button>').join('')+'</div>'+(current?'<h3>On this cut</h3><div class="row wrap">'+current+'</div>':''),true)
}
function mixUi(){
 const g=comboEdit
 const fields='<div class="fields"><label>Name<input id="cxName" maxlength="55" value="'+esc(g.name)+'"></label><label>Event frame<input id="cxFrame" type="number" value="'+g.at+'" min="0" max="'+(J.length-1)+'"></label></div><label>When to use it<textarea rows="2" maxlength="400" id="cxRule">'+esc(g.rule)+'</textarea></label>'
 const controls='<div class="row wrap">'+btn('crLayer','Add layer','plus')+'<select id="cxKind">'+Object.entries(layerLabels).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select>'+btn('crShort','Shorten 20%')+btn('crLong','Extend 25%')+'</div><div id="cxLayers"></div>'
 dialog('Combination timeline',fields+controls+'<div class="fields"><label>Voice protection<select id="cxPolicy"><option value="duck">Lower over captions</option><option value="quiet">Mute over captions</option><option value="manual">Use my levels</option></select></label><label class="cxCheck"><input type="checkbox" id="cxNative">Source already has a cue</label></div><label id="cxResult" class="cxCheck"><input type="checkbox" id="cxConfirmed">I verified the correct / wrong result in the source</label><div class="cxPreview"><img hidden id="cxStill"><canvas width="360" height="480" id="cxMotion" hidden style="height:165px"></canvas><div><label>Preview frame<input type="range" id="cxScrub" min="0" max="'+(J.length-1)+'" value="'+g.at+'"></label><p id="cxInfo">Offsets and lengths use 60 fps frames. Sound onset is aligned by the impact offset.</p></div></div><div class="row wrap">'+btn('crApply',comboIndex===-1?'Apply combination':'Update combination','check','accent')+btn('crMix','Play in context','play')+btn('crTest','Preview frame')+btn('crSave','Save as preset')+(comboIndex>=0?btn('crDelete','Remove'):'')+'</div>',true)
 dlg.addEventListener('close',()=>{inspectToken++;if(comboUrl){URL.revokeObjectURL(comboUrl);comboUrl=''}},{once:true})
 dlg.classList.add('comboDialog')
 $('#cxConfirmed').checked=!!g.confirmed
 $('#cxPolicy').value=g.policy||'duck'
 $('#cxName').oninput=e=>g.name=e.target.value
 $('#cxRule').oninput=e=>g.rule=e.target.value
 $('#cxFrame').onchange=e=>{g.at=+e.target.value;$('#cxScrub').value=g.at;$('#cxConfirmed').checked=false}
 $('#cxScrub').onchange=()=>previewCombo().catch(fail)
 drawLayers()
}
function drawLayers(){
 const ls=comboEdit.layers
 const start=l=>l.offset-(l.kind==='sound'?l.anchor*60:0)
 const lo=Math.min(-10,...ls.map(start)),hi=Math.max(30,...ls.map(l=>start(l)+l.length)),pct=t=>100*(t-lo)/(hi-lo)
 const input=(k,v,min,max,step=1)=>'<input aria-label="'+k+'" data-key="'+k+'" type="number" min="'+min+'" max="'+max+'" value="'+v+'" step="'+step+'">'
 $('#cxResult').hidden=!ls.some(l=>['red','green'].includes(l.kind)&&l.on)
 $('#cxLayers').innerHTML='<div class="layerRow layerTitle"><small>Layer</small><small>Timing · marker at event</small><small>Start</small><small>Length</small><small>% or dB</small></div>'+ls.map((l,i)=>{
  const audio=l.kind==='sound'
  return '<div data-layer="'+i+'" class="layerStrip"><div class="layerRow"><label class="cxCheck"><input type="checkbox" data-key="on" '+(l.on?'checked':'')+'>'+layerLabels[l.kind]+'</label><div class="miniTrack"><i style="left:'+pct(0)+'%"></i><span class="'+(audio?'cue':'')+'" style="left:'+pct(start(l))+'%;width:'+(pct(start(l)+l.length)-pct(start(l)))+'%;opacity:'+(l.on?1:.3)+'"></span></div>'+input('offset',l.offset,-600,600)+input('length',l.length,1,600)+input('amount',l.amount,audio?-60:0,audio?0:100,.5)+btn('crDrop:'+i,'×')+'</div>'+
  (audio?'<div class="row"><select data-key="asset" aria-label="Sound choice">'+(byId[l.asset]?'':'<option value="">Select sound</option>')+db.items.filter(it=>it.kind==='sound').sort((a,b)=>star(b.id)-star(a.id)).map(it=>'<option value="'+esc(it.id)+'" '+(it.id===l.asset?'selected':'')+'>'+esc(it.name)+'</option>').join('')+'</select>'+btn('crListen:'+i,'','play','','Audition cue')+'<small>Impact (s)</small>'+input('anchor',l.anchor,0,10,.001)+'</div><canvas width="600" height="36" class="cueShape" title="Click to align this sound sample to the impact"></canvas><small class="peakRead"></small>':'')+'</div>'
 }).join('')
 $('#cxLayers').querySelectorAll('.miniTrack span').forEach((el,i)=>{
  const l=ls[i],strip=el.closest('.layerStrip')
  el.title='Drag to move · drag the right edge to trim'
  el.onpointerdown=e=>{
   if(e.button!==0)return
   e.preventDefault();e.stopPropagation()
   const trim=el.getBoundingClientRect().right-e.clientX<10,prop=trim?'length':'offset',base=l[prop]
   const step=(hi-lo)/el.parentNode.clientWidth,x=e.clientX
   el.setPointerCapture(e.pointerId)
   el.onpointermove=m=>{
    l[prop]=clamp(Math.round(base+(m.clientX-x)*step),trim?(l.kind==='sound'?1+Math.floor(l.anchor*60):1):-600,600)
    el.style.left=pct(start(l))+'%';el.style.width=(pct(start(l)+l.length)-pct(start(l)))+'%'
    strip.querySelector('[data-key="'+prop+'"]').value=l[prop]
    if(l.kind==='red'||l.kind==='green')$('#cxConfirmed').checked=false
   }
   el.onlostpointercapture=()=>{el.onpointermove=null;drawLayers()}
  }
  if(l.kind==='sound'&&l.asset&&byId[l.asset])showWave(strip,l).catch(e=>{strip.querySelector('.peakRead').textContent=e.message})
 })
 $('#cxLayers').onchange=e=>{
  const k=e.target.dataset.key
  if(!k)return
  const l=ls[+e.target.closest('[data-layer]').dataset.layer]
  l[k]=k==='asset'?e.target.value:k==='on'?e.target.checked:e.target.valueAsNumber
  if(k==='asset')l.anchor=0
  if(k==='offset'||k==='on')$('#cxConfirmed').checked=false
  drawLayers()
 }
}
const cueShapes=new Map()
async function showWave(strip,l){
 const canvas=strip.querySelector('canvas'),ctx=canvas.getContext('2d')
 const key=l.asset
 if(!cueShapes.has(key)){
  if(cueShapes.size>60)cueShapes.clear()
  cueShapes.set(key,call('cueShape',{asset:key}).catch(e=>{cueShapes.delete(key);throw e}))
 }
 const {shape,seconds,peak}=await cueShapes.get(key)
 if(!canvas.isConnected)return
 ctx.fillStyle='#b595ff'
 shape.forEach((h,i)=>ctx.fillRect(i*600/shape.length,18-h*17,Math.max(1,600/shape.length-1),1+h*34))
 ctx.fillStyle='#080c15bb';ctx.fillRect(600*(l.length/60)/seconds,0,600,36)
 ctx.fillStyle='#ffffff';ctx.fillRect(600*l.anchor/seconds,0,2,36)
 strip.querySelector('.peakRead').textContent=seconds+'s shown · peak '+peak+'s · click to set the impact marker'
 canvas.onclick=e=>{
  l.anchor=clamp(Math.round(e.offsetX*seconds*1000/canvas.clientWidth)/1000,0,Math.max(0,Math.floor(l.length*1000/60-1)/1000));drawLayers()
 }
}
async function comboPlan(remove=false){
 if(comboProject!==P)throw Error('Project changed. Reopen this combination.')
 return call('comboDraft',{index:comboIndex,group:remove?null:comboEdit,confirmed:$('#cxConfirmed').checked,sourceSound:$('#cxNative').checked,policy:val('cxPolicy')})
}
let restoreMix=null
async function hearCombo(){
 const d=await comboPlan(),model=P,start=F,target=comboEdit.at
 if(model!==comboProject||!dlg.open||!$('#cxMotion'))return
 const canvas=$('#cxMotion'),ctx=canvas.getContext('2d'),control=$('[data-a=crMix]')
 const stop=Math.min(J.length-1,target+130)
 $('#cxStill').hidden=true;canvas.hidden=false
 $('#cxInfo').textContent=d.alerts.join(' ')||'Live preview with source audio'
 const old=control.innerHTML;control.textContent='Stop preview'
 const finish=()=>{
  if(restoreMix!==finish)return
  restoreMix=null;control.innerHTML=old;canvas.hidden=true
  if(P===model){StudioLive.stop();StudioLive.update(P,J,true);seek(start)}
  dlg.removeEventListener('close',finish);dlg.removeEventListener('input',finish)
 }
 restoreMix=finish
 dlg.addEventListener('close',finish);dlg.addEventListener('input',finish)
 const paint=()=>{
  if(restoreMix!==finish)return
  if(!dlg.open||P!==model||!StudioLive.playing||F>=stop)return finish()
  ctx.drawImage($('#stage'),0,0,360,480);requestAnimationFrame(paint)
 }
 try{
  StudioLive.update(P,d.sheet,true);showMode();seek(Math.max(0,target-55))
  await StudioLive.play();paint()
 }catch(e){finish();throw e}
}
async function previewCombo(){
 const n=++inspectToken
 const d=await comboPlan()
 const frame=+val('cxScrub')
 const res=await fetch('api',{method:'POST',headers:{'X-Cutroom':'1'},body:JSON.stringify({op:'trial',id:P.id,rev:P.rev,sheet:d.sheet,frame})})
 if(!res.ok)throw Error((await res.json()).error)
 const blob=await res.blob()
 if(n!==inspectToken||!$('#cxStill'))return
 if(comboUrl)URL.revokeObjectURL(comboUrl)
 comboUrl=URL.createObjectURL(blob);$('#cxStill').src=comboUrl;$('#cxStill').hidden=false
 $('#cxInfo').textContent='Frame '+frame+' · '+(d.alerts.join(' ')||'Ready to apply.')
}
function creativeTab(){
 return '<div class="row wrap">'+btn('crLibrary','Combinations','effects','fill')+btn('crReview','Review & feedback','check','fill')+'</div>'
}
function segment(){
 if(A!==null&&B!==null&&A!==B)return [Math.min(A,B),Math.max(A,B)]
 const [k,i]=sel,item=k==='finish'?J.finish:J[k]?.[i]
 if(item==null)return [F,F+1]
 const a=clamp(start(item,k),0,J.length-1)
 return [a,clamp(stop(item,k),a+1,J.length)]
}
function reviewUi(r){
 const [a,b]=segment()
 const campaign=P.campaign?'<option value="campaign">Campaign</option>':''
 const issues=r.issues.map(i=>'<div class="reviewLine">'+btn('crSeek:'+i.frame,frameTime(i.frame),'play','ghost')+'<span>'+esc(i.message)+'</span></div>').join('')
 const notes=r.notes.slice().reverse().map(v=>'<div class="reviewLine">'+btn('crSeek:'+(v.project===P.id?v.start:F),v.kind,'','ghost')+'<div><small>'+esc(v.scope)+' · '+esc(v.element)+' · rev '+v.revision+'</small><p>'+esc(v.text)+'</p></div>'+btn('crRetire:'+v.id,'Retire')+'</div>').join('')
 dialog('Cut review','<h3>'+esc(P.name)+'</h3><p>'+r.shots+' shots · '+r.captions+' captions · '+r.cues+' cues · '+r.locks+' locks</p><div class="row wrap">'+btn('crCompare','Original context','play')+btn('crFrame','Reframe selected shots')+btn('crStory','Story playback')+'</div><div class="reviewList">'+(issues||'<p>No structural flags. Check meaning and sound by watching.</p>')+'</div><hr><h3>Leave feedback</h3><div class="fields"><label>Attach to<select id="noteTarget"><option value="selection">'+(A!==null&&B!==null?'Marked range':esc(sel[0])+' #'+(sel[1]+1))+' · '+frameTime(a)+' – '+frameTime(b)+'</option><option value="point">Playhead</option><option value="all">Whole cut</option></select></label><label>Remember for<select id="noteScope"><option value="project">This project</option><option value="source">Source footage</option>'+campaign+'<option value="style">This style</option><option value="globalNotes">All styles</option></select></label></div><select id="noteKind"><option>Keep</option><option>Improve</option><option>Bug</option></select><textarea id="noteBody" rows="3" maxlength="600" placeholder="What worked, or what should change?"></textarea><p>Creative notes may be sent with future Director tasks in the chosen scope. Bug reports stay local.</p>'+btn('crNote','Save feedback','check','accent')+'<div class="reviewList">'+notes+'</div>',true)
}
function compareOriginal(){
 const shot=J.shots.find(s=>s[0]<=F&&F<s[1]),t=(shot[2]+(F-shot[0])*P.info.fps*shot[3]/60)/P.info.fps
 const refs=db.mem.filter(m=>m.style===P.style&&m.approved)
 const picker='<select id="compareRef"><option value="">Source footage</option>'+refs.map(m=>'<option value="'+esc(m.id)+'">Approved · '+esc(m.name)+'</option>').join('')+'</select>'
 dialog('Source evidence',picker+'<p>Original at '+t.toFixed(2)+'s · edit at '+(F/60).toFixed(2)+'s</p><div class="compareGrid"><video id="origVideo" controls src="asset?id='+P.source+'"></video><img src="frame?id='+P.id+'&f='+F+'&v='+P.key+'"></div><p>Original footage with surrounding dialogue and the rendered edit frame.</p>'+btn('crReview','Back to review'),true)
 $('#origVideo').currentTime=Math.max(0,t-2)
 $('#compareRef').onchange=e=>{
  const id=e.target.value,video=$('#origVideo')
  video.src=id?'memory?id='+encodeURIComponent(id):'asset?id='+P.source
  video.currentTime=id?0:Math.max(0,t-2)
  video.closest('.compareGrid').nextElementSibling.textContent=id?'Approved style reference alongside the current edit frame.':'Original footage alongside the current edit frame.'
 }
}
function generation(){
 dialog('Generate audio','<p>Optional ElevenLabs connection in AI Center. One request uses provider credits. Check your balance before generating.</p><select id="genKind"><option value="effect">Sound effect</option><option value="speech">Narration</option></select><label>Asset name<input id="genName" maxlength="46"></label><textarea rows="4" id="genText" maxlength="450" placeholder="Describe a sound or write exact narration"></textarea><label id="genSecondsLabel">Duration in seconds<input id="genSeconds" value="1" type="number" min=".5" max="10" step=".1"></label><label id="genVoiceLabel" hidden>Authorized voice ID<input id="genVoice"></label><label class="cxCheck"><input id="genYes" type="checkbox">Send this text once and use my ElevenLabs credits</label>'+btn('crGenerate','Generate and save to Sounds','stars','accent'))
 $('#genKind').onchange=()=>{$('#genVoiceLabel').hidden=val('genKind')!=='speech';$('#genSecondsLabel').hidden=val('genKind')==='speech'}
}
async function creativeAct(a,id){
 if(pending||draftSheet||busy)throw Error('Finish the current draft or job first.')
 if(restoreMix){restoreMix();if(a==='crMix')return}
 if(a==='crMix')return hearCombo()
 if(a==='crStory'){dlg.close();toggleStory(!storyMode);return}
 if(storyMode)toggleStory(false)
 if(a==='crReview')return reviewUi(await call('reviewCut'))
 if(a==='crCompare')return compareOriginal()
 if(a==='crSeek'){dlg.close();seek(+id);return}
 if(a==='crFrame'){
  const [start,end]=segment()
  const draft=await call('reframe',{start,end})
  proposal={id:P.id,rev:P.rev,proposal:draft.sheet,result:P.notes}
  dialog('Review framing','<p>'+draft.count+' unlocked shots with detected faces. Verify the subject in Live. Undo restores previous framing.</p>'+btn('approveDraft','Apply framing','check','accent'));return
 }
 if(a==='crRetire'){await call('retireNote',{note:id});return creativeAct('crReview')}
 if(a==='crNote'){
  const target=val('noteTarget'),[start,end]=target==='all'?[0,J.length]:target==='point'?[F,F+1]:segment()
  await call('addNote',{start,end,scope:val('noteScope'),element:target==='selection'?(A!==null&&B!==null?'Range':sel.join(' ')):target,text:val('noteBody'),kind:val('noteKind')})
  return creativeAct('crReview')
 }
 if(a==='crAudio')return generation()
 if(a==='crGenerate'){
  if(!$('#genYes').checked)throw Error('Confirm the provider charge first.')
  const payload={confirm:true,text:val('genText'),name:val('genName'),kind:val('genKind'),voice:val('genVoice'),seconds:+val('genSeconds')}
  $('#genYes').checked=false
  const trigger=$('[data-a=crGenerate]');trigger.disabled=true
  try{const asset=await call('generateAudio',payload);await boot();dlg.close();tab='Sounds';query=asset.name;panel();toast('Saved to Sounds · Generated')}
  finally{trigger.disabled=false}
  return
 }
 if(a==='crLibrary')return comboHome(await call('recipes'))
 if(a==='crPreset'||a==='crGroup'){
  comboProject=P;comboIndex=a==='crGroup'?+id:-1
  comboEdit=comboIndex===-1?{...(await call('recipes'))[id],at:F}:structuredClone(J.groups[comboIndex])
  return mixUi()
 }
 if(a==='crLayer'){
  if(comboEdit.layers.length>=16)throw Error('Use up to 16 layers.')
  const kind=val('cxKind')
  comboEdit.layers.push({kind,offset:0,length:30,amount:kind==='sound'?-19:45,asset:'',anchor:0,on:true})
  $('#cxConfirmed').checked=false;return drawLayers()
 }
 if(a==='crListen'){const key=comboEdit.layers[+id].asset;if(key)return act('listen:'+key);return}
 if(a==='crDrop'){comboEdit.layers.splice(+id,1);return drawLayers()}
 if(a==='crShort'||a==='crLong'){
  const f=a==='crShort'?.8:1.25
  for(const l of comboEdit.layers){l.offset=Math.round(l.offset*f);if(l.kind!=='sound')l.length=clamp(Math.round(l.length*f),1,600)}
  return drawLayers()
 }
 if(a==='crSave'){await call('saveRecipe',{group:comboEdit});dlg.close();toast('Saved to this style');return}
 if(a==='crTest')return previewCombo()
 if(a==='crDelete'||a==='crApply'){
  const draft=await comboPlan(a==='crDelete')
  if(P!==comboProject)throw Error('Reopen the current revision.')
  await commit(draft.sheet);switchLive();seek(comboEdit.at)
  toast(draft.alerts.join(' ')||'Combination saved');return
 }
}
