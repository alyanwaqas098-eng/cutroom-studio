'use strict'
let assetReq=null
function briefView(data){
 const v=data.policy
 dialog('Brain & assets','<h3>'+esc(v.name)+' · v'+v.version+'</h3><p>'+esc(v.sourceStatus)+' · '+P.locks.length+' locks · '+data.checks.length+' review flags</p><div class="row wrap">'+btn('brAdd:sound','Find sound','audio','secondary')+btn('brAdd:overlay','Find visual','media','secondary')+btn('crReview','Inspect timeline')+'</div><h3>Director requests</h3>'+
 (data.needs.map((r,i)=>'<div class="reviewLine"><span>'+(r.time==null?'Set time':r.time.toFixed(2)+'s')+'</span><div><small>'+esc([r.kind,r.role].filter(Boolean).join(' · '))+'</small><p>'+esc(r.description)+'</p>'+(r.provided?'<small>'+esc(byId[r.provided]?.name||'File missing')+'</small>':'')+'</div>'+btn('brNeed:'+i,r.provided?'Review':'Supply')+btn('brSkip:'+i,'Skip')+'</div>').join('')||'<p>No outstanding requests. You can look for a sound or image at the playhead.</p>')+
 '<details><summary>Instructions for this cut</summary>'+['story','camera','sound','effects','captions','avoid','projectOverride','lessons','campaignBrief','campaignNotes','globalNotes'].filter(k=>v[k]).map(k=>'<h3>'+esc(k)+'</h3><p>'+esc(v[k])+'</p>').join('')+
 (v.feedback||[]).map(r=>'<p>'+esc(r.kind)+' · '+esc(r.text)+'</p>').join('')+
 (v.roleSequence?.length?'<p>'+esc(v.roleSequence.join(' → '))+'</p>':'')+'</details><p>Creative guidance is scoped to this cut. Check suggested assets before placement. Generated illustrations need editorial review.</p>',true)
}
async function matchAssets(){
 const r=assetReq
 r.description=val('assetQuery')
 const results=await call('brainFind',{query:r.description,kind:r.kind})
 const matches=results.filter(v=>v.matched.length)
 const items=db.items.filter(v=>v.kind===r.kind)
 const sorted=[...results.map(v=>byId[v.id]).filter(Boolean),...items.filter(v=>!results.some(c=>c.id===v.id))]
 const box=$('#assetChoice')
 if(!box)return
 box.innerHTML=sorted.map(i=>'<option value="'+esc(i.id)+'">'+esc(i.name)+'</option>').join('')
 if(r.provided&&byId[r.provided])box.value=r.provided
 $('#assetResult').textContent=matches.length?matches.length+' filename matches · listen or inspect first.':'No keyword match. Check favorites, browse the library or supply a file.'
 assetStill()
}
function assetStill(){
 const id=val('assetChoice')
 $('#assetThumb').innerHTML=!id?'':assetReq.kind==='sound'?'<audio controls preload="none" src="asset?id='+encodeURIComponent(id)+'"></audio>':'<img style="max-height:170px;max-width:100%" src="fxposter?id='+encodeURIComponent(id)+'">'
}
async function assetView(r){
 assetReq={...r,rev:P.rev,id:P.id}
 const sound=r.kind==='sound'
 dialog(sound?'Sound request':'Visual request','<label>Search terms and purpose<input id="assetQuery" maxlength="200" value="'+esc(r.description)+'"></label>'+btn('brSearch','Match local assets')+'<p id="assetResult"></p><select aria-label="Available assets" id="assetChoice"></select><div id="assetThumb"></div><div class="fields"><label>Time (s)<input type="number" id="assetTime" step=".01" min="0" value="'+r.time+'"></label><label>Duration (s)<input type="number" id="assetLen" step=".01" min=".02" max="10" value="'+(sound?.7:1.6)+'"></label></div>'+btn('brPlace','Place selected asset','check','accent')+(r.index!=null?btn('brSupply','Attach for later'):'')+'<hr><label>Supply a file<input type="file" id="assetFile" accept="'+(sound?'.wav,.mp3,.flac,.ogg,.m4a':'.png,.mp4,.mov,.webm,.mkv')+'"></label><div class="row wrap">'+btn('brImport','Import into library')+(sound?btn('brGenerate','Generate with ElevenLabs'):btn('brPrompt','Copy image brief for ChatGPT'))+'</div><p>Check rights and factual accuracy before using any file. Visual imports use a silent overlay. Sound levels are reduced over captioned speech.</p>')
 if(r.job){
  $('#assetTime').closest('.fields').hidden=true
  $('[data-a="brPlace"]').remove()
  $('[data-a="brSupply"]').textContent='Attach to draft'
 }
 $('#assetChoice').onchange=assetStill
 return matchAssets()
}
async function brainAction(a,id){
 if(pending||draftSheet||busy)throw Error('Finish the current job first.')
 if(storyMode)toggleStory(false)
 if(a==='brResume')return reviewBrainDraft(await call('brainDraft'))
 if(a==='brPreview')return previewBrainDraft()
 if(a==='brFile'){
  if(stopBrainPreview)stopBrainPreview()
  return assetView({...proposal.needs[+id],job:proposal.job,index:+id})
 }
 if(a==='brOpen')return briefView(await call('brainPacket'))
 if(a==='brAdd')return assetView({kind:id,description:'',time:+(F/60).toFixed(3)})
 if(a==='brSkip'){load(await call('brainSkip',{index:+id}));return brainAction('brOpen')}
 if(a==='brNeed'){
  const v=P.assetNeeds[+id]
  return assetView({...v,index:+id,time:v.time??+(F/60).toFixed(3)})
 }
 if(!assetReq||assetReq.rev!==P.rev||assetReq.id!==P.id)throw Error('Reopen this request on the current cut.')
 if(a==='brSearch')return matchAssets()
 if(a==='brPrompt'){
  if(!val('assetQuery').trim())throw Error('Describe the visual first.')
  await navigator.clipboard.writeText('Create an original illustration as a portrait 3:4 PNG. '+val('assetQuery')+'. Do not add captions or logos. Leave the lower third clear.');$('#assetResult').textContent='Copied. Paste into ChatGPT, then import the resulting PNG.';return
 }
 if(a==='brGenerate'){const q=val('assetQuery');generation();$('#genText').value=q;return}
 if(a==='brImport'){
  const f=$('#assetFile').files[0]
  if(!f)throw Error('Choose an asset first.')
  const it=await importOne(f,assetReq.kind,assetReq.kind==='overlay'?'&mode=normal&fit=fit':'')
  await matchAssets();$('#assetChoice').value=it.id;assetStill();return
 }
 if(a==='brSupply'){
  if(assetReq.job)return reviewBrainDraft(await call('brainAttach',{job:assetReq.job,index:assetReq.index,asset:val('assetChoice')}))
  load(await call('brainSupply',{index:assetReq.index,asset:val('assetChoice')}));return brainAction('brOpen')
 }
 if(a==='brPlace'){
  const frame=Math.round(+val('assetTime')*60)
  const d=await call('brainInsert',{index:assetReq.index??-1,frame,seconds:+val('assetLen'),asset:val('assetChoice')})
  dlg.close();load(d.project);switchLive();seek(frame);toast(d.alerts.join(' ')||'Asset placed · Undo available')
 }
}

let stopBrainPreview=null
function reviewBrainDraft(s){
 proposal=s
 const sheet=s.proposal
 dialog('Review saved draft','<p>'+esc(s.result)+'</p><div class="row">'+sheet.shots.length+' shots · '+sheet.captions.length+' captions · '+(sheet.length/60).toFixed(2)+'s</div>'+
  (s.needs?.length?'<h3>Supply your own files</h3><p>Attach files now or later. Place them after applying the cut.</p>'+s.needs.map((r,i)=>'<div class="row wrap"><p>'+esc(r.role||r.kind)+' | '+esc(r.description)+'</p>'+btn('brFile:'+i,r.provided?'Replace':'Supply')+(r.provided?'<small>'+esc(byId[r.provided]?.name||'Missing file')+'</small>':'')+'</div>').join(''):'')+
  '<canvas id="brPreviewCanvas" width="360" height="480" style="max-width:100%;max-height:36vh;margin:auto" hidden></canvas>'+
  '<div class="row wrap">'+btn('brPreview','Watch draft','play','secondary')+btn('approveDraft','Apply draft','check','accent')+btn('close','Keep for later')+'</div><p>Resume this draft from Director until you edit the timeline or create a new draft.</p><details><summary>View edit data</summary><textarea class="code" readonly>'+esc(JSON.stringify(sheet,null,2))+'</textarea></details>')
}
async function previewBrainDraft(){
 if(stopBrainPreview)return stopBrainPreview()
 const canvas=$('#brPreviewCanvas'),paint=canvas.getContext('2d'),original=P,oldF=F,oldJ=J,active=StudioLive.active
 if(P.rev!==proposal.rev||P.id!==proposal.id)throw Error('Reopen the current project.')
 const button=$('[data-a="brPreview"]'),label=button.innerHTML
 const done=()=>{
  if(stopBrainPreview!==done)return
  stopBrainPreview=null;dlg.removeEventListener('close',done)
  canvas.hidden=true;button.innerHTML=label
  if(P!==original)return
  pauseAll();J=oldJ;F=oldF;StudioLive.update(P,J,active);draw();seek(oldF)
 }
 stopBrainPreview=done;dlg.addEventListener('close',done)
 try{
  J=proposal.proposal;F=0;canvas.hidden=false;button.textContent='Stop preview'
  StudioLive.update(P,J,true);draw();await StudioLive.play()
  const loop=()=>{
   if(stopBrainPreview!==done)return
   if(!dlg.open||P!==original||!StudioLive.playing)return done()
   paint.drawImage($('#stage'),0,0,360,480);requestAnimationFrame(loop)
  }
  loop()
 }catch(e){done();throw e}
}
