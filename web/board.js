'use strict'
let storyDraft={},storyPreview=0
const beatRoles=['Hook','Context','Flashback','Stakes','Turn','Reaction','Payoff']
function loadStory(){
 const b=m.board||{}
 storyDraft={beats:structuredClone(b.beats||[]),brief:b.brief||'',title:b.title||'',cast:b.cast||'',revision:b.rev||0,issues:b.issues,matches:b.matches}
}
function storyInput(){
 const {beats,brief,title,cast,revision}=storyDraft
 return {beats,brief,title,cast,revision,fp:m.fingerprint,source,campaign:cid,duration:m.duration}
}
function candidateActions(r,i){
 if(!m.indexed)return ''
 const insights=['question','stakes','payoff','firstViewer','critique','cast','risk','alternative'].filter(k=>r[k]).map(k=>'<p><b>'+h(k==='firstViewer'?'First-time viewer':k)+'</b> · '+h(r[k])+'</p>').join('')
 return (r.reserved?'<p class="overlap">Reserved · '+h(r.reserved)+'</p>':'')+insights+(r.evidence||[]).map(e=>'<p>'+btn('sdEvidence:'+m.rows.findIndex(row=>row.a===e.a),clock(e.a))+' '+h(e.text)+'</p>').join('')+(r.check||[]).map(t=>'<small>'+h(t)+'</small>').join('')+
 '<div class="row wrap">'+btn('sdAdd:'+i,'Add to board','secondary')+(r.beats?btn('sdPlan:'+i,'Load sequence','primary'):'')+btn('sdContext:'+i,'Original context')+'</div>'
}
function markBoard(){storyDraft.dirty=true;storyDraft.issues=null;storyDraft.matches=null}
function drawStory(out){
 if(tab==='Episode map'){
  const list=m.rows.map((r,i)=>({i,...r}))
  out.innerHTML='<div class="banner"><h3>Episode map</h3><p>Transcript signals for review. Repeated capitalized words are possible names, not confirmed identities.</p></div><div class="chips">'+['All','Commitment','Stakes','Turn','Question'].map(k=>btn('sdSignal:'+k,k)).join('')+'</div><div class="chips">'+m.terms.map((t,i)=>btn('sdName:'+i,h(t.term)+' · '+t.count)).join('')+'</div><div id="sdMap" class="ledger"></div>'
  showSignals(m.events);return
 }
 const d=storyDraft
 const spans=d.beats.map((b,i)=>{
  const quote=m.rows.filter(r=>r.a<b.b&&r.b>b.a).map(r=>r.text).join(' ').slice(0,240)
  const reserved=m.reservations.find(r=>r.a<b.b&&r.b>b.a)
  return '<div class="beat"><div class="row"><small>'+String(i+1).padStart(2,'0')+'</small><select aria-label="Beat role" data-beat="'+i+'">'+beatRoles.map(k=>option(k,k,k===b.role)).join('')+'</select><time>'+interval(b)+'</time><span class="grow"></span>'+btn('sdUp:'+i,'↑')+btn('sdDown:'+i,'↓')+btn('sdDrop:'+i,'×')+'</div><p>'+h(quote||'Visual beat · check the original footage')+'</p>'+(reserved?'<small>Payoff used by '+h(reserved.name)+'</small>':'')+'<div class="row wrap">'+btn('sdWatch:'+i,'Play beat','secondary')+btn('sdOriginal:'+i,'Source ±3s')+btn('sdTrim:'+i,'Use current In / Out')+'</div></div>'
 }).join('')
 out.innerHTML='<div class="sdIntro"><div class="row"><h3 class="grow">Story Director</h3><span class="tag">'+d.beats.reduce((n,b)=>n+b.b-b.a,0).toFixed(1)+' s · '+d.beats.length+' beats</span></div><input id="sdTitle" placeholder="Short title" maxlength="72" value="'+h(d.title)+'"><textarea id="sdBrief" maxlength="900" rows="3" placeholder="What question should this Short answer? Leave blank to let the Director choose.">'+h(d.brief)+'</textarea><input id="sdCast" maxlength="500" placeholder="Confirmed people and roles" value="'+h(d.cast)+'"><div class="row wrap">'+btn('sdRank','Rank locally','secondary')+btn('review','AI story review')+btn('sdSave','Save board')+'</div></div>'+
 '<div class="row wrap">'+btn('sdRange','＋ Current range','secondary')+btn('sdAll','Play story')+btn('sdCheck','Check clarity')+btn('sdClear','Clear')+'</div>'+spans+
 (d.issues?'<div class="banner"><h3>First-time viewer check</h3><p>Local checks · listen for context and verify the payoff.</p>'+(d.issues.map(t=>'<p>• '+h(t)+'</p>').join('')||'<p>No structural flags.</p>')+(d.matches?.length?'<small>Brief matches · '+h(d.matches.join(', '))+'</small>':'')+'</div>':'')+
 (d.beats.length?'<label class="row"><input type="checkbox" style="width:auto" id="allowRepeat">Allow reuse of a reserved payoff</label>'+btn('sdBuild','Create rough cut','primary'):'<p>Use Picks, the episode map or the player to add source ranges. Name the final answer or reaction “Payoff” to reserve it.</p>')
 for(const [id,key] of [['sdTitle','title'],['sdBrief','brief'],['sdCast','cast']])$('#'+id).oninput=e=>{d[key]=e.target.value;markBoard()}
 out.querySelectorAll('[data-beat]').forEach(el=>el.onchange=()=>{d.beats[+el.dataset.beat].role=el.value;markBoard()})
}
function showSignals(list){
 $('#sdMap').innerHTML=list.map(([i,label])=>'<div class="line"><time>'+clock(m.rows[i].a)+'</time><span class="txt"><small>'+h(label)+'</small><br>'+h(m.rows[i].text)+'</span>'+btn('sdEvidence:'+i,'Play')+btn('sdPassage:'+i,'＋')+'</div>').join('')||empty('No matching passages.')
}
async function saveBoard(){
 const saved=await api('storySave',storyInput())
 m.board=saved;loadStory()
}
async function playBeats(beats){
 const id=++storyPreview,v=$('#episode')
 for(const b of beats){
  if(id!==storyPreview||!v.isConnected)return
  showRange(b);previewEnd=0
  await v.play()
  while(v.isConnected&&id===storyPreview&&!v.paused&&v.currentTime<b.b-.025)await new Promise(r=>setTimeout(r,22))
  if(id!==storyPreview||!v.isConnected||(v.paused&&v.currentTime<b.b-.05))return
  v.pause()
 }
}
async function storyAct(k,id){
 const i=+id,d=storyDraft,b=d.beats[i]
 ++storyPreview
 if(k==='sdSignal')return showSignals(m.events.filter(r=>id==='All'||r[1]===id))
 if(k==='sdName')return showSignals(m.terms[i].hits.map(n=>[n,m.terms[i].term]))
 if(k==='sdAll'){if(!d.beats.length)throw Error('Add at least one beat.');playBeats(d.beats).catch(fail);return}
 if(['sdEvidence','sdWatch','sdOriginal','sdContext'].includes(k)){
  const r=k==='sdEvidence'?m.rows[i]:k==='sdContext'?rows[i]:b
  const pad=k==='sdWatch'?0:3
  playBeats([{a:Math.max(0,r.a-pad),b:Math.min(m.info.seconds,r.b+pad)}]).catch(fail);return
 }
 if(k==='sdRank'){
  await saveBoard()
  m.picks=await api('storyRank',storyInput())
  tab='Picks';draw();return
 }
 if(k==='sdSave'){await saveBoard();notice('Board saved in this workspace');return draw()}
 if(k==='sdCheck'||k==='sdBuild'){
  const result=await api('storyCheck',storyInput())
  d.issues=result.issues;d.matches=result.matches
  if(k==='sdBuild'){
   if(!d.beats.length)throw Error('Add a beat first.')
   return dialog('Review rough cut','<p>'+d.beats.length+' beats · '+(result.frames/60).toFixed(1)+'s · local assembly</p>'+result.issues.map(t=>'<p>'+h(t)+'</p>').join('')+'<p>Creates a separate editable timeline. Check faces and transcription before exporting.</p>'+btn('sdConfirm:'+Number($('#allowRepeat').checked),'Create project','primary'))
  }
  return draw()
 }
 if(k==='sdConfirm'){
  const project=await api('storyBuild',{...storyInput(),allowRepeat:!!i})
  location.href=edit(project.id);return
 }
 if(k==='sdClear'||k==='sdPlan'&&d.beats.length)return dialog('Replace working sequence?','<p>The saved board stays intact until you save again.</p>'+btn(k==='sdClear'?'sdReset':'sdReplace:'+i,'Continue','secondary'))
 if(k==='sdPlan'||k==='sdReplace'){d.beats=structuredClone(rows[i].beats);d.title=rows[i].title}
 else if(k==='sdReset')d.beats=[]
 else if(k==='sdDrop')d.beats.splice(i,1)
 else if(k==='sdTrim')Object.assign(b,range())
 else if(k==='sdUp'||k==='sdDown'){const j=i+(k==='sdUp'?-1:1);if(d.beats[j])[d.beats[i],d.beats[j]]=[d.beats[j],d.beats[i]]}
 else{
  const r=k==='sdAdd'?rows[i]:k==='sdPassage'?m.rows[i]:range()
  if(!d.title&&r.title)d.title=r.title
  d.beats.push({a:r.a,b:r.b,role:d.beats.length?'Context':'Hook'})
 }
 dlg.close();markBoard();tab='Story board';draw()
}
