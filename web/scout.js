'use strict'
let yt={},ytPending=null
const ytWatch=(v,s=0)=>'https://www.youtube.com/watch?v='+encodeURIComponent(v)+'&t='+Math.floor(s)+'s'
const ytLink=(v,s,t)=>'<a class="ytLink" target="_blank" rel="noopener noreferrer" href="'+ytWatch(v,s)+'">'+h(t)+' ↗</a>'
const ytPic=r=>'<div class="ytPic"><img loading="lazy" referrerpolicy="no-referrer" alt="" src="https://i.ytimg.com/vi/'+h(r.id)+'/mqdefault.jpg">'+(r.duration?'<time>'+clock(r.duration)+'</time>':'')+'</div>'
const ytCall=(op,args={})=>api(op,{campaign:cid,...args})
const ytMeta=r=>[r.channel,r.views!=null?r.views.toLocaleString()+' views':'',r.date?.replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3'),r.live?'Live / upcoming':'',r.captions||'',r.source?'Linked':'' ].filter(Boolean).map(h).join(' · ')
async function scoutPage(n){
 const id=w.active.id+'/'+cid
 if(yt.scope!==id)yt={scope:id,q:'',section:'videos',provider:'standard',saved:[],brief:db.campaigns[cid]?.brief||'',seconds:db.campaigns[cid]?.duration||35,sort:'relevance',length:'all'}
 const [saved,ready]=await Promise.all([ytCall('scList'),ytCall('scReady')])
 if(seq!==n)return
 yt.saved=saved;yt.ready=ready
 if(!ready)yt.provider='standard'
 if(yt.open)yt.open=saved.find(r=>r.id===yt.open.id)
 body.innerHTML='<section class="yt"><div class="ytHeader"><div><small class="ytKicker">DISCOVERY</small><h1>YouTube Scout</h1></div>'+campaignSelect(cid,'ytCamp')+btn('ytKey',ready?'Data API connected':'API settings','secondary')+'</div><div class="ytBox"><div class="ytBar"><input id="ytQuery" type="search" maxlength="600" autocomplete="off" aria-label="Search YouTube" placeholder="Creator, @handle, topic or YouTube link" value="'+h(yt.q)+'"><select id="ytSection" aria-label="Channel tab">'+[['videos','Videos'],['shorts','Shorts'],['streams','Streams']].map(([k,t])=>option(k,t,yt.section===k)).join('')+'</select>'+btn('ytGo','Search','primary')+'</div><p id="ytTip"></p></div><div id="ytMain"></div></section>'
 $('#ytCamp').onchange=e=>go('scout//'+e.target.value)
 $('#ytQuery').oninput=e=>yt.q=e.target.value
 $('#ytQuery').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('[data-x="ytGo"]').click()}
 $('#ytSection').onchange=e=>{yt.section=e.target.value}
 ytDraw();body.scrollTop=0
}
function ytDraw(){
 if(page!=='scout'||!$('#ytMain'))return
 $('#ytTip').textContent=ytPending?'Working… Use Stop in the header to cancel.':yt.provider==='data'?'YouTube Data API · Channels show all uploads. Switch to standard for channel tabs.':'Use @handle for a creator’s Videos, Shorts or Streams. Names and topics search across YouTube.'
 $('#ytSection').disabled=yt.provider==='data'
 const out=$('#ytMain')
 if(yt.open)return ytSource(out,yt.open)
 const result=yt.result,sourceList=result?.entries||yt.saved
 const visible=sourceList.filter(r=>yt.length==='all'||(r.duration&&(yt.length==='long'?r.duration>=600:r.duration<180)))
 if(yt.sort==='views')visible.sort((a,b)=>(b.views||0)-(a.views||0))
 if(yt.sort==='duration')visible.sort((a,b)=>(b.duration||0)-(a.duration||0))
 yt.visible=visible
 const controls='<div class="row wrap">'+(result?btn('ytShelf','My sources · '+yt.saved.length,'secondary'):'')+'<select id="ytLength" aria-label="Filter length">'+[['all','Any length'],['long','10 min or longer'],['short','Under 3 min']].map(([k,t])=>option(k,t,k===yt.length)).join('')+'</select><select id="ytSort" aria-label="Order this page">'+[['relevance','Original order'],['views','Most views'],['duration','Longest first']].map(([k,t])=>option(k,t,k===yt.sort)).join('')+'</select></div>'
 const local=yt.found
 const library=!result&&yt.saved.length?'<div class="ytBox stack ytReportList"><div class="row"><input id="ytWords" style="flex:1" maxlength="240" placeholder="Search dialogue across saved sources" value="'+h(yt.words||'')+'">'+btn('ytLook','Scan saved transcripts','secondary')+'</div>'+(local?'<p>'+local.results.length+' matches across '+local.count+' indexed sources · no network requests for transcript search</p>'+local.results.map((v,i)=>'<div class="ytBeat"><div><strong>'+h(v.entry.title)+'</strong><p>'+h(v.kind)+' · '+clock(v.example.a)+' · '+h(v.example.text)+'</p></div>'+btn('ytFound:'+i,'Explore story','secondary')+'</div>').join(''):'')+'</div>':''
 out.innerHTML=library+head(result?'Results · '+h(yt.last.query):'My sources',controls)+'<div class="ytGrid">'+visible.map((r,i)=>'<article class="ytCard"><button class="ytOpen" data-x="ytOpen:'+i+'">'+ytPic(r)+'<strong>'+h(r.title)+'</strong></button><p>'+ytMeta(r)+'</p><div class="row wrap">'+btn('ytOpen:'+i,'Scout moments','secondary')+(r.creator?btn('ytChannel:'+i,'Channel'):'')+ytLink(r.id,r.offset,'Watch')+'</div></article>').join('')+'</div>'+
 (visible.length?'':empty(result?'No matches on this page. Change the length filter or try another search.':'Paste a link or search above. Videos you open will be saved here for this campaign.'))+
 (result?'<div class="row ytPager">'+(yt.last.page?btn('ytPrev','← Previous','secondary'):'')+'<small>Page '+(yt.last.page+1)+'</small>'+((yt.last.provider==='data'?result.next:result.entries.length>=12)?btn('ytNext','Next →','secondary'):'')+'</div>':'')
 if($('#ytWords'))$('#ytWords').onkeydown=e=>{if(e.key==='Enter')$('[data-x="ytLook"]').click()}
 $('#ytLength').onchange=e=>{yt.length=e.target.value;ytDraw()}
 $('#ytSort').onchange=e=>{yt.sort=e.target.value;ytDraw()}
}
function ytSource(out,r){
 const linked=w.sources.find(v=>v.id===r.source)
 const info=r.localInfo
 out.innerHTML='<div class="row ytBack">'+btn('ytBack','← '+(yt.result?'Results':'My sources'))+'<div class="grow"></div>'+btn('ytForget','Forget source')+'</div><div class="ytSplit"><div class="ytBox stack">'+ytPic(r)+'<div><h2>'+h(r.title)+'</h2><p>'+ytMeta(r)+'</p></div><div class="row wrap">'+ytLink(r.id,r.offset,r.offset?'Watch at '+clock(r.offset):'Watch original')+btn('ytCopy','Copy link')+(r.creator?btn('ytCreator','Channel'):'')+'</div>'+
 (r.warning?'<p class="ytWarn">'+h(r.warning)+'</p>':'')+
 (linked?'<div class="ytLocal"><b>'+h(linked.name)+'</b><p>'+info.w+' × '+info.h+' · '+info.fps.toFixed(2)+' fps · audio'+(r.copied===true?' · original picture':r.copied===false?' · H.264 conversion':'')+'</p>'+btn('ytFinder','Open Clip Finder','primary')+'</div>':'')+
 '<div class="row wrap">'+btn('ytDownload',linked?'Download another copy':'Download MP4',linked?'':'primary')+btn('ytMatch','Match local file','secondary')+'</div><p>Download only footage you have permission to use. Check the exact edit before carrying timestamps over.</p></div>'+
 '<div class="stack"><div class="ytBox stack"><div class="row wrap"><h2 class="grow">Find the story</h2>'+btn('ytInspect',r.captions?'Refresh captions':'Check captions','secondary')+btn('ytSub','Import SRT / VTT')+'</div>'+
 (r.languages?.length?'<label>Caption track<select id="ytLang">'+r.languages.map(l=>option(l,l,l===r.lang)).join('')+'</select></label>':'')+
 '<p>'+(r.captions?h(r.captions)+' · Timing and words need verification.':r.captionFlag?'YouTube lists captions. Check availability to read the track.':'Check chapters and public captions before downloading, or analyze a local copy in Clip Finder.')+'</p>'+
 '<div class="ytBar"><input id="ytBrief" aria-label="Story brief" maxlength="500" placeholder="Story brief or exact words" value="'+h(yt.brief)+'"><input id="ytSeconds" aria-label="Target seconds" type="number" min="12" max="90" value="'+yt.seconds+'">'+btn('ytRank','Find moments','primary')+'</div><small>Target length in seconds · Ranked on this PC</small></div>'+
 '<div id="ytPicks"></div><div class="ytBox stack"><h3>Saved moments</h3><div class="row wrap"><label>In (s)<input id="ytA" type="number" min="0" step=".01" value="'+(r.offset||0)+'"></label><label>Out (s)<input id="ytB" type="number" step=".01" value="'+Math.min(r.duration||1e7,(r.offset||0)+yt.seconds)+'"></label>'+btn('ytManual','Save range','secondary')+'</div>'+
 (r.marks||[]).map((b,i)=>ytBeat(b,'mark',i)).join('')+'</div>'+
 (r.chapters?.length?'<div class="ytBox"><h3>Chapters</h3>'+r.chapters.map((b,i)=>ytBeat(b,'chapter',i)).join('')+'</div>':'')+'</div></div>'
 $('#ytBrief').oninput=e=>yt.brief=e.target.value
 $('#ytSeconds').oninput=e=>yt.seconds=Math.max(12,Math.min(90,Math.round(+e.target.value)))
 ytPicks()
}
function ytBeat(b,type,i){
 const mark=type==='mark'
 return '<div class="ytBeat"><div>'+ytLink(yt.open.id,b.a,interval(b))+'<p>'+h(b.name||b.title||b.text)+'</p></div><div class="row wrap">'+(mark?(yt.open.source?btn('ytPin:'+i,'Verify in Finder','secondary'):'')+btn('ytUnmark:'+i,'Remove'):btn('ytSave:'+type+':'+i,'＋ Save','secondary'))+'</div></div>'
}
function ytPicks(){
 const p=yt.analysis
 if(!p)return
 const cite=(label,v)=>v?'<div class="ytCite">'+ytLink(yt.open.id,v.a,label+' · '+clock(v.a))+'<span>'+h(v.text)+'</span></div>':''
 $('#ytPicks').innerHTML='<div class="stack"><h3>'+h(p.evidence)+' · '+p.count.toLocaleString()+' timed passages · '+p.picks.length+' candidates</h3>'+(!p.count?'<p>No transcript available. Try Check captions, import timed text, or use local analysis.</p>':'')+
 (p.matches.length?'<details><summary>Exact matches · '+p.matches.length+'</summary>'+p.matches.map((b,i)=>ytBeat(b,'match',i)).join('')+'</details>':'')+
 p.picks.map((b,i)=>'<article class="ytBox stack"><div class="row"><b class="grow">'+String(i+1).padStart(2,'0')+' &nbsp; '+interval(b)+'</b>'+btn('ytSave:pick:'+i,'＋ Save moment','secondary')+'</div><small>'+h(b.why.join(' · '))+'</small>'+cite('Opening clue',b.hook)+cite('Turn',b.turn)+cite('Last line',b.last)+(b.earlier.length?'<details><summary>Possible earlier context</summary>'+b.earlier.map(v=>cite('Earlier',v)).join('')+'</details>':'')+'<p>'+h(b.check)+' in the original. These are transcript clues.</p></article>').join('')+'</div>'
}
async function ytStart(op,args){
 if(ytPending)throw Error('Wait for the current search or stop it first.')
 const local=yt,r=await ytCall(op,args)
 ytPending={op,args,local,job:r.job};watch=r.job
 ytDraw()
}
async function scoutDone(s){
 const p=ytPending;ytPending=null
 if(!p||p.job!==s.job||p.local!==yt){if(page==='scout')await refresh();return notice(s.error||s.result)}
 if(s.error||s.result?.startsWith('Stopped')){ytDraw();return notice(s.error||s.result)}
 const data=await api('scResult',{job:s.job})
 if(yt!==p.local)return
 yt.analysis=null
 if(p.op==='scLook'){yt.found=data;ytDraw();return}
 if(p.op==='scSearch'&&data.kind!=='video'){
  yt.open=null;yt.last=p.args;yt.result=data
 }else{
  yt.found=null;yt.open=data.entries?.[0]||data
  if(p.op==='scInspect'&&yt.open.captions&&page==='scout')await ytRank()
 }
 if(page==='scout')await refresh()
 else notice('Scout finished. Open YouTube Scout to review.')
}
async function ytRank(){
 if(!yt.open.captions&&!yt.open.source)throw Error('Check captions or import a timed caption file first.')
 const local=yt,id=yt.open.id
 const a=await ytCall('scMoments',{id,brief:yt.brief,seconds:yt.seconds})
 if(local===yt&&yt.open?.id===id){yt.analysis=a;if($('#ytPicks'))ytPicks()}
}
async function ytReadFile(file){
 if(!file||file.size>3000000)throw Error('Choose a text file smaller than 3 MB.')
 return file.text()
}
async function scoutAction(k,id,j){
 const r=yt.open,key=r?.id
 const search=(q)=>ytStart('scSearch',{query:q.trim(),section:yt.section,provider:yt.provider,page:0})
 if(k==='ytLook'){yt.words=$('#ytWords').value;return ytStart('scLook',{brief:yt.words})}
 if(k==='ytFound'){
  yt.open=yt.found.results[+id].entry;yt.brief=yt.words;yt.analysis=null;ytDraw();body.scrollTop=0;return ytRank()
 }
 if(k==='ytGo')return search($('#ytQuery').value)
 if(k==='ytPrev'||k==='ytNext')return ytStart('scSearch',{...yt.last,page:yt.last.page+(k==='ytNext'?1:-1),token:k==='ytNext'?yt.result.next:yt.result.previous})
 if(k==='ytChannel'||k==='ytCreator'){yt.q=(k==='ytCreator'?r:yt.visible[+id]).creator;$('#ytQuery').value=yt.q;return search(yt.q)}
 if(k==='ytKey')return dialog('YouTube connection','<p>Standard search uses yt-dlp without an API key. For official metadata search, enable YouTube Data API v3 in your Google Cloud project. Search uses project quota. A key does not unlock private captions or restricted downloads.</p><a class="ytLink" target="_blank" rel="noopener noreferrer" href="https://console.cloud.google.com/apis/library/youtube.googleapis.com">Google Cloud setup ↗</a><input type="password" id="ytSecret" autocomplete="off" placeholder="Session-only YouTube API key">'+btn('ytConnect','Use Data API','primary')+btn('ytDisconnect','Forget key and use standard search'))
 if(k==='ytConnect'||k==='ytDisconnect'){
  const value=k==='ytConnect'?$('#ytSecret').value.trim():''
  if(k==='ytConnect'&&!value)throw Error('Enter a key first.')
  await ytCall('scKey',{key:value});$('#ytSecret').value='';yt.provider=value?'data':'standard';dlg.close();return refresh()
 }
 if(k==='ytBack'||k==='ytShelf'){yt.open=null;yt.analysis=null;if(k==='ytShelf')yt.result=null;return refresh()}
 if(k==='ytOpen'){
  const entry=yt.visible[+id]
  yt.open=await ytCall('scOpen',{id:entry.id,entry});yt.analysis=null;ytDraw();body.scrollTop=0;return
 }
 if(k==='ytCopy'){await navigator.clipboard.writeText(ytWatch(key,r.offset));return notice('Copied YouTube link')}
 if(k==='ytInspect')return ytStart('scInspect',{id:key,lang:$('#ytLang')?.value})
 if(k==='ytDownload')return dialog('Download MP4','<strong>'+h(r.title)+'</strong><p>Full source with original sound. H.264 video and AAC audio are copied when compatible. Other formats are converted locally, which can take time and disk space.</p><select id="ytQuality"><option value="1080">Compatible · up to 1080p</option><option value="best">Best available · original resolution</option><option value="720">Smaller · up to 720p</option></select><label class="row"><input type="checkbox" id="ytRights" style="width:auto">I have permission to download and use this footage</label>'+btn('ytGet','Download and verify','primary'))
 if(k==='ytGet'){if(!$('#ytRights').checked)throw Error('Confirm permission before downloading.');const quality=$('#ytQuality').value;dlg.close();return ytStart('scDownload',{id:key,quality,allowed:true})}
 if(k==='ytMatch')return dialog('Match original footage','<p>Choose the same version with the same start time. Confirm the timestamps before cutting.</p>'+mediaSelect('','ytMedia')+btn('ytLink','Match selected video','primary')+'<p>Or import an MP4 or MOV</p><input type="file" id="ytLocal" accept=".mp4,.mov,.mkv,.webm,.m4v">'+btn('ytImport','Import and match','secondary'))
 if(k==='ytLink'||k==='ytImport'){
  let src=$('#ytMedia').value
  if(k==='ytImport'){const f=$('#ytLocal').files[0];if(!f)throw Error('Choose a file first.');notice('Importing…');src=(await api('import',{},f)).id}
  yt.analysis=null;yt.found=null;yt.open=await ytCall('scLink',{id:key,source:src});dlg.close();return refresh()
 }
 if(k==='ytSub')return dialog('Import timed captions','<p>Use captions for the same cut. This will replace Scout’s current caption evidence.</p><input type="file" id="ytFile" accept=".srt,.vtt">'+btn('ytLoad','Import and rank','primary'))
 if(k==='ytLoad'){yt.found=null;yt.open=await ytCall('scSub',{id:key,text:await ytReadFile($('#ytFile').files[0])});dlg.close();ytDraw();return ytRank()}
 if(k==='ytRank')return ytRank()
 if(k==='ytFinder')return act('find:'+r.source,cid)
 if(k==='ytPin'){
  const b=r.marks[+id]
  const pin=await ytCall('scPin',{id:key,...b})
  return go('finder/'+r.source+'/'+cid+'/'+pin.id)
 }
 if(k==='ytForget')return dialog('Forget this source?','<p>Removes this Scout entry, its timed captions and saved moments. Local videos and projects will stay.</p>'+btn('ytRemove','Forget source','secondary'))
 if(k==='ytRemove'){yt.found=null;await ytCall('scForget',{id:key});dlg.close();yt.open=null;return refresh()}
 if(k==='ytUnmark')yt.open=await ytCall('scUnmark',{id:key,index:+id})
 if(k==='ytManual'||k==='ytSave'){
  const b=k==='ytManual'?{a:+$('#ytA').value,b:+$('#ytB').value}:({pick:yt.analysis?.picks,chapter:r.chapters,match:yt.analysis?.matches})[id][+j]
  yt.open=await ytCall('scMark',{id:key,a:b.a,b:b.b,name:b.title||b.text||b.hook?.text||r.title})
  notice('Moment saved')
 }
 ytDraw()
}
