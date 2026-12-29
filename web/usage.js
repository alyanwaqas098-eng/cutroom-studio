// Account-wide readings. Never treat missing or reset windows as zero.
let meters=[]
async function loadMeters(){
 try {
  const res=await fetch('usage.json',{cache:'no-store'})
  if(!res.ok)throw Error()
  meters=(await res.json()).filter(row=>row.after).reverse()
 }catch{meters=[]}
 try{
  const runs=await api('aiRuns')
  meters.push(...runs.filter(row=>row.after&&row.project&&row.provider==='codex'))
  meters.sort((a,b)=>Date.parse(b.before.at)-Date.parse(a.before.at))
 }catch{}
}
function meterButton(p){
 const last=meters.find(row=>row.project===p.id)
 const x=last?.points.weekly
 return btn('usage:'+p.id,x==null?'Usage':'Weekly +'+x+' pt','plainlink')
}
function meterDetails(id){
 const p=w.projects.find(item=>item.id===id)
 const runs=meters.filter(r=>r.project===id)
 const line=(r,key,title)=>{
  const a=r.before[key],b=r.after[key],points=r.points[key]
  const diff=points!=null?'+'+points+' pts':!a||!b?'Unavailable':a.reset!==b.reset?'Window reset':'Incomparable'
  return '<div class="row"><span class="grow">'+title+'</span><span class="sub">'+h(a?a.used+'%':'—')+' → '+h(b?b.used+'%':'—')+'</span><span class="tag">'+h(diff)+'</span></div>'
 }
 const when=s=>new Date(s.at).toLocaleString()
 dialog('ChatGPT usage','<h3>'+h(p.name)+'</h3><p>Account-wide percentage used before and after each recorded edit. Other chats and delayed updates can affect the difference.</p>'+(runs.map(r=>'<div class="card pad stack"><h3>Revision '+h(r.revision)+(r.task?' · Director request':' · Recorded edit')+(r.export?' · Export '+h(r.export):'')+'</h3>'+line(r,'weekly','Weekly')+line(r,'fiveHour','Five-hour')+'<small>'+h(when(r.before))+' – '+h(when(r.after))+'</small></div>').join('')||empty('No recorded edits yet. Ask Codex to record the next edit using the Studio instructions.'))+'<p>Local playback and rendering do not request a model. Includes confirmed Director requests and recorded chat edits. Overlapping measurements are not additive. No background account monitoring.</p>')
}
