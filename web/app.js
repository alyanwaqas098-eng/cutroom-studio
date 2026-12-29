'use strict'
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)]
const icons={
play:'M6 4L20 12 6 20Z',pause:'M6 4h4v16H6zM14 4h4v16h-4z',back:'M5 5v14M19 5L8 12l11 7z',next:'M19 5v14M5 5l11 7-11 7z',volume:'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14',mute:'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6',media:'M3 5h7l2 2h9v13H3zM8 2h6l2 2h4',effects:'M4 20l-1-3L15 5l4 4L7 21zM12 8l4 4M5 2v6M2 5h6M19 15v6m-3-3h6',text:'M4 7V4h16v3m-8-3v16m-4 0h8',audio:'M3 10v4M7 6v12M12 3v18M17 7v10M21 10v4',music:'M9 17V5l11-2v12M9 9l11-2M9 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 15a3 3 0 1 1-6 0 3 3 0 0 1 6 0',memory:'M4 6a10 10 0 1 1-1 10M3 2v6h6M12 7v6l3 2',pen:'M4 16L17 3l4 4L8 20H4zM14 6l4 4',code:'M7 7l-5 5 5 5m10-10 5 5-5 5m-3-14-4 18',upload:'M12 16V3M7 8l5-5 5 5M4 14v6h16v-6',undo:'M9 5L3 11l6 6M4 11h10q7 0 7 8',redo:'M15 5l6 6-6 6m5-6H10q-7 0-7 8',maximize:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',plus:'M5 12h14M12 5v14',minus:'M5 12h14',stars:'M10 3Q9 11 2 12q7 1 8 9 1-8 8-9-7-1-8-9zM19 2v6m-3-3h6',cut:'M8 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8 9l13 10M8 15L21 5',trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',unlock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0',search:'M16 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15 15l6 6',close:'M6 6l12 12M18 6L6 18',down:'M6 9l6 6 6-6',film:'M3 5h18v14H3zM7 5v14M17 5v14M3 10h4m-4 4h4m10-4h4m-4 4h4',help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3q-1 0-1 2M12 17h.1',check:'M4 12l6 6L20 6',camera:'M2 6h14v12H2zM16 10l6-3v10l-6-3'}
const icon=n=>n?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[n]+'"/></svg>':''
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
function btn(a,label='',ic='',cls='',tip=''){return '<button data-a="'+esc(a)+'" class="'+cls+'" title="'+esc(tip||label||a.split(':')[0])+'">'+icon(ic)+esc(label)+'</button>'}
const number=(id,label,v,step=.01)=>'<label>'+label+'<input type="number" id="'+id+'" value="'+Number(v.toFixed(4))+'" step="'+step+'"></label>'
const pick=(id,label,choices,val)=>'<label>'+label+'<select id="'+id+'">'+choices.map(([v,k])=>'<option value="'+esc(v)+'" '+(v==val?'selected':'')+'>'+esc(k)+'</option>').join('')+'</select></label>'
const frameTime=f=>[Math.floor(f/3600),Math.floor(f/60)%60,Math.floor(f)%60].map(v=>String(v).padStart(2,'0')).join(':')
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),num=id=>+$('#'+id).value, val=id=>$('#'+id).value
const video=$('#player'),still=$('#still'),dlg=$('#modal'),listen=$('#listen')
let livePreference=false,draftSheet=null
let P,J,F=0,db,byId,sel=['shots',1],tab='Effects',filter='All',side='inspect',A=null,B=null,stamp='',timer,wait,live,job,seen='',proposal,pending=false,afterPlay=false,first=true,busy=false,grab,importKind,query='',limit=75
const tabs=[['Media','media'],['Effects','effects'],['Captions','text'],['Sounds','audio'],['Music','music'],['Fonts','pen'],['Memory','memory']]
const kind={Media:'clip',Sounds:'sound',Music:'music',Fonts:'font'}
const nameOf=id=>byId[id]?.name||id
const labelOf={overlays:'Imported effect',shots:'Camera & crop',split:'Split reaction',captions:'Word reveal',shake:'Impact shake',tints:'Result flash',sounds:'Sound cue',wipes:'Scratch wipe',punch:'Camera push',finish:'Closing hold'}
function toast(s){const t=$('#toast');clearTimeout(timer);t.textContent=s;t.hidden=false;timer=setTimeout(()=>t.hidden=true,4200)}
function fail(e){let m=e.message||String(e);if(dlg.open){$('#error').textContent=m;$('#error').scrollIntoView({block:'nearest'})}else toast(m)}
function dialog(title,html,large=false){pauseAll();listen.pause();dlg.className=large?'large':'';dlg.innerHTML='<div class="heading"><h2>'+esc(title)+'</h2><span class="space"></span>'+btn('close','','close')+'</div><div class="group">'+html+'<p id="error" style="color:#ffa6a4"></p></div>';if(!dlg.open)dlg.showModal()}
dlg.onclose=()=>{if(!dlg.open)dlg.innerHTML=''}
async function call(op,args={},path='api',body=null){
 const res=await fetch(path,{method:'POST',headers:{'X-Cutroom':'1'},body:body||JSON.stringify({op,id:P?.id,rev:P?.rev,...args})})
 const r=await res.json();if(!res.ok)throw Error(r.error);return r
}
async function boot(){db=await call('bootstrap');byId=Object.fromEntries(db.items.map(x=>[x.id,x]))}
function pos(){
 updateRail()
 $('#position').innerHTML=frameTime(F)+' <em>/ '+frameTime(J.length)+'</em>'
 const head=$('.head');if(head)head.style.left=F/J.length*100+'%'
 if($('#currentFrame'))$('#currentFrame').textContent='Frame '+F
}
function imageFrame(){
 clearTimeout(wait);const url='frame?id='+P.id+'&f='+F+'&v='+P.key
 stamp=url;$('#waiting').hidden=false
 wait=setTimeout(async()=>{try{
 const r=await fetch(url);if(!r.ok)throw Error((await r.json()).error)
 const blob=await r.blob();if(stamp!==url)return
 if(still.src.startsWith('blob:'))URL.revokeObjectURL(still.src)
 still.src=URL.createObjectURL(blob);still.hidden=false
 }catch(e){fail(e)}finally{if(stamp===url)$('#waiting').hidden=true}},100)
}
function pauseAll(){StudioLive.stop();video.pause()}
async function playMaster(){
 try{await video.play()}catch(err){if(err.name!=='AbortError')throw err}
}
function showMode(){
 paintCode()
 const on=StudioLive.active
 $('#storyMode').setAttribute('aria-pressed',storyMode)
 $('#liveMode').setAttribute('aria-pressed',on&&!storyMode)
 $('#hqMode').setAttribute('aria-pressed',!on)
 $('#sourceMode').textContent=storyMode?'Story only':on?'Source preview':'Rendered'
 $('#hqMode').title=P.ready?'Review rendered output':'Build a full-quality preview of the saved edit'
 $('#rebuild').hidden=viewOnly||P.ready;$('#hqMode').disabled=viewOnly&&!P.ready
 $('#saved').classList.toggle('unsaved',!!draftSheet)
 $('#saved').textContent=draftSheet?'Preview only · Apply to save':'Saved locally'
}
function switchLive(){
 storyMode=false
 const resume=!video.paused
 livePreference=true
 StudioLive.update(P,draftSheet||J,true);showMode()
 if(resume)StudioLive.play().catch(fail)
}
function seek(f){
 F=clamp(Math.round(f),0,J.length-1);pauseAll()
 if(StudioLive.active)StudioLive.move(F)
 else if(P.ready)video.currentTime=(F+.05)/60
 else imageFrame()
 pos()
}
function load(p,f=F,reset=false){
 storyMode=false
 const same=P?.id===p.id,wasPlaying=same&&!video.paused
 const wasLive=same&&StudioLive.playing
 const changed=!same||P.key!==p.key||P.ready!==p.ready
 clearTimeout(trialTimer);trialEpoch++;draftSheet=null
 history.replaceState(null,'','index.html?id='+p.id+(viewOnly?'&view=1':''))
 if(!same||reset){livePreference=false;pauseAll()}
 const previous=P
 P=p;J=p.sheet;
 if(!same){
  const pair=JSON.parse(localStorage.getItem('output_'+P.id)||'null')||[p.output?.ratio||p.profile?.ratio||'3:4',p.output?.fps||p.profile?.fps||60]
  setOutput(...pair)
 }
 codeUpdate(previous);F=clamp(f,0,J.length-1)
 if(reset){A=B=null;sel=['shots',0];$('#zoom').value=1}
 if(sel[0]!=='finish'&&!J[sel[0]]?.[sel[1]])sel=['shots',0]
 if(changed){
  stamp='';clearTimeout(wait);video.pause();$('#waiting').hidden=true;still.hidden=true
  if(p.ready){video.src='video?id='+p.id+'&v='+p.key;video.currentTime=F/60}
  else{video.removeAttribute('src');video.load()}
 }
 StudioLive.update(p,J,!p.ready||livePreference||wasLive||wasPlaying&&changed)
 if(wasPlaying&&changed&&StudioLive.active)StudioLive.play().catch(fail)
 $('#project').innerHTML='<span class="cliplabel">'+esc(P.name)+'</span>'+icon('down')
 showMode()
 $('[data-a=undo]').disabled=!P.history;$('[data-a=redo]').disabled=!P.redo
 draw();inspector();if(tab==='Captions'||reset)panel()
}
async function commit(sheet,notes){if(pending)throw Error('Saving previous change');clearTimeout(trialTimer);trialEpoch++;pending=true;try{load(await call('commit',{sheet,notes}));if(dlg.open)dlg.close()}finally{pending=false}}
function clean(s){return s.split('|').map(line=>line.split(' ').map(x=>x.split(':').slice(2).join(':')).join(' ')).join('\n')}
function words(s,a,b,col,face){
 const lines=s.trim().split(/\n+/),n=s.trim().split(/\s+/).length;let i=0
 return lines.map(l=>l.trim().split(/\s+/).map(w=>(a+Math.min(.78*(b-a),.17*n)*i++/n).toFixed(4)+':'+col+'.'+face+':'+w.replaceAll('|','')).join(' ')).join('|')
}
function panel(){
 $('nav').innerHTML=tabs.map(([k,i])=>btn('tab:'+k,k,i,k===tab?'on':'')).join('')+'<div class="space"></div>'+btn('help','Help','help')
 $('#section').textContent=tab
 let add=$('#add');add.hidden=tab!=='Effects'&&!kind[tab]&&tab!=='Captions'&&tab!=='Memory'
 add.className='ghost small';add.dataset.a=tab==='Effects'?'importEffects':tab==='Memory'?'folder':tab==='Captions'?'addcap':'import'
 add.innerHTML=tab==='Memory'?icon('media')+'Folder':icon('plus')+(tab==='Captions'?'Add':'Import')
 $('#filters').innerHTML=tab==='Memory'?'<p>Every export stays here. Approved notes guide future Director edits.</p>':'<div class="search">'+icon('search')+'<input id="search" placeholder="Search '+tab.toLowerCase()+'" value="'+esc(query)+'"></div>'+(tab==='Effects'?'<div class="chips">'+['All','Imported','Result','Motion','Finish'].map(k=>btn('filter:'+k,k,'',k===filter?'on':'')).join('')+'</div>':'')
 if($('#search'))$('#search').oninput=e=>{query=e.target.value;limit=75;items()}
 items()
}
function star(id){return Number(!!P?.profile?.favorites.includes(id))}
function items(){
 const box=$('#items'),matches=s=>s.toLowerCase().includes(query.toLowerCase());let h=''
 if(tab==='Effects'){
  const imported=db.items.filter(x=>x.kind==='overlay'&&matches(x.name+' '+x.mode)&&['All','Imported'].includes(filter))
  h='<div class="tiles">'+imported.sort((a,b)=>star(b.id)-star(a.id)).map(overlayTile).join('')+db.presets.slice().sort((a,b)=>star(b[0])-star(a[0])).filter(z=>(z[2]===filter||filter==='All')&&matches(z.join(' '))).map(([id,name,cat,detail,t])=>'<div class="tile" data-hover="'+t+'" data-a="demo:'+id+'" title="Preview '+name+'"><div class="art"><img src="'+id+'.jpg">'+btn('fx:'+id,'','plus','','Add '+name+' here')+'</div><strong>'+(star(id)?'★ ':'')+name+'</strong><small>'+detail+'</small></div>').join('')+'</div>'
  if(h==='<div class="tiles"></div>')h=filter==='Imported'&&!query?'<div class="emptyFX"><p>Bring in flashes, textures or a finished shot from CapCut.</p>'+btn('importEffects','Import effects','upload','fill')+'</div>':''
 }else if(tab==='Memory'){
  h=db.mem.filter(m=>m.style===P.style).map(m=>'<div class="list"><div><b>'+esc(m.name)+'</b><small>'+esc(m.date)+' · '+(m.approved?'Approved':'Draft')+'</small></div>'+btn('memory:'+m.id,'','play','ghost','Review export')+'</div>').join('')
 }else if(tab==='Captions'){
  h=J.captions.map((c,i)=>matches(clean(c[4]))?'<div class="list '+(sel[0]==='captions'&&sel[1]===i?'active':'')+'" data-a="select:captions:'+i+'"><span class="time">'+(c[0]).toFixed(2)+'</span><div><b>'+esc(clean(c[4]))+'</b></div>'+btn('select:captions:'+i,'','pen')+'</div>':'').join('')
 }else{
  let data=db.items.filter(i=>i.kind===kind[tab]&&matches(i.name+' '+i.group))
  data.sort((a,b)=>star(b.id)-star(a.id)||Number(!a.id.includes('.'))-Number(!b.id.includes('.')))
  if(tab==='Media')h='<div class="mediaGrid">'+data.slice(0,limit).map(mediaCard).join('')+'</div>'+(limit<data.length?btn('more','Show more','','fill'):'')
  else h='<div class="label" style="padding:7px 0">'+data.length+' '+tab+'</div>'+data.slice(0,limit).map(it=>{
   let font=it.kind==='font',clip=it.kind==='clip'
   if(font&&!document.getElementById(it.id)){let st=document.createElement('style');st.id=it.id;st.textContent='@font-face{font-family:'+it.id+';src:url(asset?id='+it.id+')}';document.head.append(st)}
   if(font)return '<div class="fontRow"><div class="row"><span class="cliplabel">'+esc(it.name)+'</span><span class="space"></span>'+btn('usefont:'+it.id,'','plus','','Use typeface')+'</div><div style="font-family:'+it.id+'">Make it count</div></div>'
   if(!clip)return soundCard(it)
   return '<div class="list" title="'+esc(it.name)+'">'+(font?'<span style="font:22px '+it.id+'">Aa</span>':btn((clip?'clip:':'listen:')+it.id,'','play','ghost','Preview'))+'<div><b>'+esc(it.name)+'</b><small>'+esc(it.group)+'</small></div>'+btn((font?'usefont:':clip?'new:':'sound:')+it.id,'','plus','','Use '+it.kind)+'</div>'
  }).join('')+(limit<data.length?btn('more','Show more','','fill'):'')
 }
 box.innerHTML=(tab==='Effects'?creativeTab():tab==='Sounds'?btn('crAudio','Generate audio','stars','fill'):'')+(h||'<p>No matches.</p>')
 listenUI()
 for(const tile of $$('.tile')){
  tile.onmouseenter=()=>{if(!tile.dataset.fx)return;let v=document.createElement('video');v.muted=true;v.playsInline=true;v.loop=!!tile.dataset.fx;v.src='fxdemo?id='+tile.dataset.fx;tile.querySelector('.art').append(v);v.play().catch(()=>{});v.ontimeupdate=()=>{if(!tile.dataset.fx&&v.currentTime>+tile.dataset.hover+1.05)v.currentTime=+tile.dataset.hover}}
  tile.onmouseleave=()=>{const v=tile.querySelector('video');if(v){v.pause();v.removeAttribute('src');v.load();v.remove()}}
 }
}
function start(e,k){return k==='wipes'||k==='finish'?e:k==='sounds'||k==='captions'?Math.round(e[0]*60):e[0]}
function stop(e,k){const a=start(e,k);return k==='tints'?a+e[2]:k==='shake'?a+16:k==='wipes'?a+28:k==='sounds'?a+Math.round((e[4]-e[2])*60):k==='finish'?J.length:k==='captions'?Math.round(e[1]*60):e[1]}
function width(a,b){return 'left:'+a/J.length*100+'%;width:'+Math.max(.24,(b-a)/J.length*100)+'%'}
function draw(){
 const tracks=$('#tracks');tracks.style.width=num('zoom')*100+'%'
 let step=[.25,.5,1,2,3,5,10,15,30,60,120,300].find(s=>s*60/J.length*tracks.clientWidth>63)||600
 let html='<div id="ruler">'
 for(let t=0;t<J.length/60;t+=step)html+='<span style="left:'+t*6000/J.length+'%">'+(t%1?t+'s':frameTime(t*60).slice(0,5))+'</span>'
 html+='</div>'
 const layers=!!J.overlays?.length
 $('#timeline').classList.toggle('hasLayers',layers)
 $('#tracknames').innerHTML='<div></div>'+[['film','Video'],['text','Captions'],['effects','Effects'],...(layers?[['stars','Overlays']]:[]),['audio','Audio']].map(([i,l])=>'<div>'+icon(i)+l+'</div>').join('')
 for(let keys of [['shots'],['captions'],['split','punch','finish','wipes','shake','tints'],...(layers?[['overlays']]:[]),['sounds']]){
  let film=keys[0]==='shots'
  html+='<div class="lane '+(film?'film':'')+'" '+(film&&P.strip?'style="background-image:url(strip?id='+P.id+'&v='+P.key+')"':'')+'>'+(keys[0]==='sounds'?'<canvas width="2300" height="75"></canvas>':'')
  for(let k of keys)(k==='finish'?(J.finish<J.length?[J.finish]:[]):J[k]||[]).forEach((e,i)=>{
   let a=start(e,k),b=stop(e,k),cl=film?'shot':k==='tints'?'fx '+e[1]:k==='wipes'?'fx wipe':k==='captions'?'':k==='sounds'?'sfx':'fx'
   let title=k==='overlays'?nameOf(e[2]):k==='captions'?clean(e[4]):k==='sounds'?nameOf(e[1]):k==='tints'?e[1]+' flash':labelOf[k]
   html+='<div class="block '+cl+(sel[0]===k&&sel[1]===i?' selected':'')+'" data-k="'+k+'" data-idx="'+i+'" style="'+width(a,b)+';min-width:'+(film?1:7)+'px" title="'+esc(title)+' · '+frameTime(a)+'">'+(!film&&((b-a)*tracks.clientWidth/J.length>36)?'<span class="cliplabel">'+esc(title)+'</span>':'')+'</div>'
  })
  if(keys[0]==='split')html+=comboBlocks()
  html+='</div>'
 }
 html+=P.locks.map(l=>'<div class="lockmask" style="'+width(l.a,l.b)+'">'+icon('lock')+'</div>').join('')
 if(A!==null||B!==null)html+='<div class="range" style="'+width(A??0,B??J.length)+'"></div>'
 tracks.innerHTML=html+'<div class="head"></div>';pos()
 let ctx=$('#tracks canvas').getContext('2d');ctx.fillStyle='#469fc7'
 P.wave.forEach((v,i)=>{let h=Math.max(1,.7*v);ctx.fillRect(i*2300/1300,(75-h)/2,1.2,h)})
 $('#rangeInfo').textContent=(A!==null||B!==null)?frameTime(A??0)+' – '+frameTime(B??J.length):P.locks.length?P.locks.length+' ranges locked':''
}
const colors=[['w','White'],['y','Gold'],['b','Cyan'],['r','Red'],['p','Pink'],['g','Lime'],['c','Ivory'],['o','Orange']]
const fonts=[['main','Spartan'],['i','Italic'],['serif','Serif'],['script','Script'],['wide','Wide'],['race','Racing'],['hit','Reaction'],['strong','Strong'],['tremor','Tremor'],['note','Handwritten']]
const stepRange=(id,label,v,min,max,step=1)=>'<label><div class="row">'+label+'<span class="space"></span><output>'+v+'</output></div><input type="range" id="'+id+'" value="'+v+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>'
function lockList(){return '<hr><div class="row"><h3>Protected ranges</h3><span class="space"></span>'+btn('lock','Lock','lock','small')+'</div>'+P.locks.map((l,i)=>'<div class="list"><div><b>'+esc(l.layer)+' · '+(l.a/60).toFixed(2)+' – '+(l.b/60).toFixed(2)+'s</b></div>'+btn('unlock:'+i,'','unlock','','Unlock range')+'</div>').join('')+(!P.locks.length?'<p>Mark In and Out to protect an approved section.</p>':'')}
function inspector(){
 cancelTrial()
 const props=$('#props');props.scrollTop=0;$$('.tabs button').forEach(el=>el.classList.toggle('active',el.dataset.a===side))
 if(side==='director'){
  props.innerHTML='<div class="group">'+creativeTab()+storySummary()+(P.hasDraft?btn('brResume','Resume saved draft','play','fill'):'')+btn('brOpen','Brain & assets'+(P.assetNeeds?.length?' · '+P.assetNeeds.length:''),'stars','fill')+'<h3>Local first cut</h3><p>Scan the source for speech, faces and cuts. Review the new timeline before replacing your edits.</p>'+btn('scan','Analyze clip','film','fill')+'<hr><div class="row"><h3>AI Director</h3><span class="space"></span>'+btn('goAI','AI Center','','ghost')+'</div><textarea id="brief" rows="4" placeholder="Keep the hook. Slow the zoom after 8 seconds."></textarea><label class="cxCheck"><input type="checkbox" id="onlyRange" style="width:auto"> Only revise marked In / Out</label><p>Review the provider, allowance and shared material before sending.</p>'+btn('astra','Review AI task','stars','accent')+btn('projectStyle',P.profile.name+' · v'+P.profile.version,'pen','fill')+btn('handoff','Project handoff','code','fill')+btn('copy','Copy context for this chat','code','fill')+'<p>'+esc(P.notes)+'</p></div>'+lockList();return
 }
 let [k,i]=sel,e=k==='finish'?J.finish:J[k]?.[i];if(e==null)return
 let s=start(e,k),t=stop(e,k),fields='',title=labelOf[k]
 if(k==='shots'){
  let opts=e[4].map((q,id)=>[id,'Frame '+(s+q[0])+'  ·  '+((s+q[0])/60).toFixed(2)+'s'])
  let best=opts.reduce((n,_,r)=>Math.abs(e[4][r][0]+s-F)<Math.abs(e[4][n][0]+s-F)?r:n,0)
  fields='<div class="row">'+icon('camera')+'<span>Keyframes</span><span class="space"></span>'+btn('key','Add here','plus','small')+'</div>'+'<div id="cameraBar"></div>'+pick('key','Selected point',opts,best)+'<div id="coords" class="group"></div><div class="fields">'+number('sourceF','Source frame',e[2],1)+number('speed','Picture speed',e[3],.01)+'</div><p>Source frame and speed affect the picture only.</p>'
 }else if(k==='captions'){
  fields='<textarea id="caption" rows="2">'+esc(clean(e[4]))+'</textarea><div class="fields">'+number('t0','Start · s',e[0])+number('t1','End · s',e[1])+pick('font','Typeface',[['keep','Original mix'],...fonts,...db.items.filter(it=>it.kind==='font').map(it=>[it.id,it.name])],'keep')+pick('color','Color',[['keep','Original mix'],...colors],'keep')+'</div>'+stepRange('size','Type size',e[3],12,84)+stepRange('y','Vertical position · %',+(e[2]*100).toFixed(2),6,94,.1)+'<p>Editing the text retimes this phrase. Use Live Code → Edit for individual words.</p>'
 }else if(k==='sounds'){
  fields='<h3>'+esc(nameOf(e[1]))+'</h3>'+btn('listen:'+e[1],'Audition source','play','fill')+number('t0','Cue time · s',e[0],.001)+stepRange('db','Peak · dB',e[3],-60,0,.1)+'<div class="fields">'+number('offset','Lead-in · s',e[2],.001)+number('duration','Length · s',e[4],.01)+'</div>'
 }else{
  fields=number('t0','Start frame',s,1)
  if(k==='overlays'){
   const it=byId[e[2]]
   fields='<strong class="cliplabel">'+esc(nameOf(e[2]))+'</strong><div class="fields">'+fields+number('duration','Frames',t-s,1)+'</div>'+
    (it?.still?'':number('offset','Skip source frames',e[5],1))+pick('blend','Blend',blends,e[3])+stepRange('opacity','Opacity · %',e[4],0,100)+
    '<p>'+(it?.still?'Still image':it?.frames+' source frames')+' · '+(it?.fit==='fill'?'Fill':'Fit')+' · Under captions</p>'
  }
  if(k==='shake')fields+=stepRange('amp','Strength',e[1],0,40)
  if(k==='tints')fields+=pick('color','Result',[['green','Correct'],['red','Miss']],e[1])+number('duration','Frames',e[2],1)
  if(k==='punch')fields+=number('t1','End frame',e[1],1)+stepRange('amp','Zoom',e[2],1,2.5,.01)
  if(k==='split')fields+=number('t1','End frame',e[1],1)+'<div class="fields">'+['Top X','Top Y','Top height','Bottom X','Bottom Y','Bottom height'].map((l,n)=>number('split'+n,l,e[n+2],1)).join('')+'</div>'
  if(k==='finish')fields+=pick('icon','End graphic',[[1,'Skull and crossbones'],[0,'Off']],+J.skull)
  if(['wipes','finish','tints'].includes(k))fields+='<p>Move or remove linked sound cues separately on Audio.</p>'
 }
 props.innerHTML='<div class="group"><div class="row"><h3>'+title+'</h3><span class="space"></span><span class="label">#'+(i+1)+'</span></div><div class="row time muted">'+frameTime(s)+' &nbsp;→&nbsp; '+frameTime(t)+'<span class="space"></span>'+btn('go','Go to','','small')+'</div>'+fields+'<div class="row">'+btn('apply','Apply changes','check','accent')+btn('revert','','undo','ghost','Revert preview')+btn('entry','JSON','code','ghost')+'</div></div>'+lockList()
 if(k==='shots'){
  let coords=()=>{const [df,x,y,h]=e[4][num('key')];$('#coords').innerHTML='<div class="fields">'+number('x','Center X',x,1)+number('y','Center Y',y,1)+'</div>'+stepRange('height','Crop height',h,Math.min(90,h),Math.max(h,Math.min(P.info.h,P.info.w*4/3)))}
  coords();cameraBar(e);$('#key').onchange=()=>{coords();cameraBar(e);seek(Math.min(e[1]-1,s+e[4][num('key')][0]))}
 }
}
function moved(e,k,delta){
 if(k==='wipes'||k==='finish')return e+delta
 if(k==='sounds')e[0]+=delta/60
 else if(k==='captions'){
  e[0]+=delta/60;e[1]+=delta/60
  e[4]=e[4].replace(/([0-9.]+):(?=[a-z])/g,(_,t)=>(+t+delta/60).toFixed(5)+':')
 }else{e[0]+=delta;if(['split','punch','overlays'].includes(k))e[1]+=delta}
 return e
}
function editSheet(){
 let j=structuredClone(J),[k,i]=sel,e=k==='finish'?j.finish:j[k][i]
 if(k==='shots'){
  const pt=e[4][num('key')];pt.splice(1,3,num('x'),num('y'),num('height'));e[2]=num('sourceF');e[3]=num('speed')
 }else if(k==='captions'){
  const a=num('t0'),b=num('t1'),font=val('font'),col=val('color')
  let line=val('caption').trim()
  if(!line)throw Error('Enter caption text')
  if(line!==clean(e[4]))line=words(line,a,b,col==='keep'?'w':col,font==='keep'?'main':font)
  else line=e[4].split('|').map(l=>l.split(' ').map(tok=>{
   let [t,c,...word]=tok.split(':'),[color,face]=c.split('.')
   return (a+(+t-e[0])*(b-a)/(e[1]-e[0])).toFixed(5)+':'+(col==='keep'?color:col)+'.'+(font==='keep'?face||'main':font)+':'+word.join(':')
  }).join(' ')).join('|')
  j[k][i]=[a,b,num('y')/100,num('size'),line]
 }else if(k==='sounds')j[k][i]=[num('t0'),e[1],num('offset'),num('db'),num('duration')]
 else if(k==='overlays')j[k][i]=[num('t0'),num('t0')+num('duration'),e[2],val('blend'),num('opacity'),$('#offset')?num('offset'):0]
 else if(k==='tints')j[k][i]=[num('t0'),val('color'),num('duration')]
 else if(k==='shake')j[k][i]=[num('t0'),num('amp')]
 else if(k==='wipes')j[k][i]=num('t0')
 else if(k==='punch')j[k][i]=[num('t0'),num('t1'),num('amp')]
 else if(k==='split')j[k][i]=[num('t0'),num('t1'),...Array.from({length:6},(_,n)=>num('split'+n))]
 else if(k==='finish'){j.finish=num('t0');j.skull=!!num('icon')}
 return j
}
function keyAt(shot,f){
 let keys=shot[4],a=keys[0],b
 for(b of keys){if(b[0]>=f)break;a=b}
 let m=clamp((f-a[0])/(b[0]-a[0]||1),0,1);m=m*m*(3-2*m)
 return [f,...a.slice(1).map((v,i)=>v+(b[i+1]-v)*m)]
}
async function editShot(cut){
 const j=structuredClone(J),i=j.shots.findIndex(r=>r[0]<=F&&r[1]>F),s=j.shots[i],f=F-s[0],key=keyAt(s,f)
 sel=['shots',i]
 if(cut){
  if(f<1)throw Error('Choose a point within the shot')
  const after=s[4].filter(q=>q[0]>f).map(q=>[q[0]-f,...q.slice(1)])
  j.shots.splice(i,1,[s[0],F,s[2],s[3],[...s[4].filter(q=>q[0]<f),key]],[F,s[1],s[2]+f*P.info.fps*s[3]/60,s[3],[[0,...key.slice(1)],...after]])
  sel=['shots',i+1]
 }else{
  if(s[4].some(r=>r[0]===f))throw Error('This frame already has a key')
  s[4].push(key);s[4].sort((a,b)=>a[0]-b[0])
 }
 await commit(j)
}
function select(k,i,go=true){
 sel=[k,i];side='inspect'
 if(go)seek(k==='captions'?Math.min(Math.floor(J[k][i][1]*60)-6,Math.floor((J[k][i][0]*.25+J[k][i][1]*.75)*60)):start(k==='finish'?J.finish:J[k][i],k))
 draw();inspector();if(tab==='Captions')items()
}
async function go(op,extra={}){
 if(busy)throw Error('An operation is already running.')
 pauseAll();listen.pause();dlg.close()
 const result=await call(op,extra);job=result.job;busy=true;live=null
}
async function tick(){
 let s=await (await fetch('status')).json()
 if(s.busy){
  busy=true;job=s.job;$('#progress').hidden=false
  const pr=Math.round(s.progress*100)
  $('#progress').innerHTML='<b style="width:'+pr+'%"></b><div class="row">'+esc(s.paused?'Paused':s.stage)+' · '+pr+'%<span class="space"></span>'+(['export','preview'].includes(s.op)?btn('pause','',s.paused?'play':'pause'):'')+btn('stop','Stop','','ghost')+'</div>'
  if(s.id===P.id&&s.still!=null&&live!==s.still&&!StudioLive.playing){
   live=s.still;still.src='live?f='+live+'&j='+s.job;still.hidden=false;$('#waiting').hidden=true;F=live;pos()
  }
 }else if(busy&&s.job===job){
  busy=false;$('#progress').hidden=true;stamp='';still.hidden=true
  if(s.id===P.id){
   const f=beforeBuild??F
   if(s.op==='preview'&&!s.error&&s.result==='Preview ready')livePreference=false
   load(await call('read'),f);seek(f)
  }
  if(s.error)toast(s.error)
  else if(s.proposal){
   if(s.id===P.id&&s.rev===P.rev)reviewBrainDraft(s)
  }else if(s.memory){await boot();showMemory(s.memory);if(tab==='Memory')panel()}
  else{toast(s.result);if(afterPlay&&P.ready&&!StudioLive.active)playMaster().catch(fail)}
  afterPlay=false;beforeBuild=null
 }else if(!pending&&!grab&&!dlg.open&&P&&!draftSheet&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){
  const current=P
  const rev=await (await fetch('version?id='+current.id)).json()
  if(rev!==current.rev&&current===P&&!pending&&!draftSheet){
   const next=await call('read',{id:current.id})
   if(current===P&&!pending&&!draftSheet){load(next);toast('Timeline updated')}
  }
 }
}
let beforeBuild=null
async function poll(){try{await tick()}catch(e){$('#saved').textContent='Connection interrupted'}setTimeout(poll,busy?450:950)}
function showMemory(id){
 let m=db.mem.find(x=>x.id===id)
 dialog(m.name,exportReport(m)+'<video controls src="memory?id='+id+'"></video><label>What should future edits remember?<textarea id="feedback">'+esc(m.feedback)+'</textarea></label><div class="row"><input type="checkbox" id="approved" '+(m.approved?'checked':'')+'> Use as an approved reference</div><div class="row wrap">'+btn('feedback:'+id,'Save notes','check','accent')+btn('restore:'+id,'Edit a copy','pen','ghost')+btn('folder:'+id,'Folder','media','ghost')+'</div>')
}
const blends=[['screen','Screen · remove black'],['normal','Normal · alpha or full shot'],['multiply','Multiply · remove white'],['green','Key out green']]
const blendName={normal:'Normal',screen:'Screen',multiply:'Multiply',green:'Green key'}
const clipTypes='.mp4,.mov,.m4v,.mkv,.webm'
let working=false
async function task(message,fn){
 if(working)return
 working=true
 const el=$('#error')
 if(el){el.className='waitNote';el.textContent=message}
 dlg.setAttribute('aria-busy','true')
 const buttons=[...dlg.querySelectorAll('button,input,select')]
 buttons.forEach(b=>b.disabled=true)
 try{return await fn()}finally{
  working=false;dlg.removeAttribute('aria-busy')
  buttons.forEach(b=>b.disabled=false)
  if(el){el.className='';el.textContent=''}
 }
}
dlg.oncancel=e=>{if(working)e.preventDefault()}
function filesButton(label,formats,multiple=false){
 return '<label class="filePick">'+icon('upload')+'<strong>'+label+'</strong><small>or drop '+(multiple?'files':'a clip')+' here</small><input type="file" id="pickFile" accept="'+formats+'" '+(multiple?'multiple':'')+'></label>'
}
function newProject(id=''){
 const clips=db.items.filter(x=>x.kind==='clip')
 dialog('New project',filesButton('Choose a video from this PC',clipTypes)+
  pick('clipChoice','Or use a clip from Media',[['','Select a clip…'],...clips.map(it=>[it.id,it.name])],id)+
  '<video id="sourceCheck" hidden controls muted playsinline preload="metadata"></video>'+
  '<label>Project name<input id="newname" maxlength="70" placeholder="Give your edit a name"></label>'+
  '<div class="row end">'+btn('close','Cancel','','ghost')+btn('create','Create project','plus','accent')+'</div>')
 const choice=$('#clipChoice'),title=$('#newname'),player=$('#sourceCheck')
 const setSource=()=>{
  const key=choice.value,auto=key?nameOf(key).replace(/^\d+_/,'').replaceAll('_',' '):''
  if(!title.value.trim()||title.value===title.dataset.suggest)title.value=auto.slice(0,70)
  title.dataset.suggest=auto.slice(0,70)
  player.hidden=!key
  if(key)player.src='asset?id='+key
  else player.removeAttribute('src')
  $('[data-a=create]').disabled=!key
 }
 choice.onchange=setSource;setSource()
 title.onkeydown=e=>{if(e.key==='Enter'&&choice.value&&!working)act('create').catch(fail)}
 $('#pickFile').onchange=e=>{importProject([...e.target.files]).catch(fail);e.target.value=''}
}
async function importProject(files){
 if(files.length!==1||!/\.(mp4|mov|m4v|mkv|webm)$/i.test(files[0].name))throw Error('Choose one MP4, MOV, M4V, MKV or WebM video.')
 const title=val('newname'),custom=title!==$('#newname').dataset.suggest
 await task('Importing video and checking playback…',async()=>{
  const it=await importOne(files[0],'clip')
  newProject(it.id)
  const cleanName=files[0].name.replace(/\.[^.]+$/,'').replaceAll('_',' ').slice(0,70)
  $('#newname').value=custom&&title.trim()?title:cleanName
  $('#newname').dataset.suggest=cleanName
  $('#newname').select()
 })
}
async function importOne(file,type,params=''){
 const it=await call('import',{},'import?kind='+type+'&name='+encodeURIComponent(file.name)+params,file)
 db.items=[it,...db.items.filter(x=>x.id!==it.id)];byId[it.id]=it
 return it
}
function chooseEffect(){
 dialog('Import effects','<p>Export a short overlay from CapCut. For a shake, zoom or distortion, export the affected shot and use Normal.</p>'+
  pick('importBlend','Blend on the timeline',blends,'screen')+
  pick('importFit','Framing',[['fill','Fill 3:4 · center crop'],['fit','Fit · keep the whole frame']],'fill')+
  filesButton('Choose effects',clipTypes+',.png',true)+
  '<p>MP4, MOV, WebM, MKV, M4V or PNG · up to 30 seconds each. Visuals only. Your project audio stays in place.</p>')
 $('#pickFile').onchange=e=>{importEffects([...e.target.files]).catch(fail);e.target.value=''}
}
async function importEffects(files){
 if(!files.length)return
 const params='&mode='+val('importBlend')+'&fit='+val('importFit')
 await task('Preparing effects…',async()=>{
  const ok=[],errors=[]
  for(const [i,file] of files.entries()){
   $('#error').textContent='Processing '+(i+1)+' of '+files.length+' · '+file.name
   try{ok.push(await importOne(file,'overlay',params))}catch(e){errors.push(file.name+' — '+e.message)}
  }
  if(ok.length){filter='Imported';query='';tab='Effects';panel();$('#items').scrollTop=0}
  if(errors.length)return dialog('Import results','<p>'+ok.length+' ready in Effects → Imported</p>'+errors.map(x=>'<p>'+esc(x)+'</p>').join('')+btn('close','Done','','accent'))
  if(ok.length===1)return showEffect(ok[0].id)
  dlg.close();toast(ok.length+' effects ready in Imported')
 })
}
function showEffect(id){
 const item=byId[id],frames=Math.min(item.still?90:item.frames,J.length-F)
 dialog(item.name,'<video class="effectDemo" muted autoplay loop playsinline controls src="fxdemo?id='+id+'"></video><p>Source preview · '+(item.still?'PNG':item.frames+' frames')+' · '+(item.fit==='fill'?'Fill':'Fit')+' · Silent</p>'+
 pick('layerBlend','Blend',blends,item.mode)+stepRange('layerOpacity','Opacity · %',100,0,100)+
 '<p>Places '+frames+' frames under the captions. Adjust timing in Inspector.</p>'+btn('insertOverlay:'+id,'Add at '+frameTime(F),'plus','accent'))
}
async function insertOverlay(id){
 const it=byId[id],j=structuredClone(J),a=F,b=Math.min(J.length,a+(it.still?90:it.frames))
 j.overlays??=[]
 j.overlays.push([a,b,id,$('#layerBlend')?.value??it.mode,Number($('#layerOpacity')?.value??100),0])
 const index=j.overlays.length-1
 await commit(j)
 select('overlays',index,false);seek(a)
}
function overlayTile(it){
 return '<div class="tile" data-fx="'+it.id+'" data-a="showEffect:'+it.id+'" title="'+esc(it.name)+'"><div class="art"><img loading="lazy" src="fxposter?id='+it.id+'">'+btn('insertOverlay:'+it.id,'','plus','','Add '+it.name+' here')+'</div><strong>'+esc(it.name)+'</strong><small>'+blendName[it.mode]+' · '+(it.still?'PNG':(it.frames/60).toFixed(2)+'s')+'</small></div>'
}

async function upload(files){
 for(const file of files){
  const type=/\.(ttf|otf)$/i.test(file.name)?'font':/\.(wav|mp3|flac|ogg|m4a)$/i.test(file.name)?tab==='Music'?'music':'sound':'clip'
  toast('Importing '+file.name)
  const it=await importOne(file,type)
  tab=Object.keys(kind).find(s=>kind[s]===type)
  query='';panel()
  if(files.length===1&&type==='clip')return act('new:'+it.id)
 }
 toast('Imported into this library')
}
let reviewedTask=null
async function act(command){
 const [a,id,n]=command.split(':')
 if(a==='home'||a==='goAI'){
  if(pending||working||draftSheet)throw Error('Finish or revert the current edit before leaving.')
  pauseAll();location.href=a==='goAI'?'./#ai':'./';return
 }
 if(!P||working)return
 if(a==='editProject'){location.href='index.html?id='+P.id;return}
 if(viewOnly&&!['play','prev','next','mute','liveMode','close'].includes(a)&&!(a==='hqMode'&&P.ready))return
 if(/^br[A-Z]/.test(a))return a==='brPreview'?brainAction(a,id):task(a==='brImport'?'Importing your file...':'Opening...',()=>brainAction(a,id))
 if(/^cr[A-Z]/.test(a))return creativeAct(a,id)
 if(storyMode&&!['play','prev','next','mute','wide','close'].includes(a))toggleStory(false)
 if(a==='liveCode')return toggleCode()
 if(a==='projectStyle'){
  const v=P.profile
  const missing=v.favorites.filter(id=>!byId[id]&&!db.presets.some(row=>row[0]===id))
  const checks=[byId[P.source]?'Source linked':'Missing source',P.info.audio?'Source audio present':'No source audio',missing.length?missing.length+' unavailable favorites':'Favorite assets available']
  if(v.ratio!=='3:4')checks.push('Output is padded to '+v.ratio+'. Check framing.')
  return dialog(v.name+' · v'+v.version,'<p>'+esc(checks.join(' · '))+'</p><p>'+esc(v.story)+'</p><p>'+esc([v.camera,v.captions,v.effects,v.sound,v.avoid,v.lessons].filter(Boolean).join(' '))+'</p><label>For this project only<textarea id="styleException" maxlength="800" rows="4">'+esc(P.styleOverride||'')+'</textarea></label><p>These directions guide future Director requests. No timeline changes.</p>'+btn('styleNote:'+P.id+':'+P.rev,'Save directions','check','accent'))
 }
 if(a==='styleNote'){
  if(pending||draftSheet||busy||P.id!==id||P.rev!==Number(n))throw Error('Refresh and finish any draft before saving.')
  load(await call('styleOverride',{notes:val('styleException')}));dlg.close();return
 }
 if(a==='handoff'){
  const id=P.id,r=await call('resume')
  if(P.id!==id||r.rev!==P.rev)throw Error('Refresh the project first.')
  const j=r.lastJob,q=r.progress||{}
  const job=j?(j.operation||'Job')+' · '+(r.running?'running':j.state)+(j.revision?' · revision '+j.revision:''):'No job recorded'
  const fields=[['task','Current task'],['done','Completed'],['next','Continue with'],['concern','Check before continuing']]
  dialog('Project handoff','<p>Saved cut · revision '+r.rev+'<br>'+esc(job)+'</p>'+
   (q.revision?'<p>Notes from revision '+q.revision+'</p>':'')+
   fields.map(([key,label])=>'<label>'+label+'<textarea rows="2" maxlength="360" id="note_'+key+'">'+esc(q[key]||'')+'</textarea></label>').join('')+
   '<p>Saved locally. No AI request. Reopen this project to continue manually.</p>'+btn('saveHandoff:'+id+':'+r.rev,'Save handoff','check','accent'))
  return
 }
 if(a==='saveHandoff'){
  if(command!=='saveHandoff:'+P.id+':'+P.rev)throw Error('Project changed. Reopen the handoff.')
  if(pending||draftSheet||busy)throw Error('Finish the current edit or job first.')
  const progress=Object.fromEntries(['task','done','next','concern'].map(k=>[k,val('note_'+k)]))
  const saved=await call('checkpoint',{progress})
  if(P.id===saved.id&&P.rev<=saved.rev)load(saved)
  dlg.close();toast('Handoff saved locally');return
 }
 if(a==='scope'){codeTab=id;paintCode();return}
 if(a==='point')return pointAction(id)
 if(a==='output')return outputSettings(false)
 if(a==='setFormat'){setOutput(val('ratioSelect'),val('fpsSelect'));dlg.close();return}
 if(a==='footage'){
  if(draftSheet||pending)throw Error('Apply or revert inspector changes first.')
  return openFootage()
 }
 if(a==='importEffects')return chooseEffect()
 if(a==='showEffect')return showEffect(id)
 if(a==='insertOverlay'){pauseAll();return insertOverlay(id)}
 if(a==='close')return dlg.close()
 if(a==='tab'){tab=id;query='';filter='All';limit=75;panel();return}
 if(a==='filter'){filter=id;panel();return}
 if(a==='more'){limit+=75;items();return}
 if(a==='inspect'||a==='director'){side=a;inspector();return}
 if(a==='folder')return call('openfolder',{memory:id})
 if(a==='copy'){
  await navigator.clipboard.writeText('Read '+db.base+'/AGENTS.md and use the local cutroom-edit skill. Run python -B continuity.py --quick '+P.id+' in Studio. Cutroom project '+P.name+' • '+db.base+' • project '+P.id+' • '+frameTime(F)+' @60fps. Use bridge.py and respect protected ranges. '+val('brief'));return toast('Project reference copied')
 }
 if(a==='pause'||a==='stop')return call(a)
 if(a==='listen'){
  if(!listen.paused&&listen.dataset.id===id){listen.pause();return}
  pauseAll();listen.dataset.id=id;listen.src='asset?id='+id;return listen.play()
 }
 if(a==='help')return dialog('Cutroom Studio','<p>Choose the project name → New project to open a video. Use Effects → Import for a silent video overlay or PNG. Drop a clip onto the editor, then open Director for a local draft or a Codex proposal. Use the + buttons to insert effects and sounds at the playhead.</p><p>Click a track item to inspect it. Drag a caption, sound or effect to move it. Play runs directly from the source in Live mode. Use L to switch to Live. Adjust Inspector controls during playback, then Apply changes to save. Live uses lighter effects and an approximate audio mix. HQ builds or displays the exact saved output. Export saves a new MP4 and edit file to Memory.</p><p>Space plays • Arrows step • I and O mark a range • Ctrl Z undoes • Ctrl Y redoes • Escape exits the expanded view.</p><p>Locks protect overlapping timeline events, including transitions. Review transcripts, framing and rights for any imported sounds before publishing.</p>'+btn('folder','Open Studio folder','media','fill'))
 if(a==='wide')return document.body.classList.toggle('wide')
 if(a==='mute'){video.muted=!video.muted;StudioLive.mute();$('#mute').innerHTML=icon(video.muted?'mute':'volume');return}
 if(a==='liveMode'){switchLive();return}
 if(a==='hqMode'||a==='preview'){
  if(draftSheet)throw Error('Apply or revert changes before reviewing HQ.')
  if(busy)throw Error('Wait for the current operation to finish.')
  const resume=StudioLive.playing
  pauseAll()
  if(!P.ready){beforeBuild=F;afterPlay=resume;return go('preview')}
  livePreference=false;StudioLive.update(P,J,false);still.hidden=true;showMode();video.currentTime=F/60
  if(resume)return playMaster()
  return
 }
 if(a==='play'){
  if(busy)throw Error('Finish or stop the current job first.')
  if(StudioLive.active)return StudioLive.play()
  listen.pause();if(!video.paused)return video.pause();if(F>=J.length-1)seek(0);return playMaster()
 }
 if(a==='prev'||a==='next')return seek(F+(a==='next'?1:-1))
 if(a==='plus'||a==='minus'){$('#zoom').value=num('zoom')+(a==='plus'?.5:-.5);draw();return}
 if(a==='import'){$('#import').accept={clip:'video/*',sound:'audio/*',music:'audio/*',font:'.ttf,.otf'}[kind[tab]];$('#import').click();return}
 if(a==='projects'){
  await boot()
  return dialog('Projects',db.projects.filter(it=>it.style===P.style).map(it=>btn('open:'+it.id,it.name,'film',it.id===P.id?'on':'ghost')).join('')+btn('choose','New project','plus','accent'))
 }
 if(a==='choose'||a==='new')return newProject(id)
 if(a==='clip')return dialog(nameOf(id),'<video controls src="asset?id='+id+'"></video>'+btn('new:'+id,'Create project','plus','accent'))
 if(a==='rename')return dialog('Rename project','<label>Project name<input id="newname" maxlength="70" value="'+esc(P.name)+'"></label>'+btn('name','Save','check','accent'))
 if(a==='memory')return showMemory(id)
 if(a==='feedback'){db.mem=await call('feedback',{memory:id,approved:$('#approved').checked,feedback:val('feedback')});dlg.close();panel();return toast('Memory updated')}
 if(['open','create','restore'].includes(a)){
  if(busy)throw Error('Finish or stop the current job first.')
  if(a==='create'&&(!val('clipChoice')||!val('newname').trim()))throw Error('Choose a video and enter a project name.')
  return task(a==='create'?'Creating project and building the timeline…':'Opening project…',async()=>{
   const next=a==='open'?await call('read',{id}):await call('new',a==='restore'?{memory:id}:{source:val('clipChoice'),name:val('newname').trim(),style:P.style})
   dlg.close();side=a==='create'?'director':'inspect';tab='Effects';query='';filter='All';load(next,0,true)
   if(a==='create')toast('Created '+next.name)
  })
 }
 if(a==='name'){load(await call('rename',{name:val('newname')}));dlg.close();return}
 if(a==='revert'){inspector();return}
 if(a==='export'&&draftSheet)throw Error('Apply or revert your Inspector changes before export.')
 if(a==='export')return outputSettings(true)
 if(a==='render'){setOutput(val('ratioSelect'),val('fpsSelect'));beforeBuild=F;return go('export',{output:{ratio:outputRatio,fps:outputFPS,encoder:val('videoEncoder')}})}
 if(a==='scan')return go('scan')
 if(a==='astra'){
  const msg=val('brief').trim();if(!msg)throw Error('Describe your edit first.')
  if(draftSheet||pending||busy)throw Error('Finish your current edit first.')
  const task={op:'astra',message:'Playhead '+F+' frames. '+msg,id:P.id,rev:P.rev}
  if($('#onlyRange').checked){
   if(A===null||B===null||A===B)throw Error('Set In and Out on the timeline first.')
   task.scope=[Math.min(A,B),Math.max(A,B)]
  }
  const plan=await call('aiPlan',{task})
  if(task.id!==P.id||task.rev!==P.rev)throw Error('Project changed. Review again.')
  reviewedTask={...task,ticket:plan.ticket}
  return dialog('Review Director task','<p>'+esc(msg)+'</p>'+(task.scope?'<p>Only edit frames '+task.scope.join(' – ')+' (end excluded). The Director still receives the full cut for context.</p>':'')+aiReview(plan,true,esc)+btn('confirmAI',plan.settings.mode==='auto'?'Send and apply edit':'Send for proposal','stars','accent'))
 }
 if(a==='confirmAI'){
  const task=reviewedTask;reviewedTask=null
  if(!task||task.id!==P.id||task.rev!==P.rev||draftSheet||pending)throw Error('Review the current revision first.')
  return go('astra',task)
 }
 if(a==='approveDraft'){
  if(stopBrainPreview)stopBrainPreview()
  if(P.id!==proposal.id||P.rev!==proposal.rev)throw Error('Project changed. Request a new proposal.')
  sel=['shots',0];side='inspect'
  if(proposal.job&&proposal.needs){
   const res=await call('brainAccept',{job:proposal.job});dlg.close();load(res);switchLive()
   if(res.assetNeeds?.length){seek(0);return brainAction('brOpen')}
  }else await commit(proposal.proposal,proposal.result)
  return seek(0)
 }
 if(a==='undo'||a==='redo')return load(await call(a))
 if(a==='select')return select(id,+n)
 if(a==='in'||a==='out'){
  if(a==='in'){A=F;if(B<=A)B=null}else{B=Math.min(F+1,J.length);if(A>=B)A=null}
  draw();return
 }
 if(a==='lock')return dialog('Protect a range','<div class="fields">'+number('from','From · seconds',(A??0)/60,.01667)+number('to','To · seconds',(B??(A!=null?J.length:F||J.length))/60,.01667)+'</div>'+pick('layer','Protect',[['all','All layers'],['video','Video & camera'],['effects','Effects'],['captions','Captions'],['audio','Audio']],'all')+'<p>Edits to items crossing this range will be blocked. Split a shot first to isolate a smaller section.</p>'+btn('protect','Lock selection','lock','accent')+btn('clearRange','Clear marks','','ghost'))
 if(a==='protect'){let p=await call('lock',{start:Math.round(num('from')*60),end:Math.round(num('to')*60),layer:val('layer')});dlg.close();A=B=null;side='inspect';load(p);return}
 if(a==='clearRange'){A=B=null;dlg.close();draw();return}
 if(a==='unlock')return dialog('Unlock this range?',btn('unlockNow:'+id,'Unlock range','unlock','accent'))
 if(a==='unlockNow'){load(await call('unlock',{index:+id}));dlg.close();return}
 if(a==='demo'){
  const r=db.presets.find(v=>v[0]===id)
  if(r)return dialog(r[1],'<p>'+esc(r[3])+'</p>'+btn('fx:'+id,'Add at '+frameTime(F),'plus','accent'))
 }
 if(a==='fx'){
  dlg.close()
  if(id==='title')return act('addcap')
  if(id==='split'){
   const {w,h}=P.info,hh=Math.floor(Math.min(h,w/1.5)*.7),j=structuredClone(J)
   j.split.push([F,Math.min(F+80,J.length),Math.round(w*.34),Math.round(h*.5),hh,Math.round(w*.66),Math.round(h*.5),hh]);sel=['split',j.split.length-1];side='inspect';return commit(j)
  }
  const k={green:'tints',red:'tints',skull:'finish',shake:'shake',push:'punch',wipe:'wipes'}[id],r=await call('effect',{kind:id,frame:F})
  sel=[k,k==='finish'?0:r.sheet[k].length-1];side='inspect';load(r);if(!StudioLive.playing&&(k==='wipes'||k==='shake'||k==='punch'||k==='finish'))seek(F+({wipes:3,shake:2,punch:38,finish:36}[k]));return
 }
 if(a==='addcap')return dialog('Add caption','<textarea id="words" placeholder="Type your caption"></textarea>'+number('secs','Duration · s',Math.min(1.5,(J.length-F)/60))+btn('write','Insert at playhead','plus','accent'))
 if(a==='write'){
  let j=structuredClone(J),s=F/60,e=Math.min(s+num('secs'),J.length/60)
  j.captions.push([s,e,.68,34,words(val('words'),s,e,'w','main')]);side='inspect';sel=['captions',j.captions.length-1];await commit(j);seek(Math.min(F+38,Math.floor(e*60)-6));return
 }
 if(a==='usefont'){
  const i=J.captions.findIndex(e=>e[0]<=F/60&&e[1]>F/60)
  if(i<0)throw Error('Move the playhead onto a caption first.')
  select('captions',i,false);$('#font').value=id;return commit(editSheet())
 }
 if(a==='sound'){
  const dur=await (await fetch('duration?id='+id)).json()
  if(typeof dur!=='number')throw Error('Could not read audio')
  const j=structuredClone(J)
  j.sounds.push([F/60,id,0,byId[id].kind==='music'?-26:-19,Math.min((J.length-F)/60,dur)])
  sel=['sounds',j.sounds.length-1];side='inspect';return commit(j)
 }
 const [k,i]=sel,entry=k==='finish'?J.finish:J[k][i]
 if(a==='go')return seek(start(entry,k))
 if(a==='cut'||a==='key')return editShot(a==='cut')
 if(a==='apply'){
  let j=editSheet(),point=k==='shots'?j.shots[i][0]+j.shots[i][4][num('key')][0]:null
  if(k==='overlays')point=clamp(F,j.overlays[i][0],j.overlays[i][1]-1)
  await commit(j);if(point!==null&&!StudioLive.playing)seek(point);return
 }
 if(a==='delete'){
  if(k==='shots')throw Error('Use Live Code → Edit or Director to recut video and its audio together.')
  let j=structuredClone(J);if(k==='finish'){j.finish=j.length;j.skull=false;j.hold=null}else j[k].splice(i,1)
  await commit(j);select('shots',j.shots.findIndex(x=>x[0]<=F&&x[1]>F),false);return
 }
 if(a==='code'||a==='entry')return dialog(a==='code'?'Timeline JSON':labelOf[k]+' · JSON','<p>Frame indices start at zero. Timing for captions and sounds is in seconds. All changes pass through range locks.</p><textarea spellcheck="false" class="code" id="json">'+esc(JSON.stringify(a==='code'?J:entry,null,2))+'</textarea>'+btn('savejson:'+a,'Validate and save','check','accent'),true)
 if(a==='savejson'){
  let obj=JSON.parse(val('json')),j=structuredClone(J)
  if(id==='code')j=obj;else if(k==='finish')j.finish=obj;else j[k][i]=obj
  return commit(j)
 }
}
document.addEventListener('click',e=>{let b=e.target.closest('[data-a]');if(b)act(b.dataset.a).catch(fail)})
let trialTimer,trialEpoch=0
function cancelTrial(){
 trialEpoch++;clearTimeout(trialTimer)
 if(draftSheet){draftSheet=null;StudioLive.update(P,J,true);showMode()}
}
document.addEventListener('input',e=>{
 if(e.target.type==='range'&&e.target.id!=='zoom')e.target.parentNode.querySelector('output').value=e.target.value
 if(!e.target.closest('#props')||side!=='inspect'||busy||pending||e.target.id==='key'||!P)return
 clearTimeout(trialTimer);const epoch=++trialEpoch
 trialTimer=setTimeout(async()=>{
  try{
   const j=editSheet(),[k,i]=sel,playing=StudioLive.playing||!video.paused
   await call('validateLive',{sheet:j})
   if(epoch!==trialEpoch||pending)return
   const entering=!draftSheet
   draftSheet=j
   if(!playing&&entering){
    let f=F
    if(k==='shots')f=j.shots[i][0]+j.shots[i][4][num('key')][0]
    else if(k==='captions')f=Math.floor((j[k][i][0]*.25+j[k][i][1]*.75)*60)
    else if(k!=='sounds'){
     const row=k==='finish'?j.finish:j[k][i],s=start(row,k),t=stop(row,k)
     f=clamp(f,s,t-1)
    }
    F=clamp(f,0,j.length-1);pos()
   }
   switchLive()
  }catch(err){if(epoch===trialEpoch&&!pending)toast(err.message)}
 },e.target.type==='range'?28:110)
})
$('#zoom').oninput=draw
$('#import').onchange=e=>{upload([...e.target.files]).catch(fail);e.target.value=''}
window.ondragover=e=>{e.preventDefault();document.body.classList.add('dropping')}
window.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('dropping')}
window.ondrop=e=>{
 e.preventDefault();document.body.classList.remove('dropping')
 const files=[...e.dataTransfer.files]
 if(viewOnly||working||!files.length)return
 if($('#importBlend'))importEffects(files).catch(fail)
 else if($('#clipChoice'))importProject(files).catch(fail)
 else if(!dlg.open)upload(files).catch(fail)
}
$('#viewport').onclick=()=>act('play').catch(fail)
function xToF(x){const r=$('#tracks').getBoundingClientRect();return Math.round((x-r.left)/r.width*J.length)}
$('#tracks').onpointerdown=e=>{
 if(e.target.closest('.comboBar'))return
 if(e.button!==0||busy||pending||draftSheet||viewOnly)return
 e.preventDefault();$('#tracks').setPointerCapture(e.pointerId)
 const item=e.target.closest('.block')
 grab={item,x:e.clientX,start:xToF(e.clientX)}
 pauseAll();if(!item)seek(grab.start)
}
window.onpointermove=e=>{
 if(!grab)return
 if(!grab.item)seek(xToF(e.clientX))
 else if(grab.item.dataset.k!=='shots'&&Math.abs(e.clientX-grab.x)>=5){
  const el=grab.item,k=el.dataset.k,entry=k==='finish'?J.finish:J[k][+el.dataset.idx]
  const t=start(entry,k),dx=xToF(e.clientX)-grab.start
  document.body.classList.add('moving');el.classList.add('lifted')
  el.style.transform='translateX('+(e.clientX-grab.x)+'px)'
  dragHint(e.clientX,e.clientY,Math.max(0,t+dx),labelOf[k]||k)
 }
}
window.onpointerup=async e=>{
 if(!grab)return
 let {item,x,start:s}=grab;grab=null;clearFeedback();if(item)item.style.transform=''
 if(!item)return
 const k=item.dataset.k,i=+item.dataset.idx
 if(Math.abs(e.clientX-x)<5||k==='shots'){seek(s);select(k,i,false);return}
 const d=xToF(e.clientX)-s,j=structuredClone(J)
 try{
  if(k==='finish')j.finish+=d;else j[k][i]=moved(j[k][i],k,d)
  sel=[k,i];side='inspect';await commit(j);seek(s+d)
 }catch(err){draw();fail(err)}
}
window.onkeydown=e=>{
 if(dlg.open||/TEXTAREA|INPUT|SELECT/.test(e.target.tagName))return
 const key=e.key.toLowerCase(),a=e.ctrlKey?({z:'undo',y:'redo'}[key]):({' ':'play',arrowleft:'prev',arrowright:'next',i:'in',o:'out',delete:'delete'}[key])
 if(key==='escape'&&!viewOnly)document.body.classList.remove('wide')
 if(key==='l'&&!e.ctrlKey&&!e.metaKey&&!e.altKey)act('liveMode').catch(fail)
 if(a){e.preventDefault();act(a).catch(fail)}
}
window.onresize=()=>{if(P)draw()}
video.onplay=()=>{listen.pause();$('#play').innerHTML=icon('pause');requestAnimationFrame(function update(){
 if(video.paused)return
 F=Math.min(J.length-1,Math.floor(video.currentTime*60));pos()
 let r=$('.head').getBoundingClientRect(),s=$('#scroll').getBoundingClientRect()
 if(r.left>s.right||r.left<s.left)$('#scroll').scrollLeft+=r.left-s.left-50
 requestAnimationFrame(update)
})}
video.onpause=()=>{if(!StudioLive.playing)$('#play').innerHTML=icon('play')}
async function init(){
 $$('[data-i]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.i)))
 await boot()
 if(!db.liveEditing||!db.story||!db.outputOptions)return dialog('Update installed','<p>Finish any active render. Close this older window and reopen Cutroom Studio from the desktop to use the new editor.</p>')
 const id=new URLSearchParams(location.search).get('id'),resume=new URLSearchParams(location.search).has('resume')
 if(!db.projects.some(p=>p.id===id)){location.replace('./');return}
 if(viewOnly){
  document.body.classList.add('wide','viewOnly')
  for(const el of $$('header,nav,aside,article,footer'))el.inert=true
 }
 installUI();load(await call('read',{id}),0,true);panel();poll()
 if(resume&&!viewOnly){
  side='director';inspector()
  return brainAction(P.hasDraft?'brResume':'brOpen')
 }
 const token='launch:'+id,entry=sessionStorage.getItem(token)
 if(entry&&!viewOnly){
  sessionStorage.removeItem(token)
  const {mode,brief}=JSON.parse(entry)
  if(mode==='local'&&P.rev===1)return go('scan')
  if(mode==='director'){
   side='director';inspector()
   $('#brief').value=brief||'Build a complete story from the original. Apply the pinned style, preserve the speaker’s meaning, and identify missing visual assets.'
   toast('Brief ready · Review AI task to start')
  }
 }
}
init().catch(fail)
