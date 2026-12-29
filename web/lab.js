'use strict'
let lab=null,labTask=null,labRefs=[],linkRows=[],linkTab='YouTube'
const labSource=key=>w.sources.find(r=>r.id===key)?.name||'Missing file'
const labSelect=(id,value,pairs)=>'<select id="'+id+'">'+Object.entries(pairs).map(([k,t])=>option(k,t,k===String(value))).join('')+'</select>'
const labHeading=(tag,title,sub)=>'<div><small class="labKicker">'+h(tag)+'</small><h1>'+h(title)+'</h1><p>'+h(sub)+'</p></div>'
async function labPage(n,key){
 const data=await api(key?'labGet':'labList',key?{study:key}:{})
 if(n!==seq)return
 body.scrollTop=0
 if(key){lab=data;return calibrate()}
 lab=null;labRefs=[]
 body.innerHTML='<section class="lab">'+labHeading('','Learn from references','Compare a sample edit with your references, then save a reusable style.')+
 '<div class="labCols"><div class="labPane stack"><h2>01 &nbsp; Choose references</h2><label>Style name<input id="labName" maxlength="55" placeholder="Documentary"></label><label class="labDrop">Drop up to five reference videos here<input id="labFiles" type="file" multiple accept=".mov,.webm,.mp4,.mkv,.m4v"></label><div class="row labPick">'+mediaSelect('','labMedia')+btn('labAdd','Add','secondary')+'</div><div class="stack" id="labRefs"></div>'+
 '<p>Cutroom measures motion, contrast and sound on this PC. Imported videos appear in Footage.</p><div class="row wrap">'+btn('labLocal','Analyze locally','primary')+btn('labModel','Analyze with Director','secondary')+'</div></div>'+
 '<div class="labPane stack"><h2>Resume a study</h2><p>Review measurements and make a new version without changing old projects.</p>'+
 (data.map(d=>'<div class="labEntry"><div><b>'+h(d.name)+'</b><p>'+d.count+' references · '+(d.version?'Locked v'+d.version:'Draft')+'</p></div>'+btn('go:lab/'+d.id,'Open →','secondary')+'</div>').join('')||empty('Your analyses and calibration previews will appear here.'))+'</div></div></section>'
 $('#labFiles').onchange=e=>labImport([...e.target.files]).catch(fail)
}
async function labImport(files){
 if(working||!files.length)return
 if(labRefs.length+files.length>5)throw Error('Use up to five references.')
 const mark=seq
 working=true
 try{
  for(const f of files){
   notice('Adding '+f.name+'…')
   const item=await api('reference',{},f)
   if(mark!==seq)return
   w.sources.unshift(item);labRefs.push(item.id);showLabRefs()
  }
  $('#labFiles').value='';notice('References added')
 }finally{working=false}
}
function showLabRefs(){
 $('#labRefs').innerHTML=labRefs.map((k,i)=>'<div class="labEntry">'+poster(k)+'<span class="grow">'+h(labSource(k))+'</span>'+btn('labRemove:'+i,'Remove')+'</div>').join('')
}
function labRequests(){
 const holder=$('#labResources')
 holder.innerHTML=lab.resources.map((r,i)=>'<div class="stack"><div class="row">'+labSelect('lrType'+i,r.kind,{overlay:'Image / overlay',sound:'Sound'})+labSelect('lrRole'+i,r.role,Object.fromEntries(['Hook','Context','Stakes','Turn','Flashback','Reaction','Payoff'].map(k=>[k,k])))+btn('labDrop:'+i,'Remove')+'</div><input id="lrDesc'+i+'" maxlength="200" value="'+h(r.description)+'" placeholder="What file is needed, and why?"></div>').join('')
}
function collectLabRequests(){
 return lab.resources.map((r,i)=>({kind:$('#lrType'+i).value,role:$('#lrRole'+i).value,description:$('#lrDesc'+i).value.trim()}))
}
function calibrate(){
 const v=lab.profile,k=lab.knobs,d=lab.demo,first=lab.reports[0]
 const ctl=(id,label,min,max,step=1)=>'<label>'+label+'<input data-knob="'+id+'" type="number" value="'+k[id]+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>'
 const choose=(id,label,options)=>'<label>'+label+labSelect('lk'+id,k[id],options)+'</label>'
 const pct=x=>x==null?'—':x+'%'
 body.innerHTML='<section class="lab"><div class="labEntry">'+labHeading('CALIBRATION',v.name,(lab.ai?'Director + local measurements':'Local measurements')+(lab.version?' · Locked v'+lab.version:''))+btn('go:lab','All studies','secondary')+'</div>'+
 '<div class="labCols"><div class="stack"><div class="labPane stack"><h2>02 &nbsp; Check the evidence</h2>'+
 lab.reports.map((r,i)=>'<details '+(!i?'open':'')+'><summary>'+h(labSource(r.source))+'</summary><div class="labStats">'+[[r.frames.toLocaleString(),'Frames'],[r.cutCount,'Cut candidates'],[r.medianShot+'s','Median shot'],[r.movement,'Frame change'],[r.peakCount,'Audio onsets'],[pct(r.quietPct),'Quiet time']].map(([value,label])=>'<div><b>'+h(value)+'</b><small>'+label+'</small></div>').join('')+'</div><p>'+r.width+' × '+r.height+' · '+r.fps+' fps · contrast '+r.contrast+' · chroma '+r.chroma+'</p><div class="row wrap">'+r.cuts.slice(0,8).map(s=>btn('labSeek:'+i+':'+s,s+'s','secondary')).join('')+'</div><p>Listen before requesting a sound</p><div class="row wrap">'+r.peaks.slice(0,8).map(s=>btn('labSeek:'+i+':'+s,'Listen '+s+'s','secondary')).join('')+'</div></details>').join('')+
 '<p>Large frame changes can include camera motion. Bright edges are a caption placement hint. Audio onsets can be speech, music or effects.</p></div>'+
 '<div class="labPane stack" id="labControls"><h2>03 &nbsp; Tune the style</h2><div class="labFields"><label>Name<input id="labTitle" maxlength="55" value="'+h(v.name)+'"></label><label>Output'+labSelect('labRatio',v.ratio,{'3:4':'3:4','9:16':'9:16','1:1':'1:1','4:5':'4:5','16:9':'16:9'})+'</label><label>Frame rate'+labSelect('labFps',v.fps,{30:'30 fps',60:'60 fps'})+'</label>'+
 ctl('beat','Accent interval (s)',.55,12,.01)+ctl('motion','Push strength',0,90)+ctl('color','Saturation %',0,150)+choose('transition','Transition',{cut:'Straight cut',soft:'Focus settle',snap:'Impact',dip:'Dip to black'})+choose('audio','Flashback audio',{source:'Keep original',rewind:'Rewind in gaps'})+ctl('cueLevel','Rewind peak (dB)',-35,-15)+
 choose('face','Typeface',{main:'Spartan',strong:'Anton',serif:'Playfair',wide:'Outfit',race:'Racing',script:'Lobster'})+choose('accent','Text color',{w:'White',y:'Yellow',p:'Pink',c:'Cyan'})+ctl('words','Words per phrase',1,7)+ctl('size','Caption size',18,58)+ctl('y','Vertical position',.18,.85,.01)+'<label class="row"><input id="labCaptions" style="width:auto" type="checkbox" '+(k.captions?'checked':'')+'>Show captions</label></div>'+
 '<h3>Files to supply per draft</h3><p>Review the list. Each new draft asks for these files at its story beats. If timing is unknown, place the playhead yourself. No automatic generation.</p><div id="labResources" class="stack"></div>'+btn('labResource','＋ Request a file','secondary')+
 '<details><summary>Director instructions</summary>'+['story','camera','effects','sound','captions','avoid','lessons'].map(id=>'<label>'+id+'<textarea rows="3" maxlength="800" data-guide="'+id+'">'+h(v[id])+'</textarea></label>').join('')+'</details></div></div>'+
 '<div class="labPane stack labDemo"><h2>04 &nbsp; Compare and lock</h2><div class="labCompare"><label>Reference<video id="labRef" controls preload="metadata" src="asset?id='+first.source+'"></video></label><label>Style demo'+(d?'<video controls preload="metadata" src="labDemo?id='+lab.id+'&v='+d.token+'"></video>':'<span>Preview your style here</span>')+'</label></div><label>Demo footage'+mediaSelect(d?.source||first.source,'labDemoSource')+'</label><div class="labFields"><label>Start (s)<input id="labStart" type="number" min="0" step=".1" value="'+(d?.start||0)+'"></label><label>Sample caption<input id="labSample" maxlength="95" value="'+h(d?.sample||'')+'" placeholder="Optional text"></label></div>'+
 '<p>Five seconds on the 3:4 editing canvas. A midpoint accent demonstrates the transition. Captions use your sample or a cached transcript. Output margins apply at export.</p>'+
 '<div id="labChange"></div><div class="row wrap">'+btn('labRender','Render demo','secondary')+btn('labLock',lab.version?'Lock next version':'Lock style','primary')+'</div></div></div></section>'
 lab.resources=lab.resources||[];labRequests()
 $('[data-x="labLock"]').disabled=!d
 $('.labCols').oninput=()=>{$('[data-x="labLock"]').disabled=true;$('#labChange').textContent='Render again to verify your changes.'}
}
function labValues(){
 const knobs={...lab.knobs},profile={...lab.profile,name:$('#labTitle').value,ratio:$('#labRatio').value,fps:+$('#labFps').value}
 document.querySelectorAll('[data-knob]').forEach(e=>knobs[e.dataset.knob]=e.valueAsNumber)
 document.querySelectorAll('[data-guide]').forEach(e=>profile[e.dataset.guide]=e.value)
 for(const k of ['face','transition','audio','accent'])knobs[k]=$('#lk'+k).value
 knobs.captions=$('#labCaptions').checked
 return {study:lab.id,resources:collectLabRequests(),knobs,profile,source:$('#labDemoSource').value,start:+$('#labStart').value,sample:$('#labSample').value,revision:w.styleRevision,token:lab.demo?.token}
}
async function startLab(task){
 const r=await api(task.op,task)
 watch=r.job;dlg.close();$('#status').textContent='Preparing…'
}
async function labAction(k,id,j){
 if(k==='labAdd'){
  const key=$('#labMedia').value
  if(!key||labRefs.includes(key)||labRefs.length>=5)throw Error('Select a new reference, up to five.')
  labRefs.push(key);return showLabRefs()
 }
 if(k==='labRemove'){labRefs.splice(+id,1);return showLabRefs()}
 if(k==='labModel'||k==='labLocal'){
  const name=$('#labName').value.trim()
  if(!name||!labRefs.length)throw Error('Give the style a name and add at least one video.')
  const task={op:'labLearn',name,sources:[...labRefs],style:w.active.id,useAI:k==='labModel'}
  if(!task.useAI)return startLab(task)
  const p=await api('aiPlan',{task})
  labTask={...task,ticket:p.ticket}
  return dialog('Review style analysis','<b>'+h(aiName(p.settings))+'</b><p>One provider request sends eight sampled images per reference, local measurements and up to 850 timestamped words per video. This may consume your remaining allowance. No raw audio is sent.</p>'+btn('labSend','Analyze these references','primary'))
 }
 if(k==='labSend'){const task=labTask;labTask=null;return startLab(task)}
 if(k==='labSeek'){const v=$('#labRef');v.src='asset?id='+lab.reports[+id].source;v.currentTime=Math.max(0,+j-.5);return v.play()}
 if(k==='labResource'||k==='labDrop'){
  lab.resources=collectLabRequests()
  if(k==='labResource'){
   if(lab.resources.length>=8)throw Error('Up to eight requests per style.')
   lab.resources.push({kind:'overlay',role:'Context',description:''})
  }else lab.resources.splice(+id,1)
  labRequests();$('.labCols').oninput();return
 }
 if(k==='labRender')return startLab({op:'labDemo',...labValues()})
 if(k==='labLock'){await api('labLock',labValues());notice('Style locked. Existing timelines are unchanged.');return go('styles')}
}
function projectStart(){
 dialog('Create in '+w.active.name,'<div class="launchOptions">'+[
 ['startEdit','Edit footage','Upload a clip or choose one from Footage.'],
 ['startFind','Find clips in a video','Select moments from a longer recording.'],

 ].map(([id,t,p])=>btn(id,'<b>'+t+'</b><span>'+p+'</span>')).join('')+'</div>'+btn('go:lab','Learn a different style'))
}
const platforms=['YouTube','Twitch','Instagram','TikTok']
async function sourcePage(n){
 const data=await api('linkList',{campaign:cid})
 if(seq!==n)return
 linkRows=data
 body.innerHTML='<section class="lab">'+labHeading('SOURCES','Find your footage','Keep platform links and local originals together in one campaign.')+'<div class="labPane stack labSources"><div class="row">'+campaignSelect(cid,'linkCamp')+'<div class="grow"></div></div><div class="chips">'+platforms.map((p,i)=>btn('linkTab:'+i,p,linkTab===p?'on':'')).join('')+'</div><div id="linkForm" class="stack"></div></div></section>'
 $('#linkCamp').onchange=e=>go('sources//'+e.target.value)
 const rows=linkRows.filter(r=>r.platform===linkTab)
 $('#linkForm').innerHTML=(linkTab==='YouTube'?btn('go:scout//'+cid,'Open YouTube Scout','primary'):'<div class="row"><input id="linkQuery" placeholder="Creator or topic"><a id="linkWeb" class="btn secondary" target="_blank" rel="noopener noreferrer">Search '+linkTab+' ↗</a></div><p>Search in your browser. Paste a public link here and match the corresponding local file.</p>')+
 '<input type="url" id="linkUrl" placeholder="Paste a public '+linkTab+' link"><input id="linkNote" placeholder="What moment should we look for?" maxlength="200">'+btn('linkSave','Save link','secondary')+
 (rows.length?rows.map(r=>'<div class="labEntry"><div class="grow"><a class="ytLink" target="_blank" rel="noopener noreferrer" href="'+h(r.url)+'">'+h(r.note||r.url)+'</a><p>'+h(r.source?labSource(r.source):'Awaiting footage')+'</p></div>'+(r.source?btn('find:'+r.source,'Clip Finder','primary'):'')+btn('linkMatch:'+r.id,'Match footage','secondary')+btn('linkRemove:'+r.id,'Remove link')+'</div>').join(''):empty('No saved '+linkTab+' links in this campaign.'))
 if($('#linkQuery')){
  const update=()=>$('#linkWeb').href=({Twitch:'https://www.twitch.tv/search?term=',Instagram:'https://www.instagram.com/explore/search/keyword/?q=',TikTok:'https://www.tiktok.com/search?q='})[linkTab]+encodeURIComponent($('#linkQuery').value.trim())
  $('#linkQuery').oninput=update;update()
 }
}
async function linkAction(k,id){
 if(k==='linkTab'){linkTab=platforms[+id];return sourcePage(seq)}
 const args={campaign:cid,key:id}
 if(k==='linkSave')await api('linkSave',{...args,platform:linkTab,url:$('#linkUrl').value,note:$('#linkNote').value})
 if(k==='linkRemove')await api('linkRemove',args)
 if(k==='linkMatch')return dialog('Match campaign footage',mediaSelect('','linkSource')+btn('linkUse:'+id,'Use selected file','primary')+'<input id="linkFile" type="file" accept=".mp4,.mkv,.webm,.mov,.m4v">'+btn('linkUpload:'+id,'Upload and match','secondary'))
 if(k==='linkUse'||k==='linkUpload'){
  let source=$('#linkSource').value
  if(k==='linkUpload'){
   const f=$('#linkFile').files[0]
   if(!f)throw Error('Select a file.')
   notice('Importing footage…');source=(await api('import',{},f)).id
  }
  await api('linkMatch',{...args,source});dlg.close()
 }
 return refresh()
}
