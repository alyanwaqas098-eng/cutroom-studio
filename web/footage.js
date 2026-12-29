'use strict'
const viewOnly=new URLSearchParams(location.search).get('view')==='1'
function slicePicture(s,a,b,fps){
 const offset=a-s[0],end=b-s[0]
 // Keep full ease curves as-is. A clipped curve has different tangents,
 // so sample just that part at output frames without negative key times.
 const clipped=new Set([offset,end])
 for(let i=0;i<s[4].length;i++){
  const p=s[4][i],q=s[4][i+1]
  if(p[0]>offset&&p[0]<end)clipped.add(p[0])
  if(!q||q[0]<=offset||p[0]>=end||(p[0]>=offset&&q[0]<=end))continue
  if(p.slice(1).every((v,j)=>v===q[j+1]))continue
  for(let f=Math.ceil(Math.max(offset,p[0]));f<Math.min(end,q[0]);f++)clipped.add(f)
 }
 let keys=[...clipped].sort((x,y)=>x-y).map(f=>[f-offset,...keyAt(s,f).slice(1)])
 if(keys.length===1||keys.every(k=>k.slice(1).every((v,j)=>v===keys[0][j+1]))){
  const p=keys[0].slice(1);keys=[[0,...p],[b-a,...p]]
 }
 return [a,b,s[2]+offset*fps*s[3]/60,s[3],keys]
}
function cutaway(sheet,info,f,a,b){
 if(!(a>=0&&b>a&&b<=info.seconds+.002))throw Error('Check the source in and out times.')
 const frames=Math.min(sheet.length-f,Math.floor((Math.min(b,info.seconds)-a)*60+.00001))
 if(frames<2)throw Error('Select at least two frames and move away from the end.')
 const end=f+frames
 if((sheet.hold&&end>sheet.hold[0])||sheet.split.some(s=>s[0]<end&&f<s[1]))throw Error('Choose a range outside the freeze or split view.')
 const draft=structuredClone(sheet),out=[],center=[info.w/2,info.h/2,Math.min(info.h,info.w*4/3)]
 let index=-1
 for(const shot of draft.shots){
  if(shot[1]<=f||shot[0]>=end){out.push(shot);continue}
  if(shot[0]<f)out.push(slicePicture(shot,shot[0],f,info.fps))
  if(index<0){
   index=out.length
   out.push([f,end,a*info.fps,1,[[0,...center],[frames,...center]]])
  }
  if(shot[1]>end)out.push(slicePicture(shot,end,shot[1],info.fps))
 }
 if(index<0)throw Error('No shot under playhead.')
 draft.shots=out
 return {draft,index}
}
async function openFootage(){
 pauseAll()
 const project=P,frame=F,shot=J.shots.find(s=>s[0]<=frame&&s[1]>frame)
 const position=shot[2]/P.info.fps+(frame-shot[0])*shot[3]/60
 const data=await call('footage',{source:P.source,at:position,style:P.style,campaign:P.campaign})
 if(project!==P)return
 const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
 dialog('Full footage · '+clock(data.info.seconds),'<div class="footageGrid"><div><video controls id="fbPlayer" src="asset?id='+P.source+'"></video><p>Source seconds · '+clock(position)+' at playhead</p><div class="row"><button id="fbIn">Set in</button><input type="number" step=".01" id="fbA" aria-label="In seconds"><button id="fbOut">Set out</button><input type="number" step=".01" id="fbB" aria-label="Out seconds"></div><p id="fbLength"></p><div class="row"><button id="fbPreview">Preview</button><button id="fbApply" class="accent">Insert flashback</button></div><p>Replaces picture at '+frameTime(frame)+'. Dialogue, captions and timeline length stay in place. Adjust framing in Inspector.</p></div><div><div class="row"><select id="fbType"><option>Earlier</option><option>Saved</option><option>Transcript</option><option>Scenes</option></select><input id="fbSearch" type="search" placeholder="Search footage"></div><div id="fbList"></div><a href="./#finder/'+P.source+'">'+(data.indexed?'Open Clip Finder':'Index the episode in Clip Finder')+' →</a></div></div>',true)
 dlg.classList.add('footage')
 const a=$('#fbA'),b=$('#fbB'),v=$('#fbPlayer'),list=$('#fbList'),type=$('#fbType')
 let stop=0,items=[]
 const update=()=>{$('#fbLength').textContent=(Math.max(0,Math.min((J.length-frame)/60,+b.value-Number(a.value)))).toFixed(2)+'s on timeline · limited to remaining frames'}
 function choose(r){
  v.pause();stop=0
  a.value=r.a.toFixed(3);b.value=Math.min(r.b,data.info.seconds).toFixed(3)
  v.currentTime=r.a;update()
 }
 type.value=data.earlier?.length?'Earlier':data.pins.length?'Saved':'Transcript'
 function rows(){
  const q=$('#fbSearch').value.toLowerCase()
  const lines=type.value==='Earlier'?data.earlier:type.value==='Saved'?data.pins:type.value==='Scenes'?data.cuts.map(t=>({a:t,b:t+2,name:'Scene change'})):data.rows
  items=(lines||[]).filter(r=>(r.text||r.name).toLowerCase().includes(q))
  list.innerHTML=items.map((r,i)=>'<button data-fb="'+i+'"><time>'+clock(r.a)+'</time><span>'+esc(r.text||r.name)+'</span></button>').join('')||'<p>No matches. Choose another tab or enter source times.</p>'
 }
 rows()
 const start=Math.max(0,position-2)
 choose(items[0]||{a:start,b:start+1.5})
 list.onclick=e=>{const el=e.target.closest('[data-fb]');if(el)choose(items[el.dataset.fb])}
 type.onchange=rows;$('#fbSearch').oninput=rows
 a.oninput=b.oninput=update
 $('#fbIn').onclick=()=>{a.value=v.currentTime.toFixed(3);update()}
 $('#fbOut').onclick=()=>{b.value=v.currentTime.toFixed(3);update()}
 v.ontimeupdate=()=>{if(stop&&v.currentTime>=stop){v.pause();stop=0}}
 $('#fbPreview').onclick=()=>{v.currentTime=+a.value;stop=+b.value;v.play().catch(fail)}
 $('#fbApply').onclick=async()=>{
  try{
   if(project!==P||frame!==F)throw Error('Project changed. Reopen Footage.')
   const {draft,index}=cutaway(J,P.info,frame,parseFloat(a.value),parseFloat(b.value))
   await commit(draft);select('shots',index,false);seek(frame);toast('Flashback saved · original sound preserved')
  }catch(e){fail(e)}
 }
}
