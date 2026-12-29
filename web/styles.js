'use strict'
const styleFields={story:'Story and pace',camera:'Camera and framing',captions:'Captions and type',effects:'Motion and effects',sound:'Sound and music',avoid:'Avoid',lessons:'Lessons for this style'}
const styleNames={sound:'Sounds',font:'Fonts',music:'Music',effect:'Effects',overlay:'Overlays'}
let styleLibrary,stylePicks
function styleHome(){
 const a=w.active
 return '<div class="styleTop"><div><h1>Style workspaces</h1><p>Switch styles to see their projects and campaigns. Footage stays shared.</p></div>'+btn('stNew','Create manually','secondary')+'</div>'+
 '<div class="styleDeck">'+w.styles.map((v,i)=>'<div class="styleCard '+(v.id===a.id?'active':'')+'"><div class="row"><span class="styleMark">'+h(v.name.slice(0,2).toUpperCase())+'</span><span class="grow"></span><span class="tag">'+(v.id===a.id?'Current · ':'')+'v'+v.version+'</span></div><h2>'+h(v.name)+'</h2><p>'+h(v.story||'No story direction yet.')+'</p><small>'+v.projects+' projects · '+v.campaigns+' campaigns · '+v.favorites.length+' favorites</small><div class="actions">'+btn('stUse:'+v.id,'Open workspace',v.id===a.id?'primary':'secondary')+btn('stEdit:'+v.id,'Edit')+btn('stHistory:'+v.id,'Versions')+'</div></div>').join('')+'</div>'+
 favoriteMoments()+head('Shared editing memory',btn('stGlobal','Edit global notes','secondary'))+'<div class="banner"><p>'+h(w.globalNotes||'Only put lessons here that should guide every style. Keep episode facts in the campaign.')+'</p></div>'
}
function favoriteMoments(){
 const rows=[]
 const collect=(map,campaign)=>Object.entries(map).forEach(([key,marks])=>{
  for(const r of marks.filter(mark=>mark.favorite)){
   const label=w.sources.find(s=>s.id===key)?.name||'Missing source'
   rows.push('<div class="line"><span class="txt">'+h(r.name)+' · '+h(label)+' · '+h(db.campaigns[campaign]?.name||'Independent')+'</span><time>'+interval(r)+'</time>'+btn('go:finder/'+key+'/'+campaign+'/'+r.id,'View moment')+'</div>')
  }
 })
 collect(db.pins,'')
 camps().forEach(c=>collect(c.moments,c.id))
 return head('Favorite moments')+(rows.length?'<div class="ledger">'+rows.join('')+'</div>':empty('Star a saved moment in Clip Finder to keep it here.'))
}
function styleVersion(id,n){
 const v=styleLibrary.catalog.profiles[id][n-1]
 dialog(v.name+' · v'+n,'<p>'+v.ratio+' · '+v.fps+' fps · '+v.favorites.length+' favorites</p>'+Object.keys(styleFields).filter(k=>v[k]).map(k=>'<div><b>'+styleFields[k]+'</b><p>'+h(v[k])+'</p></div>').join('')+btn('stRestore:'+id+':'+n,'Use as base for a new version','secondary'))
}

function styleForm(id,v={}){
 stylePicks=new Set(v.favorites||[])
 const field=(k,label)=>'<label>'+label+'<textarea rows="2" maxlength="800" id="style_'+k+'">'+h(v[k])+'</textarea></label>'
 dialog(id?'Save a new style version':'New style workspace','<label>Style name<input id="styleName" maxlength="55" value="'+h(v.name)+'" placeholder="Documentary shorts"></label>'+
 '<div class="row"><label>Output shape<select id="styleRatio">'+['3:4','9:16','1:1','4:5','16:9'].map(r=>option(r,r,r===v.ratio)).join('')+'</select></label><label>Frame rate<select id="styleFPS">'+[60,30].map(r=>option(r,r+' fps',r===v.fps)).join('')+'</select></label></div>'+
 Object.entries(styleFields).map(([k,label])=>field(k,label)).join('')+
 '<div><b id="pickCount"></b><p>Favorites appear first in this style. Other assets stay available.</p></div><div class="row"><select id="styleKind">'+Object.entries(styleNames).map(([k,t])=>option(k,t,false)).join('')+'</select><input id="styleSearch" type="search" placeholder="Find an asset"></div><div id="styleItems"></div><div id="stylePicked"></div>'+
 '<p>Saving opens this workspace. Existing timelines retain their original version.</p>'+btn('stSave:'+(id||''),id?'Save new version':'Create workspace','primary'))
 dlg.classList.add('styleForm')
 const redraw=()=>{
  const term=$('#styleSearch').value.toLowerCase()
  $('#styleItems').innerHTML=styleLibrary.items.filter(i=>i.kind===$('#styleKind').value&&i.name.toLowerCase().includes(term)).map(i=>'<label><input type="checkbox" data-pick="'+h(i.id)+'" '+(stylePicks.has(i.id)?'checked':'')+'>'+h(i.name)+'</label>').join('')||'<small>No matching assets</small>'
  $('#pickCount').textContent='Favorite assets · '+stylePicks.size
  $('#stylePicked').innerHTML=[...stylePicks].map(id=>'<button data-remove="'+h(id)+'">'+h(styleLibrary.items.find(i=>i.id===id)?.name||id)+' ×</button>').join('')
 }
 $('#styleItems').onchange=e=>{
  const id=e.target.dataset.pick
  if(e.target.checked)stylePicks.add(id);else stylePicks.delete(id)
  redraw()
 }
 $('#stylePicked').onclick=e=>{stylePicks.delete(e.target.dataset.remove);redraw()}
 $('#styleSearch').oninput=redraw;$('#styleKind').onchange=redraw;redraw()
}
async function styleAct(k,id,j){
 const revision=w.styleRevision
 if(k==='stPick')return dialog('Switch workspace',w.styles.map(s=>btn('stUse:'+s.id,h(s.name)+' · v'+s.version,s.id===w.active.id?'primary':'secondary')).join('')+btn('go:styles','Style Lab · Workspaces')+btn('stNew','＋ New style'))
 if(k==='stUse'){
  await api('styleActivate',{style:id,revision})
  dlg.close();return go('home')
 }
 if(['stEdit','stNew','stHistory','stCopy'].includes(k)){
  styleLibrary=await api('styleLibrary')
  if(styleLibrary.catalog.revision!==revision)throw Error('Refresh the style list first.')
  const versions=styleLibrary.catalog.profiles[id]
  if(k==='stHistory')return dialog('Version history','<p>Open any saved version to inspect it. Restoring creates a new version.</p>'+[...versions].reverse().map(v=>btn('stVersion:'+id+':'+v.version,'v'+v.version+' · '+h(v.name)+' · '+v.ratio,'secondary')).join(''))
  if(k==='stCopy'){
   const p=w.projects.find(p=>p.id===id)
   return dialog('Make a style copy','<p>Duplicate the current cut and locks as an independent project. The selected profile guides future edits. The original stays unchanged.</p><select id="styleTarget">'+Object.entries(styleLibrary.catalog.profiles).map(([key,vs])=>[...vs].reverse().map(v=>option(key+':'+v.version,v.name+' · v'+v.version,key===p.style&&v.version===vs.length)).join('')).join('')+'</select>'+btn('stDuplicate:'+id,'Create copy','primary'))
  }
  return styleForm(id,versions?.at(-1))
 }
 if(k==='stDuplicate'){
  const [style,ver]=$('#styleTarget').value.split(':')
  const copy=await api('styleCopy',{style,version:+ver,id,rev:w.projects.find(p=>p.id===id).rev})
  await api('styleActivate',{style,revision})
  location.href=edit(copy.id);return
 }
 if(k==='stVersion')return styleVersion(id,+j)
 if(k==='stRestore')return styleForm(id,styleLibrary.catalog.profiles[id][+j-1])
 if(k==='stSave'){
  const profile={name:$('#styleName').value,ratio:$('#styleRatio').value,fps:+$('#styleFPS').value,favorites:[...stylePicks]}
  Object.keys(styleFields).forEach(key=>profile[key]=$('#style_'+key).value)
  await api('styleSave',{style:id,profile,revision})
  dlg.close();await refresh();notice('Style saved · current workspace updated');return
 }
 if(k==='stGlobal')return dialog('Global editing notes','<p>Included with every Director request. Avoid private story details.</p><textarea id="globalNotes" rows="7" maxlength="800">'+h(w.globalNotes)+'</textarea>'+btn('stSaveGlobal','Save notes','primary'))
 if(k==='stSaveGlobal'){await api('styleGlobal',{notes:$('#globalNotes').value,revision});dlg.close();return refresh()}
 if(k==='stNotes')return dialog('Campaign memory','<p>Source context, continuity and feedback for this campaign only.</p><textarea id="campaignNotes" rows="8" maxlength="2000">'+h(db.campaigns[cid].notes)+'</textarea>'+btn('stSaveNotes','Save notes','primary'))
 if(k==='stSaveNotes'){await api('campaignNotes',{campaign:cid,notes:$('#campaignNotes').value});dlg.close();return refresh()}
}
function campaignMemory(c,ps){
 const matches=w.exports.filter(e=>ps.some(p=>p.id===e.project))
 return head('Campaign memory',btn('stNotes','Edit notes','secondary'))+'<div class="banner"><p>'+h(c.notes||'Record episode context and lessons for this campaign.')+'</p></div>'+
 head('Saved moments')+('<div class="ledger">'+Object.entries(c.moments).flatMap(([src,rows])=>rows.map(r=>'<div class="line"><span class="txt">'+h(r.name)+' · '+h(w.sources.find(s=>s.id===src)?.name)+'</span><time>'+interval(r)+'</time>'+btn('go:finder/'+src+'/'+c.id+'/'+r.id,'View moment')+'</div>')).join('')+'</div>').replace('<div class="ledger"></div>',empty('Save a moment in Clip Finder to see it here.'))+
 head('Exports and feedback')+(matches.map(e=>'<div class="banner"><div class="row"><b class="grow">'+h(e.name)+'</b><span class="tag">'+(e.approved?'Approved':'Draft')+'</span>'+btn('memory:'+e.id,'Watch')+'</div><p>'+h(e.feedback)+'</p></div>').join('')||empty('Exports from these projects appear here.'))
}
function overlap(r){
 const other=w.projects.find(p=>p.campaign===cid&&p.source===source&&p.origin&&Math.min(p.origin[1],r.b)>Math.max(p.origin[0],r.a))
 return other?'<p class="overlap">Shares footage with '+h(other.name)+'</p>':''
}
