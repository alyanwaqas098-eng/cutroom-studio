'use strict'
const $=s=>document.querySelector(s), dlg=$('dialog'), body=$('#body')
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const btn=(x,t,c='')=>'<button class="'+c+'" data-x="'+h(x)+'">'+t+'</button>'
const option=(v,t,on)=>'<option value="'+h(v)+'" '+(on?'selected':'')+'>'+h(t)+'</option>'
const empty=t=>'<div class="empty">'+t+'</div>', head=(t,a='')=>'<div class="sect"><h2>'+t+'</h2>'+a+'</div>'
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
const interval=r=>clock(r.a)+' – '+clock(r.b)
const paths={
terminal:'M4 6l6 6-6 6M12 18h8',compass:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 8l-2.5 5.5L8 16l2.5-5.5Z',switcher:'M7 9l5-5 5 5M7 15l5 5 5-5',arrow:'M5 12h14m-6-6 6 6-6 6',upload:'M12 16V3M7 8l5-5 5 5M4 14v6h16v-6',

lab:'M9 2h6M10 2v8L4 20q0 2 3 2h10q3 0 3-2l-6-10V2M7 15h10',
sources:'M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2',
scout:'M21 11a9 9 0 1 0-9 10 9 9 0 0 0 9-10ZM10 8l5 3-5 3Z',
audience:'M3 3v17h18M6 15l5-6 4 3 6-7',
styles:'M3 7L12 2L21 7L12 12Z M3 12L12 17L21 12 M3 17L12 22L21 17',
ai:'M5 3V21M12 3V21M19 3V21M2 8H8M9 16H15M16 6H22',
home:'M3 10L12 3L21 10V21H15V14H9V21H3Z',
projects:'M3 5H10L12 8H21V20H3Z M3 11H21',
finder:'M10 3A7 7 0 1 0 10 17A7 7 0 1 0 10 3M15 15L21 21M9 7L13 10L9 13Z',
footage:'M3 4H21V20H3Z M7 4V20M17 4V20M3 9H7M3 15H7M17 9H21M17 15H21',
campaigns:'M3 4H21V20H3ZM9 4V20M15 4V20M3 10H9M9 14H15M15 8H21',
exports:'M4 14V20H20V14M12 3V15M7 10L12 15L17 10',
refresh:'M20 5V11H14M20 11A8 8 0 1 0 19 16',
play:'M7 4L20 12L7 20Z', plus:'M12 5V19M5 12H19'}
const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>'
const tabs={home:'Home',projects:'Projects',campaigns:'Campaigns',footage:'Footage',lab:'Style Lab',finder:'Clip Finder',sources:'Scout',audience:'Analytics',exports:'Exports',ai:'AI Center'}
let w,db,cid='',page='',source='',m,seq=0,tab='Picks',rows=[],queue=[],session='',watch='',timer,previewEnd=0,uploadMode='',working=false
function notice(t){
 clearTimeout(timer)
 if(dlg.open){$('#msg').textContent=t;return}
 $('#notice').textContent=t;$('#notice').hidden=false
 timer=setTimeout(()=>$('#notice').hidden=true,5500)
}
function fail(e){notice(e.message||String(e))}
async function api(op,args={},file){
 const r=await fetch(file?'import?kind='+(op==='reference'?'reference':'clip')+'&name='+encodeURIComponent(file.name):'api',{method:'POST',headers:{'X-Cutroom':'1'},body:file||JSON.stringify({op,style:w?.active?.id,...args})})
 const result=await r.json()
 if(!r.ok)throw Error(result.error||'Request failed')
 return result
}
function dialog(t,contents){
 dlg.classList.remove('styleForm')
 $('#episode')?.pause()
 dlg.innerHTML='<div class="row"><h2 class="grow">'+h(t)+'</h2>'+btn('close','Close')+'</div><div class="stack">'+contents+'</div><div role="alert" id="msg"></div>'
 if(!dlg.open)dlg.showModal()
}
dlg.onclose=()=>{if(!dlg.open)dlg.innerHTML=''}
const camps=()=>Object.values(db.campaigns)
const campaignSelect=(id=cid,key='campaignId')=>'<select aria-label="Campaign" id="'+key+'">'+option('','Independent',!id)+camps().filter(c=>!c.archived||c.id===id).map(c=>option(c.id,c.name,c.id===id)).join('')+'</select>'
const mediaSelect=(id='',key='chosen')=>'<select aria-label="Source video" id="'+key+'">'+option('','Choose a video…',!id)+w.sources.map(s=>option(s.id,s.name+' · '+s.group,s.id===id)).join('')+'</select>'
const poster=(id,t)=>'<img loading="lazy" alt="" src="poster?id='+id+'&t='+(t??(w.sources.find(s=>s.id===id)?.group==='Episodes'?12:.4))+'">'
const edit=(id,view=false)=>'index.html?id='+id+(view?'&view=1':'')
const grid=(data,render,mess)=>'<div class="grid">'+(data.map(render).join('')||empty(mess))+'</div>'
function projects(list){
 return grid(list,p=>'<div class="card" data-name="'+h(p.name)+'"><a class="cover" aria-label="View '+h(p.name)+'" href="'+edit(p.id,true)+'">'+poster(p.source,p.cover)+'<span class="play">'+icon('play')+'</span><span class="duration">'+clock(p.duration)+'</span><span class="tag">'+h(p.stage)+'</span></a><div class="pad"><h3 class="ellipsis" title="'+h(p.name)+'">'+h(p.name)+'</h3><p class="ellipsis">'+h(db.campaigns[p.campaign]?.name||'Independent')+' · v'+p.styleVersion+' · Rev '+p.rev+' · '+(p.ready?'HQ ready':'Live')+'</p>'+(p.hasDraft||p.needed?'<p>'+(p.hasDraft?'Review cut':'Waiting for placement')+(p.needed?' | '+p.attached+' of '+p.needed+' files attached':'')+'</p>':'')+'<div class="actions"><a class="btn secondary" href="'+edit(p.id)+(p.hasDraft||p.needed?'&resume=1':'')+'">'+(p.hasDraft||p.needed?'Resume':'Edit')+'</a><a class="btn" href="'+edit(p.id,true)+'">View</a><div class="grow"></div>'+meterButton(p)+btn('organize:'+p.id,'Organize')+'</div></div></div>','Create a project or choose a range in Clip Finder.')
}
function sources(list){
 return grid(list,s=>'<div class="card" data-name="'+h(s.name)+'">'+btn('find:'+s.id,poster(s.id)+'<span class="tag">'+(s.indexed?'Indexed':h(s.group))+'</span>','cover')+'<div class="pad"><h3 title="'+h(s.name)+'" class="ellipsis">'+h(s.name)+'</h3><p>'+h(s.group)+' · '+((cid?db.campaigns[cid].moments:db.pins)[s.id]?.length||0)+' saved moments</p><div class="actions">'+btn('find:'+s.id,'Clip Finder','secondary')+btn('new:'+s.id,'New project')+'</div></div></div>','Import a video or add files to Inbox and refresh.')
}
function campaignCard(c){
 const list=w.projects.filter(p=>p.campaign===c.id)
 return btn('go:campaign/'+c.id,'<div class="row"><h2 class="ellipsis grow">'+h(c.name)+'</h2><span class="tag">'+c.duration+'s</span></div><p class="grow">'+h(c.brief.slice(0,115)||'No brief yet')+'</p><p>'+list.filter(p=>p.stage==='Delivered').length+' of '+list.length+' delivered · '+c.sources.length+' sources '+h(c.due)+'</p>','card campaign pad')
}
function search(placeholder){return '<input class="search" type="search" id="search" placeholder="'+placeholder+'">'}
const importControls=()=>'<div class="row wrap">'+btn('inbox','Open Inbox','secondary')+btn('import','Import video','primary')+'</div>'
function campaignPage(c){
 const ps=w.projects.filter(p=>p.campaign===cid)
 const clips=Object.values(db.clips).filter(p=>p.campaign===cid)
 return head(h(c.name),btn('campaign:'+cid,'Edit campaign','secondary'))+'<div class="banner stack"><p>'+h(c.brief||'No brief yet')+'</p><div class="row wrap"><span class="tag">'+c.duration+'s target</span>'+h(c.archived?'Archived':c.due?'Due '+c.due:'')+w.stages.map(stage=>'<small>'+stage+' '+ps.filter(p=>p.stage===stage).length+'</small>').join('')+'</div></div>'+head('Projects',btn('assignExisting','Add existing project'))+projects(ps)+head('Episodes',btn('attach','Add footage','secondary'))+sources(w.sources.filter(s=>c.sources.includes(s.id)))+head('Extracted clips',btn('clips','Open folder'))+clipRows(clips)+campaignMemory(c,ps)
}
function clipRows(list){return '<div class="ledger">'+(list.map(p=>'<div class="line"><span class="txt">'+h(p.name)+'</span><time>'+interval(p)+'</time>'+btn('raw:'+p.id,'Play')+'</div>').join('')||empty('No extracted clips yet.'))+'</div>'}
function nav(){
 const current=({styles:'lab',campaign:'campaigns',scout:'sources'})[page]||page
 $('#stylePick').innerHTML='<span><small>ACTIVE STYLE</small>'+h(w.active.name)+'</span>'+icon('switcher')
 $('#nav').innerHTML=[['home','projects','campaigns','footage'],['lab','finder','sources'],['audience','exports','ai']].map(group=>'<div>'+group.map(k=>btn('go:'+k,icon(k==='sources'?'compass':k)+tabs[k]+(k==='sources'?'<small class="soon">Soon</small>':''),current===k?'on':'')).join('')+'</div>').join('')
 $('#nav .on')?.setAttribute('aria-current','page')
 $('#crumb').textContent=tabs[current]||'Home'
 $('#labNav').hidden=current!=='lab'
 $('#labNav').innerHTML=current==='lab'?btn('go:lab','Learn a style',page==='lab'?'on':'')+btn('go:styles','Workspaces',page==='styles'?'on':''):''
 $('#body').classList.toggle('isHome',current==='home')
 $('#create').hidden=current==='home'
 $('#refresh').hidden=current==='home'||current==='sources'
 $('#body').scrollTop=0
}
async function refresh(){
 const n=++seq, hash=location.hash.slice(1).split('/')
 w=await api('workspace',{refresh:true})
 await loadMeters()
 if(seq!==n)return
 db=w.db;page=hash[0]||'home';cid=(page==='campaign'?hash[1]:hash[2])||''
 if(page==='drafts')page='projects'
 if(!db.campaigns[cid])cid=''
 source=page==='finder'?hash[1]||'':''
 if(source&&!w.sources.some(s=>s.id===source))source=''
 if(session!==w.active.id+'/'+source+'/'+cid){queue=[];tab='Picks';session=w.active.id+'/'+source+'/'+cid}
 nav()
 if(page==='lab')return labPage(n,hash[1])
 if(page==='scout'&&w.experimentalScout)return scoutPage(n)
 if(page==='sources'||page==='scout')return scoutSoon()
 if(page==='audience')return audiencePage(n)
 if(page==='ai'){
  const state=await api('aiView')
  if(n===seq)aiPage(state)
  return
 }
 let content=''
 if(page==='styles')content=styleHome()
 else if(page==='projects')content=head('All projects',search('Search projects'))+projects(w.projects)
 else if(page==='campaigns')content=head('Campaigns',btn('campaign','New campaign','primary'))+grid(camps().filter(c=>!c.archived),campaignCard,'Create your first campaign.')+(camps().some(c=>c.archived)?head('Archived')+grid(camps().filter(c=>c.archived),campaignCard,''):'')
 else if(page==='campaign'&&cid)content=campaignPage(db.campaigns[cid])
 else if(page==='exports')content=head('Exports')+grid(w.exports,p=>'<div class="card pad"><h3>'+h(p.name)+'</h3><p>'+h(p.date)+' · '+clock(p.length/60)+' · '+(p.approved?'Approved':'Draft')+'</p><div class="actions">'+btn('memory:'+p.id,'Watch','secondary')+btn('go:audience/'+p.id,'Analytics')+btn('folder:'+p.id,'Open folder')+'</div></div>','Export a project to save a copy in Memory.')
 else if(page==='finder'&&source){
  const data=await api('footage',{source,campaign:cid})
  if(seq!==n)return
  m=data;loadStory();queue=data.queue||[];finder();body.scrollTop=0;return
 }else if(page==='finder'||page==='footage'){
  content=head(page==='finder'?'Choose an episode':'Footage library',importControls())+'<p>Drop a video here or add it to Inbox and refresh. Analysis runs locally.</p>'+head('Source videos',search('Search footage'))+sources(w.sources)
 }else content=home()
 body.innerHTML='<section>'+content+'</section>';body.scrollTop=0
 if($('#search'))$('#search').oninput=e=>document.querySelectorAll('[data-name]').forEach(el=>el.hidden=!el.dataset.name.toLowerCase().includes(e.target.value.toLowerCase()))
}
function go(path){if(location.hash==='#'+path)return refresh();location.hash=path}
window.onhashchange=()=>{dlg.close();refresh().catch(fail)}
function finder(){
 const duration=m.info.seconds
 body.innerHTML='<section>'+head(h(w.sources.find(s=>s.id===source).name),btn('go:finder','Switch video'))+'<div class="finder"><div class="left stack"><video id="episode" controls preload="metadata" src="asset?id='+source+'"></video><div id="ruler" class="scale">'+m.cuts.map(t=>'<i style="left:'+100*t/duration+'%"></i>').join('')+'<b></b><em></em></div><div class="controls"><div class="row wrap">'+btn('in','Set in')+'<input id="a" aria-label="Start seconds" type="number" step=".01" min="0">'+btn('out','Set out')+'<input id="b" aria-label="End seconds" type="number" step=".01" min="0"><small>seconds</small></div><input id="label" placeholder="Moment name" maxlength="110"><div class="row wrap">'+btn('play','Play range','secondary')+btn('pin','Save moment')+btn('queue','＋ Queue range','primary')+'</div></div><div class="row">'+campaignSelect(cid,'picker')+btn('campaign','New campaign')+'</div><p id="facts"></p></div><div class="stack"><div id="tools"></div><div class="chips" id="filters"></div><div id="results" class="stack"></div><div id="tray"></div></div></div></section>'
 const v=$('#episode')
 v.onloadedmetadata=()=>{v.currentTime=+$('#a').value}
 v.onerror=()=>notice('This codec cannot play in the browser. Use an H.264 MP4 for preview.')
 v.ontimeupdate=()=>{$('#ruler em').style.left=100*v.currentTime/duration+'%';if(previewEnd&&v.currentTime>=previewEnd){v.pause();previewEnd=0}}
 v.onpause=()=>previewEnd=0
 $('#ruler').onclick=e=>{previewEnd=0;v.currentTime=duration*e.offsetX/e.currentTarget.clientWidth}
 $('#picker').onchange=e=>act('find:'+source,e.target.value).catch(fail)
 $('#a').oninput=$('#b').oninput=mark
 const selectedPin=m.pins.find(r=>r.id===location.hash.split('/')[3])
 if(selectedPin)tab='Saved'
 showRange(selectedPin||m.picks[0]||{a:0,b:Math.min(duration,m.duration)},false)
 draw()
}
function mark(){
 const a=+$('#a').value,b=+$('#b').value,d=m.info.seconds
 $('#ruler b').style.cssText='left:'+100*a/d+'%;width:'+100*Math.max(0,b-a)/d+'%'
}
function showRange(r,seek=true){
 const v=$('#episode');previewEnd=0;v.pause()
 $('#a').value=r.a.toFixed(3);$('#b').value=r.b.toFixed(3)
 $('#label').value=r.name||r.title||r.text?.slice(0,75)||'Moment '+clock(r.a)
 mark();if(seek)v.currentTime=r.a
}
function range(){
 const a=Number.parseFloat($('#a').value),b=Number.parseFloat($('#b').value)
 if(!(a>=0&&b-a>=.09999&&b<=m.info.seconds+.001))throw Error('Set a range of at least 0.1 seconds within the video.')
 return {a,b,name:$('#label').value.trim()||'Moment '+clock(a)}
}
function draw(){
 $('#facts').textContent=[clock(m.info.seconds),m.info.w+' × '+m.info.h,m.indexed?m.wordCount+' words · '+m.cuts.length+' scene changes · '+({cuda:'GPU',cpu:'CPU',silent:'Silent'}[m.device]||'Cached'):'Not indexed'].join(' · ')
 $('#tools').innerHTML=m.indexed?'<div class="row wrap"><label>Target (s)</label><input id="target" aria-label="Target seconds" type="number" min="12" max="90" value="'+m.duration+'">'+btn('rank','Find clips','secondary')+(m.rows.length?btn('review','Director review'):'')+'</div>':'<div class="banner stack"><h3>Scan the full video</h3><p>Find dialogue, scene changes and audio peaks. The local scan uses GPU transcription when available.</p>'+btn('scan','Analyze locally','primary')+'</div>'
 const names=['Picks',...(m.indexed?['Story board','Episode map']:[]),...(m.review?['Director']:[]),'Transcript','Scenes','Saved','Files']
 if(!names.includes(tab))tab='Picks'
 $('#filters').innerHTML=names.map(k=>btn('tab:'+k,k==='Saved'&&m.pins.length?'Saved ('+m.pins.length+')':k,tab===k?'on':'')).join('')
 const out=$('#results')
 rows=[]
 if(tab==='Story board'||tab==='Episode map'){drawStory(out);tray();return}
 if(tab==='Picks'||tab==='Director'){
  rows=tab==='Picks'?m.picks:m.review
  out.innerHTML=rows.length?'<div class="row"><p class="grow">'+rows.length+' candidates · Check the context and ending.</p>'+btn('top','Queue top '+Math.min(4,rows.length),'secondary')+'</div>'+rows.map((r,i)=>'<div class="card pick pad" data-x="pick:'+i+'"><div class="row"><h3>'+h(r.title)+'</h3>'+btn('toggle:'+i,'＋ Queue','secondary')+'</div><div class="when">'+interval(r)+' · '+(r.b-r.a).toFixed(1)+'s</div><p>'+h(r.why.join(' · '))+'</p>'+overlap(r)+candidateActions(r,i)+(r.last?'<div class="quote">Ends with “'+h(r.last)+'”</div>':'')+'<div class="row">'+btn('pick:'+i,'Preview range','plainlink')+btn('hook:'+i,'Hook '+clock(r.hook))+'</div>'+(r.related||[]).map((q,j)=>btn('earlier:'+i+':'+j,'Earlier · '+clock(q.a)+' · '+h(q.shared.join(', ')),'plainlink')).join('')+'</div>').join(''):empty(m.indexed?'No strong match. Try another length or mark a range manually.':'You can mark a range while waiting for analysis.')
 }else if(tab==='Files')out.innerHTML=btn('clips','Open clips folder','secondary')+clipRows(Object.values(db.clips).filter(c=>c.source===source&&c.campaign===cid))
 else{
  rows=tab==='Transcript'?m.rows:tab==='Saved'?m.pins:[...m.cuts.map(t=>[t,'Scene change']),...m.peaks.map(t=>[t,'Audio peak'])].sort((a,b)=>a[0]-b[0]).map(([t,name])=>({a:t,b:Math.min(t+3,m.info.seconds),name}))
  out.innerHTML='<input type="search" id="query" placeholder="Search '+tab.toLowerCase()+'"><div class="ledger" id="lines"></div>'
  if(tab==='Saved'&&rows.length>0&&rows.length<=24)out.insertAdjacentHTML('afterbegin',btn('savedQueue','Queue saved moments','secondary'))
  $('#query').oninput=lines;lines()
 }
 tray()
}
function lines(){
 const query=$('#query').value.toLowerCase()
 $('#lines').innerHTML=rows.map((r,i)=>{let t=r.text||r.name;return t.toLowerCase().includes(query)?'<div class="line" data-x="pick:'+i+'"><time>'+clock(r.a)+'</time><div class="txt">'+h(t)+'</div>'+btn('toggle:'+i,'＋')+(tab==='Saved'?btn('favoritePin:'+r.id,r.favorite?'★ Favorite':'☆ Favorite')+btn('unpin:'+r.id,'Remove'):'')+'</div>':''}).join('')||empty('No matches.')
}
function addRange(r){
 if(queue.some(q=>q.a===r.a&&q.b===r.b))return
 if(queue.length>=24)throw Error('Process up to 24 clips at a time.')
 queue.push({a:r.a,b:r.b,name:r.name||r.title||r.text?.slice(0,72)||'Moment '+clock(r.a)})
}
function tray(){
 const el=$('#tray');el.hidden=!queue.length
 el.innerHTML='<div class="chips">'+queue.map((r,i)=>btn('remove:'+i,interval(r)+' ×','secondary')).join('')+'</div><div class="row wrap"><small class="grow">'+queue.length+' queued</small>'+btn('extract','Extract MP4s','secondary')+btn('selects','Create projects','primary')+'</div>'
 document.querySelectorAll('[data-x^="toggle:"]').forEach(b=>{const r=rows[+b.dataset.x.split(':')[1]],chosen=queue.some(q=>q.a===r.a&&q.b===r.b);b.classList.toggle('chosen',chosen);b.textContent=chosen?'✓ Queued':'＋ Queue'})
}

function newProject(id=''){
 dialog('New project',btn('browse','Choose a video or drop it here','drop')+'<label>Media library'+mediaSelect(id)+'</label><label>Project name<input id="name" maxlength="74"></label><label>Campaign'+campaignSelect()+'</label><label>After opening'+labSelect('launchMode','director',{director:'Director · review a single AI task',local:'Build a local draft for review',manual:'Start with the original'})+'</label><label>Creative brief<textarea id="launchBrief" rows="2" maxlength="640" placeholder="Keep the original dialogue. Build to the final reaction."></textarea></label><p>For long footage, choose a short range in Clip Finder first. AI work needs a separate confirmation.</p><div class="row">'+btn('fromNew','Clip Finder','secondary')+'<div class="grow"></div>'+btn('create','Create project','primary')+'</div>')
 const pick=$('#chosen')
 pick.onchange=()=>{$('#name').value=w.sources.find(s=>s.id===pick.value)?.name||''}
 pick.onchange()
}
async function details(duration){
 const old=seq
 const result=await api('footage',{source,campaign:cid,duration})
 if(old===seq){m=result;if(!storyDraft.dirty)loadStory();draw()}
}
async function job(op,args){
 const r=await api(op,{campaign:cid,source,duration:m.duration,...args})
 watch=r.job;$('#status').textContent='Starting…'
}
async function act(x,chosenCampaign){
 const [k,id,j]=x.split(':'),c=db.campaigns[id]||{},v=$('#episode')
 if(k==='close')return dlg.close()
 if(k==='startEdit')return newProject()
 if(k==='startFind'){dlg.close();return go('finder//'+cid)}
 if(k==='startSources')return go('sources')
 if(k.startsWith('link'))return linkAction(k,id)
 if(k.startsWith('lab'))return labAction(k,id,j)
 if(k.startsWith('yt')&&w.experimentalScout)return scoutAction(k,id,j)
 if(k.startsWith('au'))return audienceAction(k,id)
 if(k.startsWith('sd'))return storyAct(k,id,j)
 if(k.startsWith('st')&&k!=='stop')return styleAct(k,id,j)
 if(k.startsWith('ai'))return aiAction(k,id)
 if(k==='resume'){
  const root=(await api('bootstrap')).base
  const text='Open '+root+' and read AGENTS.md. Run python -B continuity.py --quick for project IDs and revisions. Use --quick PROJECT_ID to resume. '+(source?'Source ID '+source+'. ':'')+(cid?'Campaign ID '+cid+'. ':'')+'For setup read README.md. Use the story and edit guidance in brain/. My next request is '
  return dialog('Continue in Codex','<p>Open the Studio folder in Codex. Paste this into a new chat and add your request. For a specific timeline, use Director → Copy context inside the editor.</p><textarea id="briefCopy" readonly rows="7">'+h(text)+'</textarea>'+btn('copyContext','Copy instructions','primary'))
 }
 if(k==='copyContext'){await navigator.clipboard.writeText($('#briefCopy').value);dlg.close();notice('Copied to clipboard');return}
 if(k==='go'){dlg.close();return go(id)}
 if(k==='refresh')return refresh()
 if(k==='folder')return api('openfolder',{memory:id})
 if(k==='inbox'||k==='clips')return api('storyFolder',{kind:k,campaign:cid})
 if(k==='new')return id?newProject(id):projectStart()
 if(k==='import'||k==='browse'){uploadMode=k;$('#file').click();return}
 if(k==='create'||k==='fromNew'){
  const s=$('#chosen').value,cam=$('#campaignId').value
  if(!s)throw Error('Choose a source video.')
  if(k==='fromNew'){dlg.close();return act('find:'+s,cam)}
  $('#msg').textContent='Preparing timeline…'
  const p=await api('new',{name:$('#name').value,source:s})
  if(cam)await api('assign',{id:p.id,campaign:cam,stage:'Editing'})
  const mode=$('#launchMode').value
  sessionStorage.setItem('launch:'+p.id,JSON.stringify({mode,brief:$('#launchBrief').value.trim()}))
  location.href=edit(p.id);return
 }
 if(k==='find'){
  const cam=chosenCampaign??cid
  if(cam)await api('attach',{campaign:cam,source:id})
  return go('finder/'+id+(cam?'/'+cam:''))
 }
 if(k==='campaign'){
  return dialog(id?'Campaign settings':'New campaign','<label>Name<input id="name" maxlength="70" value="'+h(c.name)+'"></label><label>Story brief<textarea id="brief" rows="4" maxlength="1200" placeholder="What should each Short cover?">'+h(c.brief)+'</textarea></label><div class="row"><label>Target seconds<input id="seconds" type="number" min="12" max="90" value="'+(c.duration||35)+'"></label><label>Due date<input id="due" type="date" value="'+h(c.due)+'"></label></div>'+(id?'<label class="row"><input style="width:auto" id="arch" type="checkbox" '+(c.archived?'checked':'')+'>Archived</label>':'')+btn('saveCampaign:'+(id||''),'Save campaign','primary'))
 }
 if(k==='saveCampaign'){
  const key=await api('campaign',{campaign:id,name:$('#name').value,brief:$('#brief').value,duration:+$('#seconds').value,due:$('#due').value,archived:!!$('#arch')?.checked})
  dlg.close()
  if(!id&&source)return act('find:'+source,key)
  return go('campaign/'+key)
 }
 if(k==='attach')return dialog('Add footage',mediaSelect()+btn('use','Add and open Clip Finder','primary')+btn('import','Import video'))
 if(k==='use'){const s=$('#chosen').value;if(!s)throw Error('Select a source.');dlg.close();return act('find:'+s)}
 if(k==='assignExisting')return dialog('Add existing project','<p>Assigning moves the project to this campaign.</p><select id="existing">'+w.projects.filter(p=>p.campaign!==cid).map(p=>option(p.id,p.name)).join('')+'</select>'+btn('move','Assign','primary'))
 if(k==='usage')return meterDetails(id)
 if(k==='organize'){
  const p=w.projects.find(p=>p.id===id)
  return dialog(p.name,'<label>Campaign'+campaignSelect(p.campaign)+'</label><label>Stage<select id="stage">'+w.stages.map(s=>option(s,s,s===p.stage)).join('')+'</select></label>'+btn('move:'+id,'Save','primary')+btn('stCopy:'+id,'Make a style copy','secondary'))
 }
 if(k==='move'){
  const pid=id||$('#existing').value
  if(!pid)throw Error('No eligible project.')
  await api('assign',{id:pid,campaign:id?$('#campaignId').value:cid,stage:id?$('#stage').value:w.projects.find(p=>p.id===pid).stage})
  dlg.close();return refresh()
 }
 if(k==='raw'||k==='memory')return dialog(k==='raw'?db.clips[id].name:w.exports.find(p=>p.id===id).name,'<video autoplay controls src="'+(k==='raw'?'selectFile':'memory')+'?id='+id+'"></video>')
 if(k==='stop')return api('stop')
 if(k==='scan')return job('analyzeSource')
 if(k==='rank'){tab='Picks';return details(+$('#target').value)}
 if(k==='review'){
  if(storyDraft.dirty)await saveBoard()
  const task={op:'reviewStories',style:w.active.id,campaign:cid,source,duration:m.duration}
  const plan=await api('aiPlan',{task})
  if(source!==task.source||cid!==task.campaign||m.duration!==task.duration)throw Error('Selection changed. Review again.')
  return dialog('Review episode',aiReview(plan,false,h)+btn('confirmReview:'+plan.ticket,'Send for review','primary')+btn('close','Keep it local'))
 }
 if(k==='confirmReview'){dlg.close();return job('reviewStories',{ticket:id})}
 if(k==='tab'){tab=id;return draw()}
 if(k==='pick'||k==='earlier'||k==='hook'){
  const r=rows[id]
  showRange(k==='earlier'?rows[id].related[j]:r)
  if(k==='hook')v.currentTime=r.hook
  return
 }
 if(k==='in'||k==='out'){$(k==='in'?'#a':'#b').value=v.currentTime.toFixed(3);mark();return}
 if(k==='play'){const r=range();v.currentTime=r.a;previewEnd=r.b;return v.play()}
 if(k==='pin'||k==='unpin'||k==='favoritePin'){
  await api(k,{source,campaign:cid,...(k==='pin'?range():{pin:id})})
  tab='Saved';return details(m.duration)
 }
 if(k==='toggle'||k==='top'||k==='queue'||k==='remove'||k==='savedQueue'){
  if(k==='toggle'){
   const r=rows[id],idx=queue.findIndex(q=>q.a===r.a&&q.b===r.b)
   if(idx<0)addRange(r);else queue.splice(idx,1)
  }else if(k==='savedQueue')rows.forEach(addRange)
  else if(k==='top')rows.slice(0,4).forEach(addRange)
  else if(k==='queue')addRange(range())
  else queue.splice(+id,1)
  await api('saveQueue',{campaign:cid,source,rows:queue})
  return tray()
 }
 if(k==='selects'){
  const ids=await api('selects',{source,campaign:cid,rows:queue})
  queue=[];tray()
  w=await api('workspace');db=w.db
  return dialog('Projects created',ids.map(id=>'<a class="btn secondary" href="'+edit(id)+'">'+h(w.projects.find(p=>p.id===id)?.name)+' →</a>').join('')+btn('go:'+(cid?'campaign/'+cid:'projects'),'View projects','primary'))
 }
 if(k==='extract')return job('extract',{rows:queue})
}
async function upload(f,mode){
 if(!f||working)return
 working=true
 try{
  const cam=$('#campaignId')?.value??cid
  const launch=$('#launchMode')?.value,brief=$('#launchBrief')?.value,customName=$('#name')?.value
  notice('Importing '+f.name+'…')
  const item=await api('import',{},f)
  dlg.close();$('#notice').hidden=true
  if(mode==='browse'){
   w=await api('workspace');db=w.db;newProject(item.id);$('#campaignId').value=cam
   if(launch)$('#launchMode').value=launch
   if(brief)$('#launchBrief').value=brief
   if(customName)$('#name').value=customName
  }else await act('find:'+item.id,cam)
 }catch(e){fail(e)}finally{working=false}
}
$('#file').onchange=e=>{upload(e.target.files[0],uploadMode);e.target.value=''}
window.ondragover=e=>{e.preventDefault();document.body.classList.add('drag')}
window.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag')}
window.ondrop=e=>{e.preventDefault();document.body.classList.remove('drag');if(page==='lab'&&$('#labFiles'))return labImport([...e.dataTransfer.files]).catch(fail);upload(e.dataTransfer.files[0],page==='home'||($('#chosen')&&$('#name'))?'browse':'import')}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-x]')
 if(!el||working)return
 const op=el.dataset.x
 working=true
 try{await act(op)}catch(e){fail(e)}finally{working=false}
})
async function poll(){
 try{
  const s=await (await fetch('status')).json(),bar=$('#status')
  if(s.busy){
   watch=s.job
   bar.innerHTML=h(s.stage)+' · '+Math.round(s.progress*100)+'% '+(['finder','scout','lab'].includes(s.id)?btn('stop','Stop'):'')
  }else{
   bar.textContent=''
   if(watch&&s.job===watch){
    watch=''
    if(s.id==='lab'){
     if(s.study&&page==='lab')await go('lab/'+s.study)
     notice(s.error||s.result||'Study complete')
    }
    if(s.id==='scout')await scoutDone(s).catch(fail)
    if(s.id==='finder'){
     if(s.source===source&&$('#episode')){
      w=await api('workspace');db=w.db
      if(!s.error&&s.result!=='Stopped'){
       tab=s.op==='extract'?'Files':s.op==='reviewStories'?'Director':'Picks'
       await details(m.duration)
      }
     }
     notice(s.error||s.result||'Finished')
    }
   }
  }
 }catch(e){$('#status').textContent='Reconnecting…'}
 setTimeout(poll,watch?650:2400)
}
$('#refresh').innerHTML=icon('refresh')
$('#utilities button').insertAdjacentHTML('afterbegin',icon('terminal'))
$('#storage').insertAdjacentHTML('afterbegin',icon('projects'))
refresh().catch(fail)
poll()
