'use strict'
let aud={}
const metricsView=m=>'<div class="audMetrics">'+Object.entries(m||{}).map(([label,value])=>'<div><small>'+h(label)+'</small><b>'+Number(value).toLocaleString()+'</b></div>').join('')+'</div>'
async function audiencePage(n){
 const reports=await api('audList')
 if(seq!==n)return
 const key=location.hash.slice(1).split('/')[1],mem=w.exports.find(m=>m.id===key)
 if(!mem){
  const cards=w.exports.map(m=>{
   const row=reports[m.id]
   return '<article class="ytBox stack"><div class="row wrap"><h3 class="grow">'+h(m.name)+'</h3>'+btn('go:audience/'+m.id,row?'Review →':'Import data',row?'secondary':'primary')+'</div><p>'+h(m.date)+' · '+(m.length/60).toFixed(1)+' s · '+(row?h(row.label)+' · '+row.points+' retention points':'No measurements')+'</p>'+metricsView(row?.metrics)+'</article>'
  })
  body.innerHTML='<section class="yt"><small class="ytKicker">ANALYTICS</small><h1>Audience retention</h1><p>Connect a published Short to its exact export. Compare reporting periods with care. CSV files stay on this PC.</p><div class="stack ytReportList">'+(cards.join('')||empty('Export a cut to Memory first. Reports attach to that exact version.'))+'</div></section>'
  body.scrollTop=0;return
 }
 const r=await api('audRead',{memory:key})
 if(seq!==n)return
 aud={mem,r}
 body.innerHTML='<section class="yt"><div class="ytHeader">'+btn('go:audience','← Exports')+'<h2 class="grow">'+h(mem.name)+'</h2>'+btn('auImport','Import CSV','primary')+'</div><div class="ytSplit"><div class="ytBox stack"><video controls id="auPlayer" preload="metadata" src="memory?id='+key+'"></video><p>'+h(mem.date)+' · '+(mem.length/60).toFixed(2)+' seconds</p>'+(r.video?ytLink(r.video,0,'Published Short'):'')+'</div><div class="stack" id="auPanel"></div></div></section>'
 const panel=$('#auPanel')
 if(!r.label)panel.innerHTML='<div class="ytBox stack"><h2>Where did viewers leave?</h2><p>Bring a YouTube Studio summary or a timed retention curve for this export. Click any point to watch that exact moment. Cutroom will show edits near the biggest changes.</p>'+btn('auImport','Import measurements','secondary')+'</div>'
 else{
  panel.innerHTML='<div class="ytBox stack"><div class="row"><h3 class="grow">'+h(r.label)+'</h3>'+btn('auForget','Remove report')+'</div>'+metricsView(r.metrics)+(r.points?drawCurve(r,mem.length/60):'<p>Import a timed curve with the same label and link to add retention.</p>')+'</div>'+
   (r.points?'<div class="ytBox stack"><h3>Largest changes between samples</h3><p>Percentage points over each interval. Nearby edits may be unrelated. Values above 100% are preserved.</p>'+r.changes.map(d=>'<div class="ytBeat"><div><b class="'+(d.change>0?'auUp':'auDown')+'">'+(d.change>0?'+':'')+d.change.toFixed(2)+' pp</b> · '+d.start+'–'+d.at+'s<p>'+d.events.map(([a,k])=>a+'s '+h(k)).join(' · ')+'</p></div>'+btn('auJump:'+Math.max(0,d.start-.8),'Watch','secondary')+'</div>').join('')+'</div>':'')+
   '<div class="ytBox stack"><h3>Style lesson</h3><p>Only your approved note enters Director memory. Raw analytics stay here. Review or retire the note in the editor.</p><textarea id="auNote" rows="3" maxlength="440" placeholder="What should we try in the next edit?"></textarea>'+btn('auTeach','Approve lesson for this style','secondary')+'</div>'
  const svg=$('#auChart')
  if(svg){
   const focus=e=>{
    const rect=svg.getBoundingClientRect(),s=(e.clientX-rect.left)*mem.length/60/rect.width
    const [t,v]=r.points.reduce((a,b)=>Math.abs(a[0]-s)<Math.abs(b[0]-s)?a:b)
    $('#auCursor').setAttribute('x1',t*600/(mem.length/60));$('#auCursor').setAttribute('x2',t*600/(mem.length/60))
    $('#auReadout').textContent=t.toFixed(2)+'s · '+v.toFixed(2)+'%'
    return t
   }
   svg.onpointermove=focus;svg.onclick=e=>$('#auPlayer').currentTime=focus(e)
  }
 }
 body.scrollTop=0
}
function drawCurve(r,length){
 const peak=Math.max(100,...r.points.map(p=>p[1]))
 const coords=r.points.map(([s,v])=>(600*s/length).toFixed(2)+','+(180-160*v/peak).toFixed(2)).join(' ')
 return '<small>Retention · '+r.points.length+' samples · scale 0–'+peak+'%</small><svg id="auChart" viewBox="0 0 600 190" preserveAspectRatio="none"><path d="M0 20H600 M0 100H600 M0 180H600" stroke="#394156"/><polyline fill="none" stroke="#89afff" stroke-width="3" points="'+coords+'"/><line id="auCursor" x1="0" y1="0" x2="0" y2="180" stroke="#e8eeff"/></svg><div class="row"><small>0s</small><b class="grow" id="auReadout">Click the curve to seek</b><small>'+length.toFixed(1)+'s</small></div>'
}
async function audienceAction(k,id){
 const memory=aud.mem.id,r=aud.r
 if(k==='auJump'){$('#auPlayer').currentTime=+id;return $('#auPlayer').play()}
 if(k==='auImport')return dialog('Import YouTube analytics','<p>Use the original export with no added intro or trim. The label and link must match to combine a summary and a retention curve.</p><label>Published link · required for multi-video CSVs<input id="auUrl" value="'+(r.video?ytWatch(r.video):'')+'" placeholder="YouTube video or Shorts URL"></label><label>Report period<input id="auLabel" value="'+h(r.label||'')+'" maxlength="90" placeholder="First 7 days"></label><input type="file" accept=".csv,.tsv,.txt" id="auCsv"><textarea rows="4" id="auText" placeholder="Or paste CSV here"></textarea><details><summary>Accepted columns</summary><p>YouTube Studio summary with Video, Views, Likes or Average percentage viewed (%). For a curve use seconds,retention% or elapsedVideoTimeRatio,audienceWatchRatio. Keep ratios as fractions. Use one row per time.</p></details>'+(r.label?'<label class="row"><input id="auReplace" type="checkbox" style="width:auto">Replace previous report entirely</label>':'')+btn('auPreview','Preview import','primary'))
 if(k==='auPreview'){
  const f=$('#auCsv').files[0]
  const args={memory,url:$('#auUrl').value,label:$('#auLabel').value,text:f?await ytReadFile(f):$('#auText').value,replace:!!$('#auReplace')?.checked}
  const data=await api('audPreview',args)
  aud.pending={...args,confirm:data.confirm}
  return dialog('Review measurements','<b>'+h(aud.mem.name)+' · '+h(data.label)+'</b><p>'+(data.video?'Video '+h(data.video):'No published ID · verify the match manually')+'</p>'+metricsView(data.metrics)+(data.points?drawCurve(data,aud.mem.length/60).replace('Click the curve to seek','Preview'):'')+'<p>Saving updates this snapshot. Imported measurements do not change the edit.</p>'+btn('auSave','Save report','primary')+btn('auImport','Back'))
 }
 if(k==='auSave'){await api('audSave',aud.pending);aud.pending=null;dlg.close();return refresh()}
 if(k==='auTeach'){await api('audTeach',{memory,approve:true,text:$('#auNote').value});$('#auNote').value='';return notice('Saved to style feedback')}
 if(k==='auForget')return dialog('Remove this report?','<p>The export and any separately approved lessons stay in place.</p>'+btn('auDelete','Remove report','secondary'))
 if(k==='auDelete'){await api('audForget',{memory});dlg.close();return refresh()}
}
