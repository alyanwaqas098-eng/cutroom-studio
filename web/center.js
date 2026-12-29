'use strict'
const aiName=c=>c.provider==='claude'?'Claude · '+(c.model||'Select model'):'Codex · Astra '+({medium:'Medium',high:'High',xhigh:'Extra High'}[c.effort])
const aiTime=t=>t?new Date(t*1000).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Unavailable'
function aiReview(plan,edit,escape){
 const c=plan.settings,m=plan.meter
 const window=(name,r)=>name+' '+(r?(100-r.used)+'% left':'unavailable')
 const budget=c.provider==='codex'?escape(m.label||'ChatGPT')+' · '+(c.profile==='private'?'Cutroom':'Local Codex')+'<br>'+window('Weekly',m.weekly)+' · '+window('5h',m.fiveHour)+'<br>Weekly start reserve '+c.reserve+'%. A single request can exceed the reserve.':'Billed to your Anthropic API key. Up to 8,192 output tokens, plus image and input costs.'
 const action=edit?(c.mode==='auto'?'Applies one validated edit to this revision automatically. Undo is available.':'Returns a proposal for approval. Your timeline stays unchanged until you apply it.'):'Returns story candidates. No timeline edits.'
 return '<h3>'+escape(aiName(c))+'</h3><p>'+budget+'</p><p>'+(edit?'Sends your instruction, up to 48 source samples, available transcript, timeline, locks, style rules, campaign and global notes, applicable feedback, story beats and effect metadata. Local analysis may run first.':'Sends the story brief, cast notes, reserved ranges, campaign brief and notes, style and global guidance, timestamped passages and 40 samples from the episode.')+'</p><p>'+action+'</p><p>One task. Usage depends on the material. Reopen this review after two minutes.</p>'
}
let aiState,aiTimer
const aiPct=r=>r?100-r.used:null
function aiGauge(title,r){
 const pct=aiPct(r)
 return '<div class="aiGauge"><div class="row"><b class="grow">'+title+'</b><strong>'+(pct===null?'—':pct+'%')+'</strong></div><div class="aiTrack"><i style="width:'+(pct||0)+'%"></i></div><small>'+(r?'Resets '+h(aiTime(r.reset)):'No current reading')+'</small></div>'
}
function aiPage(data){
 clearTimeout(aiTimer)
 if(page!=='ai')return
 aiState=data
 const {settings:c,codex:m,claude,eleven:e,pending,runs}=data
 const choices=(key,values)=>Object.entries(values).map(([k,t])=>option(k,t,c[key]===k)).join('')
 const select=(title,key,items)=>'<label>'+title+'<select id="ai_'+key+'">'+choices(key,items)+'</select></label>'
 const profiles={local:'Use local Codex sign-in',private:'Separate Cutroom sign-in',off:'Disconnected'}
 const acct=m.connected?h(m.label)+' · '+h(m.plan):h(m.message||(c.profile==='off'?'Disconnected':'Check usage to identify the current account.'))
 const control=pending?btn('aiCancel','Cancel sign-in','secondary'):btn('aiSwitch','Switch account','primary')+
 (c.profile==='off'?'':btn('aiRefresh','Check usage','secondary'))+(c.profile==='private'?btn('aiLogout','Sign out'):'')
 const external=(name,key,linked,text)=>'<div class="aiService"><div class="grow"><h3>'+name+'</h3><p>'+h(text)+'</p></div>'+(linked?btn('aiRemove:'+key,'Disconnect'):btn('aiKey:'+key,'Connect','secondary'))+'</div>'
 const metric=(r,k)=>r.points?.[k]!=null?'+'+r.points[k]+' pt':'—'
 const history=[...runs,...meters.filter(row=>!row.task)].sort((a,b)=>Date.parse(b.before.at)-Date.parse(a.before.at)).slice(0,18)
 const cards=history.map(r=>{
  const item=(r.project?w.projects:w.sources).find(p=>p.id===(r.project||r.source))
  const what=r.task==='reviewStories'?'Clip Finder':r.task==='astra'?'Director':'Recorded edit'
  const stats=r.provider==='claude'?(r.tokens?(r.tokens.input_tokens+' in · '+r.tokens.output_tokens+' out'):'Unavailable'):'Week '+metric(r,'weekly')+' · 5h '+metric(r,'fiveHour')
  return '<div class="aiRun"><div class="grow"><b>'+h(item?.name||r.project||'Episode')+'</b><small>'+h(what+' · '+(r.model||'Codex')+(r.state?' · '+r.state:''))+'</small></div><div>'+h(stats)+'<small>'+h(new Date(r.before.at).toLocaleString())+'</small></div></div>'
 }).join('')
 const elevenInfo=e.character_limit!=null&&e.character_count!=null?(e.character_limit-e.character_count).toLocaleString()+' of '+e.character_limit.toLocaleString()+' credits remaining · '+e.tier:'Subscription balance only. Sound and voice tools come later.'
 body.innerHTML='<section id="aiPage"><div class="aiHeading"><div><h1>Creative AI Center</h1><p>Choose how the Director works. Every AI task starts with your approval.</p></div><span class="tag">'+h(c.mode==='manual'?'Local only':aiName(c))+'</span></div>'+
 '<div class="aiGrid"><div class="stack"><div class="aiCard"><div class="row"><h2 class="grow">ChatGPT allowance</h2><small>Remaining</small></div><p class="aiAccount">'+h(profiles[c.profile])+' · '+acct+'</p><div class="aiGauges">'+aiGauge('Five hours',m.fiveHour)+aiGauge('Weekly',m.weekly)+'</div>'+
 '<div class="row wrap">'+control+'<small>'+(pending?'Finish sign-in in your browser':m.at?'Checked '+h(aiTime(m.at)):'')+'</small></div><p>'+(c.profile==='private'?'This login is managed separately from the desktop app.':'Disconnecting here leaves your local Codex login intact.')+'</p></div>'+
 '<div class="aiCard"><h2>Optional connections</h2><p>Keys stay in memory until disconnect or server shutdown.</p>'+
 external('Claude API','claude',claude.length,claude.length?claude.length+' models available · API billing':'Alternative Director for edit proposals and story review.')+
 external('ElevenLabs','eleven',Object.keys(e).length,elevenInfo)+(Object.keys(e).length?btn('aiBalance','Refresh balance','secondary'):'')+'</div></div>'+
 '<div class="aiCard stack"><h2>Director settings</h2>'+
 select('Control','mode',{manual:'Manual · disable model tasks',assisted:'Assisted · review first',auto:'Autonomous · apply one edit'})+
 '<p id="aiModeHelp"></p>'+select('Director','provider',{codex:'OpenAI Codex',claude:'Claude API'})+
 select('Codex effort','effort',{medium:'Medium',high:'High',xhigh:'Extra High'})+
 '<label>Weekly Codex reserve (%)<input type="number" id="ai_reserve" min="0" max="100" step="1" value="'+c.reserve+'"></label><p>Blocks starts at or below this amount. Zero disables the reserve. A task may use more than the remaining margin.</p>'+
 (claude.length?select('Claude model','model',Object.fromEntries(claude.map(v=>[v,v]))):'')+
 btn('aiSave','Save settings','primary')+'</div></div>'+
 '<div class="aiCard aiHistory"><h2>Recent usage</h2><p>Account-wide changes can include other chats. Missing readings and resets appear as dashes. Overlapping runs are not additive.</p>'+(cards||'<p>No recorded runs yet.</p>')+'</div></section>'
 const help=()=>$('#aiModeHelp').textContent={manual:'Use local tools without model calls.',assisted:'Review the proposed cut before changing your timeline.',auto:'Each confirmed Director request may change the current cut once. Locks and undo still apply.'}[$('#ai_mode').value]
 $('#ai_mode').onchange=help;help()
 if(pending)aiTimer=setTimeout(async()=>{
  if(page!=='ai')return
  try{const result=await api('aiLoginCheck'); if(result.pending){if(page==='ai')aiPage(result)}else aiPage(result)}
  catch(e){fail(e);if(page==='ai')aiPage(await api('aiView'))}
 },1800)
}
async function aiAction(k,id){
 let args={}
 if(k==='aiKey'){
  const isClaude=id==='claude'
  return dialog(isClaude?'Connect Claude API':'Connect ElevenLabs','<p>Checks '+(isClaude?'available models with Anthropic':'your subscription balance with ElevenLabs')+'. No generation. The key expires from Cutroom when the local server stops.</p><label>API key<input type="password" id="providerKey" autocomplete="off" spellcheck="false"></label>'+btn('aiConnect:'+id,'Check and connect','primary'))
 }
 if(k==='aiConnect'){args={service:id,key:$('#providerKey').value.trim()};$('#providerKey').value=''}
 if(k==='aiRemove'){k='aiDisconnect';args={service:id}}
 if(k==='aiSwitch')return dialog('Switch Codex account','<p>Choose the account for future Cutroom Director and Clip Finder requests. This desktop chat stays on its own account. Your local projects stay available. Usage is charged to the account you choose.</p><p>Use a different account in the browser if it offers the current one. A successful sign-in replaces the previous Cutroom login and selects Codex as Director.</p>'+btn('aiStartSwitch','Sign in with another ChatGPT account','primary')+btn('aiUseLocal','Use this PC’s Codex sign-in','secondary')+btn('aiDisconnectCodex','Disconnect from Cutroom'))
 if(k==='aiStartSwitch'){k='aiSwitch';args={confirm:true}}
 if(k==='aiDisconnectCodex'){k='aiSettings';args={settings:{profile:'off'}}}
 if(k==='aiLogout')return dialog('Sign out of Cutroom?','<p>Your saved projects and local Codex login stay in place. Only the separate Cutroom sign-in will be removed.</p>'+btn('aiConfirmLogout','Sign out','primary'))
 if(k==='aiConfirmLogout'){k='aiLogout';args={confirm:true}}
 if(k==='aiSave'){
  const settings=Object.fromEntries(['mode','effort','provider'].map(key=>[key,$('#ai_'+key).value]))
  settings.reserve=$('#ai_reserve').valueAsNumber
  if(!Number.isInteger(settings.reserve))throw Error('Enter a whole percentage.')
  settings.model=$('#ai_model')?.value||''
  if(settings.provider==='claude'&&!settings.model)throw Error('Connect Claude before selecting it.')
  k='aiSettings';args={settings}
 }
 const result=await api(k,args)
 if(dlg.open)dlg.close()
 aiPage(result)
 if(k==='aiSettings')notice('Director settings saved')
}
