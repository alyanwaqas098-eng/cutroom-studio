from core import *
import story,story_review,scout,audience,brain,style_lab,channels
import playback
import foundation,ai_center,styles,review,combos
import director,io,secrets,mimetypes,traceback,importlib.util,urllib.parse,webbrowser
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from functools import lru_cache
from copy import deepcopy
from datetime import datetime
from contextlib import suppress
assets,items=library()
status={'busy':False};pause=threading.Event();pause.set();cancel=threading.Event();child=None;still=None
state_lock=threading.RLock();frame_lock=threading.Lock()
def ident(s):
 if not re.fullmatch('[a-z0-9_-]{1,60}',str(s)):raise ValueError('Invalid ID')
 return str(s)
def path(id):return PROJ/(ident(id)+'.json')
def project(id):return read(path(id))
def remember(p):write(path(p['id']),p)
def memory():
 out=[]
 for file in MEM.glob('*/cut.json'):
  j=read(file);out.append(dict(quality=j.get('quality'),style=styles.key(j),styleVersion=j.get('styleVersion',1),project=j.get('id'),id=file.parent.name,name=j['name'],approved=j['approved'],date=j['date'],stamp=j['stamp'],feedback=j['feedback'],length=j['sheet']['length']))
 return sorted(out,key=lambda x:-x['stamp'])
def preview(p):
 return CACHE/('p'+statekey(p))
def visualdir(p):
 d=preview(p)
 if (d/'strip.jpg').is_file():return d
 if p.get('origin'):return CACHE/('range_'+sig([p['source'],p['origin']]))
 return CACHE/('src_'+p['source'])
def summary(p):
 v={**p,'history':len(p['history']),'redo':len(p['redo'])};d=preview(p);ready=(d/'video.mp4').is_file()
 d=visualdir(p)
 link=story.catalog()['links'].get(p['id'],{})
 draft=PROJ/(p['id']+'.draft')
 if draft.is_file():
  with suppress(ValueError,OSError,KeyError):
   v['hasDraft']=read(draft)['rev']==p['rev']
 v.update(style=styles.key(p),profile=styles.pinned(p),campaign=link.get('campaign',''))
 v.update(key=statekey(p),ready=ready,strip=(d/'strip.jpg').exists(),wave=read(d/'wave.json') if (d/'wave.json').exists() else [],reuse=sum(b-a for a,b,x in chunks(p) if x.exists()))
 return v
def projects():
 return [dict(id=p['id'],name=p['name'],style=styles.key(p)) for p in (read(f) for f in sorted(PROJ.glob('*.json'),key=lambda x:-x.stat().st_mtime))]
def snapshot(p):
 return dict(sheet=p['sheet'],notes=p['notes'],assetNeeds=p.get('assetNeeds',[]))
def save(p,j,notes=None,needs=None):
 validate(j,p['info'],assets);guard(p['sheet'],j,p['locks'])
 p['history']=(p['history']+[snapshot(p)])[-40:];p['redo']=[];p['sheet']=j;p['rev']+=1
 if needs is not None:p['assetNeeds']=needs
 if notes!=None:p['notes']=str(notes)[:1500]
 remember(p)
def keep_audio(p,s,t):
 # Capture the current master at lock creation, even on a draft that has no video mix yet.
 import importlib.util
 file=PROJ/(uuid.uuid4().hex+'.pcm')
 d=preview(p)/'video.mp4'
 if d.exists():
  pcm=run(['ffmpeg','-v','error','-i',d,'-vn','-ar','48000','-ac','2','-f','s16le','-'])
 else:
  spec=importlib.util.spec_from_file_location('frozen',ROOT/'engine.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
  m.configure(p['sheet'],assets[p['source']],p['info'],assets)
  with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
   f=Path(tmp)/'snd.wav';m.mix(f);pcm=normalized(f,p['sheet']['length'])
  pcm=locked_pcm(p,pcm)
 buf=pcm[s*3200:t*3200]
 file.write_bytes(buf.ljust((t-s)*3200,b'\x00'));return file.name
def checkrev(p,x):
 if p['rev']!=x['rev']:raise ValueError('Another edit was saved. Refresh to load it.')
def watch(proc):
 global child
 child=proc
 if cancel.is_set() and proc:proc.terminate()
def notify(stage,portion,f):
 pause.wait()
 if cancel.is_set():raise InterruptedError
 status.update(stage=stage,progress=portion,frame=f)
def cachetrim(keep):
 previews=sorted([d for d in CACHE.glob('p*') if d.is_dir() and re.fullmatch(r'p[0-9a-f]{24}',d.name)],key=lambda p:-p.stat().st_mtime)
 for d in previews[3:]:
  if d!=keep and not d.is_symlink():
   for name in ['video.mp4','strip.jpg','wave.json']:(d/name).unlink(missing_ok=True)
   with suppress(OSError):d.rmdir()
 used=0
 for f in sorted(CACHE.glob('*.mp4'),key=lambda x:-x.stat().st_mtime):
  used+=f.stat().st_size
  if used>450*1024**2 and re.fullmatch('[0-9a-f]{24}',f.stem):f.unlink(missing_ok=True)
def deliver(src,dest,opts):
 ratio=opts.get('ratio','3:4');fps=opts.get('fps',60)
 sizes={'3:4':(720,960),'9:16':(720,1280),'1:1':(960,960),'4:5':(768,960),'16:9':(1728,972)}
 if ratio not in sizes or fps not in (30,60):raise ValueError('Invalid export format')
 if ratio=='3:4' and fps==60:
  shutil.copyfile(src,dest);return
 w,h=sizes[ratio]
 vf=f'fps={fps},pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=0x101218,setsar=1'
 notify('Formatting output',.99,0)
 proc=sp.Popen(['ffmpeg','-nostdin','-v','error','-i',str(src),'-vf',vf,*encoder_args(opts.get('encoder','cpu'),4),'-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart',str(dest)])
 watch(proc)
 try:
  if proc.wait():raise ValueError('Could not format output')
 finally:watch(None)
 notify('Saving output',.998,0)
scout_result={}
EXPERIMENTAL_SCOUT=False
def worker(p,action,x):
 global still,assets,items
 started=time.monotonic()
 try:
  if action in ('labLearn','labDemo'):
   data=(style_lab.learn if action=='labLearn' else style_lab.demo)(x,assets,notify,watch)
   status.update(study=data['id'],result='Study ready' if action=='labLearn' else 'Demo ready',progress=1)
   return
  if action in ('scSearch','scInspect','scDownload','scLook'):
   data=scout.look(x,assets,notify) if action=='scLook' else scout.work(x,watch,notify)
   if cancel.is_set() and action!='scDownload':raise InterruptedError
   with state_lock:
    if action=='scDownload':assets,items=library()
    scout_result.clear()
    scout_result.update(job=status['job'],data=data)
   status.update(result='Scout ready',progress=1)
   return
  if action in ('analyzeSource','extract','reviewStories'):
   task={'analyzeSource':lambda:story.analyze(x['source'],assets,notify,watch),'extract':lambda:story.extract(x,assets,notify,watch),'reviewStories':lambda:story_review.review(x,assets,notify,watch)}
   message=task[action]()
   status.update(result=message,progress=1)
   return
  if action=='export' and x.get('output',{}).get('encoder')=='gpu':
   notify('Checking NVIDIA encoder',.01,0)
   try:run(['ffmpeg','-v','error','-f','lavfi','-i','color=s=720x960:r=60','-frames:v','2',*encoder_args('gpu',5),'-pix_fmt','yuv420p','-f','null','-'])
   except ValueError:raise ValueError('NVIDIA encoding unavailable. Select CPU and retry.')
   p=dict(p,_encoder='gpu')
  if action in ['scan','astra']:
   if action=='scan':
    data=director.analysis(p,assets,notify,watch)
    j=director.assemble(p['info'],data,{'ranges':[p['origin']]} if p.get('origin') else {})
    j=brain.apply(j,styles.pinned(p),assets,[])
    why=f"Local draft • {sum(p.get('origin',[0,p['info']['seconds']])[0]<=w[0]<p.get('origin',[0,p['info']['seconds']])[1] for w in data['words'])} detected words, {len(j['shots'])} shots. Check transcription and framing."
   else:
    prefs=[]
    for m in [x for x in memory() if x['approved'] and styles.key(x)==styles.key(p)][:8]:
     sheet=read(MEM/m['id']/'cut.json')['sheet']
     prefs.append(dict(notes=m['feedback'],name=m['name'],duration=round(sheet['length']/60,2),shots=len(sheet['shots']),phrases=len(sheet['captions']),exampleType=[r[4] for r in sheet['captions'][:2]],soundCount=len(sheet['sounds'])+len(list(combos.cues(sheet))),combinations=[g['name'] for g in sheet.get('groups',[])][:10],colorResults=[r[1] for r in sheet['tints'][:6]],finishFrames=sheet['length']-sheet['finish']))
    catalog=story.catalog()
    campaign=catalog['campaigns'].get(catalog['links'].get(p['id'],{}).get('campaign'))
    if x.get('scope') is not None:
     a,b=x['scope']
     if not (type(a)==type(b)==int and 0<=a<b<=p['sheet']['length']):raise ValueError('Mark an interval inside the cut.')
     x['_ai']['scope']=[a,b]
    x['_ai']['style']=brain.packet(p,assets)
    j,why=director.astra(p,assets,p['notes'],x['message'],notify,watch,prefs,x['_ai'])
   notify('Checking timeline',.98,0);validate(j,p['info'],assets);guard(p['sheet'],j,p['locks'])
   requests=brain.needs(dict(p,sheet=j),x.get('_ai',{}).get('needs',[]) if action=='astra' else [],items)
   if action=='astra' and x['_ai']['config']['mode']=='auto':
    with state_lock:
     current=project(p['id']);checkrev(current,x)
     if cancel.is_set():raise InterruptedError
     if current['sheet']==j:raise ValueError('Director returned no timeline changes.')
     save(current,j,needs=requests)
     status.update(result='Director edit applied. Undo to restore the previous cut.')
   else:
    with state_lock:
     current=project(p['id']);checkrev(current,x)
     if cancel.is_set():raise InterruptedError
     candidate=dict(id=p['id'],rev=p['rev'],job=status['job'],proposal=j,result=why,needs=requests,fingerprint=story.fingerprint(Path(assets[p['source']])))
     write(PROJ/(p['id']+'.draft'),candidate)
     status.update(proposal=j,result=why,needs=requests)
  else:
   d=preview(p);d.mkdir(exist_ok=True)
   out=d/'video.mp4'
   perf=dict(encoder=p.get('_encoder','cpu'),reused=p['sheet']['length'] if out.exists() else sum(b-a for a,b,part in chunks(p) if part.exists()),frames=p['sheet']['length'])
   if not out.exists():
    def live(f,img):
     global still
     v=io.BytesIO();img.resize((360,480)).save(v,format='JPEG',quality=87);still=v.getvalue();status['still']=f
    notify.live=live
    perf.update(render(p,assets,out,notify))
   notify('Building timeline',.989,0)
   if not (d/'strip.jpg').exists():visuals(out,d,p['sheet']['length'])
   if action=='export':
    key=uuid.uuid4().hex[:12];folder=MEM/key
    opts=x.get('output') or {'ratio':'3:4','fps':60}
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
     stage=Path(tmp)/key;stage.mkdir()
     deliver(out,stage/'video.mp4',opts)
     snap={k:v for k,v in p.items() if k not in ('history','redo','_encoder','progress')}
     quality=review.check_export(stage/'video.mp4',p['sheet']['length'],opts.get('fps',60))
     perf['elapsed']=round(time.monotonic()-started,2)
     quality.update(performance=perf)
     notify('Verified final output',.999,0)
     snap.update(quality=quality,output=opts,approved=False,feedback='',stamp=time.time(),date=datetime.now().strftime('%d %b %Y  %H:%M'))
     write(stage/'cut.json',snap)
     os.replace(stage,folder)
    status.update(memory=key,result='Export saved in Memory')
   else:status['result']='Preview ready'
   cachetrim(d)
 except InterruptedError:status.update(result='Stopped • cached sections kept')
 except Exception as e:
  status.update(error='Stopped' if cancel.is_set() else str(e)[:480])
  if not cancel.is_set():log()
 finally:
  if p:
   phase='stopped' if cancel.is_set() else 'failed' if status.get('error') else 'completed'
   try:foundation.job_record(ROOT,p,action,phase,x.get('output'))
   except Exception:log()
  status.update(busy=False,paused=False);still=None
def log():
 with (ROOT/'studio.log').open('a',encoding='utf-8') as fp:traceback.print_exc(file=fp)
def handle(x):
 global status,assets,items
 a=x['op']
 if not EXPERIMENTAL_SCOUT and re.match('^sc[A-Z]',a):raise ValueError('Scout is coming soon. Open a local video in Clip Finder.')
 if a.startswith('ai'):
  if status['busy'] and a not in ('aiView','aiRuns'):raise ValueError('Finish the active job before changing AI settings.')
  return ai_center.control(x)
 if a in ('stop','pause'):
  if a=='stop':
   cancel.set();pause.set()
   if child:
    with suppress(OSError):child.terminate()
  else:
   if pause.is_set():pause.clear()
   else:pause.set()
   status['paused']=not pause.is_set()
  return {}
 if a in ('styleSave','styleActivate','styleGlobal'):
  if status['busy']:raise ValueError('Finish the current job first.')
  result=styles.change(x,items,effect_presets())
  ai_center.tickets.clear()
  return result
 if a=='styleLibrary':
  return dict(catalog=styles.catalog(),items=[dict(id=i['id'],kind=i['kind'],name=i['name']) for i in items if i['kind']!='clip']+[dict(id=p[0],kind='effect',name=p[1]) for p in effect_presets()])
 if a=='workspace':
  if x.get('refresh'):assets,items=library()
  ps=[dict(read(f),stamp=f.stat().st_mtime) for f in sorted(PROJ.glob('*.json'),key=lambda f:-f.stat().st_mtime)]
  draftinfo={}
  for p in ps:
   todo=p.get('assetNeeds',[])
   draft=PROJ/(p['id']+'.draft')
   current=False
   if draft.is_file():
    with suppress(ValueError,OSError,KeyError):
     data=read(draft)
     if data['rev']==p['rev']:
      current=True
      todo=data.get('needs',[])
   draftinfo[p['id']]=dict(hasDraft=current,needed=len(todo),attached=sum(r.get('provided') in assets for r in todo))
  raw=story.workspace(assets,items,ps,preview)
  for p in raw['projects']:p.update(draftinfo[p['id']])
  return dict(styles.dashboard(raw,memory(),x.get('workspace')),version='studio-7.1',experimentalScout=EXPERIMENTAL_SCOUT)
 if a.startswith('link'):return channels.action(x,assets)
 if a=='labList':
  return [dict(id=r['id'],name=r['profile']['name'],count=len(r['reports']),created=r['created'],version=r.get('version')) for f in sorted(style_lab.BASE.glob('*/study.json'),key=lambda p:-p.stat().st_mtime) for r in [read(f)]]
 if a=='labGet':return style_lab.get(x['study'])
 if a in ('labLearn','labDemo','labLock'):
  if status['busy']:raise ValueError('Wait for the current job or stop it first.')
  if a=='labLock':
   ai_center.tickets.clear()
   return style_lab.lock(x,items,assets)
  if a=='labLearn':
   if x.get('useAI'):ai_center.authorize(x)
   else:x.pop('_ai',None)
  else:style_lab.prepare(x,assets)
  pause.set();cancel.clear()
  status=dict(job=uuid.uuid4().hex,id='lab',op=a,stage='Preparing study',progress=0,busy=True)
  threading.Thread(target=worker,args=(None,a,x),daemon=True).start()
  return dict(job=status['job'])
 if a=='scResult':
  if scout_result.get('job')!=x.get('job'):raise ValueError('Reopen Scout to review the source.')
  return scout_result['data']
 if a in ('scSearch','scInspect','scDownload','scLook'):
  if status['busy']:raise ValueError('Wait for the current job or stop it first.')
  scout.scope(x)
  pause.set();cancel.clear()
  status=dict(job=uuid.uuid4().hex,id='scout',op=a,stage='Searching transcripts' if a=='scLook' else 'Connecting to YouTube',progress=.02,busy=True)
  threading.Thread(target=worker,args=(None,a,x),daemon=True).start()
  return dict(job=status['job'])
 if a.startswith('sc') and a!='scan':
  if status['busy'] and a not in ('scList','scMoments','scReady'):raise ValueError('Wait for the current job.')
  return scout.action(x,assets)
 if a.startswith('aud'):
  if a=='audTeach':
   if status['busy']:raise ValueError('Finish the active job first.')
   ai_center.tickets.clear()
  return audience.action(x)
 if a=='footage':return story.detail(x,assets)
 if a in ('storyCheck','storyRank','storySave','storyBuild'):
  import narrative
  if status['busy']:raise ValueError('Finish the current job first.')
  if a in ('storySave','storyBuild'):ai_center.tickets.clear()
  return narrative.work(x,assets)
 if a in ('assign','campaign','selects','attach','pin','unpin','favoritePin','saveQueue','campaignNotes'):
  if a in ('campaign','assign','campaignNotes'):
   if status['busy']:raise ValueError('Finish the current job first.')
   ai_center.tickets.clear()
  return story.change(x,assets)
 if a in ('analyzeSource','extract','reviewStories'):
  if status['busy']:raise ValueError('A job is already running. Wait or stop it first.')
  if a=='reviewStories':ai_center.authorize(x)
  story.source(x['source'],assets);story.campaign(story.catalog(),x.get('campaign'))
  pause.set();cancel.clear()
  status=dict(job=uuid.uuid4().hex,id='finder',source=x['source'],campaign=x.get('campaign',''),op=a,stage='Preparing',progress=0,busy=True)
  threading.Thread(target=worker,args=(None,a,x),daemon=True).start()
  return dict(job=status['job'])
 if a=='storyFolder':
  folder=story.INBOX
  if x.get('kind')=='clips':
   story.campaign(story.catalog(),x.get('campaign'))
   folder=story.BASE/(x.get('campaign') or 'Independent')/'Clips';folder.mkdir(parents=True,exist_ok=True)
  if os.name=='nt':os.startfile(folder)
  return {}
 if a=='bootstrap':return dict(outputOptions=True,story=True,liveEditing=True,effectImport=True,items=items,projects=projects(),mem=memory(),base=str(ROOT),presets=effect_presets())
 if a=='openfolder':
  target=MEM/ident(x['memory']) if x.get('memory') else ROOT
  if os.name=='nt' and target.is_dir():os.startfile(target)
  return {}
 if a=='feedback':
  f=MEM/ident(x['memory'])/'cut.json';m=read(f);m.update(approved=bool(x['approved']),feedback=str(x['feedback'])[:1100]);write(f,m);return memory()
 if a=='new':
  if not x.get('memory') and not str(x.get('name','')).strip():raise ValueError('Enter a project name.')
  uid=uuid.uuid4().hex[:12]
  if x.get('memory'):
   p=read(MEM/ident(x['memory'])/'cut.json');p.update(id=uid,history=[],redo=[],rev=1,locks=[],name=p['name']+' copy')
   for key in ('approved','date','feedback','stamp','quality'):p.pop(key,None)
   d=preview(p);d.mkdir(exist_ok=True)
   if all(p.get('output',{}).get(k,v)==v for k,v in dict(ratio='3:4',fps=60,encoder='cpu').items()):
    if not (d/'video.mp4').exists():shutil.copyfile(MEM/x['memory']/'video.mp4',d/'video.mp4')
    visuals(d/'video.mp4',d,p['sheet']['length'])
  else:
   key=x['source']
   if not key.startswith('clip_') or key not in assets:raise ValueError('Select a source clip')
   info=probe(assets[key]);j=stock(info)
   p=dict(id=uid,name=safe(x['name']),source=key,info=info,sheet=j,locks=[],rev=1,history=[],redo=[],notes='')
   styles.pin(p,x.get('style',styles.BASE))
   p['assetNeeds']=brain.initial_needs(p)
   d=visualdir(p)
   if j['length']<=9000 and not (d/'strip.jpg').is_file():visuals(assets[key],d,j['length'])
  remember(p);return summary(p)
 p=project(x['id'])
 if a=='resume':
  return dict(foundation.resume(ROOT,p),rev=p['rev'],running=status.get('id')==p['id'] and status['busy'])
 if a=='excerpt':
  return foundation.excerpt(p,x['start'],x['end'],x.get('track'))
 if a=='read':
  if p.get('origin') and not p.get('storyboard'):
   d=visualdir(p)
   if not (d/'strip.jpg').exists():
    with suppress(ValueError,OSError):
     start,end=p['origin']
     visuals(assets[p['source']],d,round((end-start)*60),start)
  return summary(p)
 checkrev(p,x)
 if a in ('trial','validateLive'):
  validate(x['sheet'],p['info'],assets);guard(p['sheet'],x['sheet'],p['locks'])
  if a=='validateLive':return {}
  p['sheet']=x['sheet']
  return scrub(p,int(x['frame']))
 if status['busy'] and (p['id']==status['id'] or a in ['scan','astra','preview','export']):raise ValueError('Stop the active job before editing.')
 if a in ['preview','export','scan','astra']:
  if a=='astra':ai_center.authorize(x)
  if a=='scan' and p.get('storyboard'):raise ValueError('This is an assembled story. Use Clip Finder to make another draft.')
  if a=='scan' and p['locks']:raise ValueError('A fresh scan replaces the full timeline. Open an unlocked copy.')
  if a=='export':encoder_args(x.get('output',{}).get('encoder','cpu'),5)
  foundation.job_record(ROOT,p,a,'started',x.get('output'))
  pause.set();cancel.clear()
  status=dict(job=uuid.uuid4().hex,id=p['id'],rev=p['rev'],op=a,stage='Preparing',progress=0,busy=True)
  threading.Thread(target=worker,args=(p,a,x),daemon=True).start();return dict(job=status['job'])
 if a=='brainPacket':return dict(policy=brain.packet(p,assets),checks=review.report(p,assets)['issues'][:20],needs=p.get('assetNeeds',[]))
 if a=='brainFind':return brain.inventory(x['query'],x['kind'],items,styles.pinned(p)['favorites'])
 if a=='brainPlace':
  sheet,alerts=brain.asset_sheet(p,x,items,assets)
  validate(sheet,p['info'],assets);guard(p['sheet'],sheet,p['locks'])
  return dict(sheet=sheet,alerts=alerts)
 if a in ('brainAccept','brainDraft','brainAttach'):
  file=PROJ/(p['id']+'.draft')
  if not file.exists():raise ValueError('Draft unavailable.')
  draft=read(file)
  if draft['id']!=p['id'] or draft['rev']!=p['rev'] or draft['fingerprint']!=story.fingerprint(Path(assets[p['source']])):raise ValueError('Source or timeline changed. Review a new draft.')
  if a=='brainDraft':return draft
  if draft['job']!=x['job']:raise ValueError('Reopen the latest proposal.')
  if a=='brainAttach':
   index=x['index']
   if type(index)!=int or not 0<=index<len(draft['needs']):raise ValueError('Select a file request.')
   row=draft['needs'][index]
   if not any(i['id']==x['asset'] and i['kind']==row['kind'] for i in items):raise ValueError('Choose the requested file type.')
   row['provided']=x['asset']
   write(file,draft)
   return draft
  save(p,draft['proposal'],draft.get('result'),needs=draft.get('needs',[]))
  file.unlink(missing_ok=True)
  return summary(p)
 if a in ('brainSkip','brainInsert','brainSupply'):
  requests=deepcopy(p.get('assetNeeds',[]))
  index=x.get('index',-1)
  if type(index)!=int or not -1<=index<len(requests):raise ValueError('Reopen the asset list.')
  if index>=0 and a!='brainSkip':
   if not any(i['id']==x.get('asset') and i['kind']==requests[index]['kind'] for i in items):raise ValueError('Choose the requested file type.')
  if index>=0:
   if a=='brainSupply':requests[index]['provided']=x['asset']
   else:requests.pop(index)
  if a in ('brainSkip','brainSupply'):
   if index<0:raise ValueError('Select a request first.')
   save(p,p['sheet'],needs=requests)
   return summary(p)
  sheet,alerts=brain.asset_sheet(p,x,items,assets)
  save(p,sheet,needs=requests)
  return dict(project=summary(p),alerts=alerts)
 if a=='reviewCut':return review.report(p,assets)
 if a in ('addNote','retireNote'):
  ai_center.tickets.clear()
  return review.change(p,x)
 if a=='cueShape':
  import sound_library
  key=x['asset']
  if not any(i['id']==key and i['kind']=='sound' for i in items):raise ValueError('Select a sound.')
  file=Path(assets[key])
  return sound_library.waveform(str(file),file.stat().st_mtime_ns)
 if a=='recipes':return combos.library(styles.key(p))
 if a=='saveRecipe':return combos.store(styles.key(p),x['group'],assets)
 if a=='comboDraft':
  j,alerts=combos.prepare(p['sheet'],x.get('group'),x['index'],x.get('policy','duck'),x.get('confirmed') is True,x.get('sourceSound'),assets)
  validate(j,p['info'],assets);guard(p['sheet'],j,p['locks'])
  return dict(sheet=j,alerts=alerts)
 if a=='reframe':
  j,count=review.reframe(p,assets,x['start'],x['end'])
  validate(j,p['info'],assets);guard(p['sheet'],j,p['locks'])
  return dict(sheet=j,count=count)
 if a=='generateAudio':
  if status['busy'] or ai_center.settings()['mode']=='manual':raise ValueError('Enable assisted mode and finish the active job first.')
  import sound_library
  file=sound_library.generate(x)
  assets,items=library()
  return next(i for i in items if assets[i['id']]==str(file))
 if a=='styleCopy':
  copied=deepcopy(p)
  styles.pin(copied,x['style'],x['version'])
  copied['assetNeeds']=brain.initial_needs(copied)
  copied.update(id=uuid.uuid4().hex[:12],name=safe(p['name']+' - '+styles.pinned(copied)['name']),history=[],redo=[],rev=1)
  for k in ('output','progress','styleOverride'):copied.pop(k,None)
  for item in copied['locks']:
   if item.get('pcm'):
    if not re.fullmatch(r'[a-f0-9]{32}\.pcm',item['pcm']):raise ValueError('Invalid audio lock')
    dest=uuid.uuid4().hex+'.pcm'
    shutil.copyfile(PROJ/item['pcm'],PROJ/dest)
    item['pcm']=dest
  remember(copied)
  return summary(copied)
 if a=='styleOverride':
  notes=x['notes'].strip()
  if len(notes)>800:raise ValueError('Use up to 800 characters.')
  p.update(styleOverride=notes,rev=p['rev']+1)
  remember(p)
 elif a=='commit':save(p,x['sheet'],x.get('notes'))
 elif a in ('patch','check'):
  sheet=foundation.patch(p['sheet'],x['edits'])
  if a=='check':
   validate(sheet,p['info'],assets);guard(p['sheet'],sheet,p['locks'])
   return dict(id=p['id'],rev=p['rev'],valid=True)
  if sheet==p['sheet']:raise ValueError('No timeline change')
  save(p,sheet)
 elif a=='checkpoint':
  foundation.checkpoint(p,x['progress']);p['rev']+=1;remember(p)
 elif a in ['undo','redo']:
  key='history' if a=='undo' else 'redo';other='redo' if a=='undo' else 'history'
  if not p[key]:raise ValueError('No more revisions')
  step=p[key].pop();guard(p['sheet'],step['sheet'],p['locks']);p[other].append(snapshot(p));p.update(step);p['rev']+=1;remember(p)
 elif a=='lock':
  s,t=int(x['start']),int(x['end']);layer=x['layer']
  if not 0<=s<t<=p['sheet']['length'] or layer not in ['all','captions','audio','video','effects']:raise ValueError('Invalid selection')
  item=dict(a=s,b=t,layer=layer)
  if layer in ['all','audio']:
   item['pcm']=keep_audio(p,s,t);item['original']=sig(p['sheet'])
  p['locks'].append(item);p['rev']+=1;remember(p)
 elif a=='unlock':
  old=p['locks'].pop(int(x['index']));p['rev']+=1;remember(p)
  if re.fullmatch(r'[a-f0-9]{32}\.pcm',old.get('pcm','')):(PROJ/old['pcm']).unlink(missing_ok=True)
 elif a=='rename':p['name']=safe(x['name']);p['rev']+=1;remember(p)
 elif a=='effect':
  j=deepcopy(p['sheet']);director.addfx(j,x['kind'],x['frame']);save(p,j)
 else:raise ValueError('Unknown action')
 return summary(p)
def upload(h,name,kind,size,mode='screen',fit='fill'):
 global assets,items
 ext=Path(name).suffix.lower()
 folder,allowed={'overlay':('effects',overlays.FORMATS),'reference':('media',['.mp4','.mkv','.mov','.webm','.m4v']),'clip':('media',['.mp4','.mkv','.mov','.webm','.m4v']),'font':('fonts',['.ttf','.otf']),'sound':('audio',['.mp3','.wav','.ogg','.flac','.m4a']),'music':('music',['.mp3','.wav','.ogg','.flac','.m4a'])}[kind]
 if ext not in allowed or not 0<size<(128 if kind in ('clip','reference') else 8)*1024**3:raise ValueError('Unsupported asset format or size')
 d=AS/folder if kind=='overlay' else AS/folder/('References' if kind=='reference' else 'Imported');d.mkdir(parents=True,exist_ok=True)
 target=d/(safe(Path(name).stem)+'-'+uuid.uuid4().hex[:6]+ext)
 with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
  src=Path(tmp)/('input'+ext)
  with src.open('wb') as fp:
   while size:
    part=h.rfile.read(min(1024*1024,size))
    if not part:raise ValueError('Interrupted import')
    fp.write(part);size-=len(part)
  if kind=='overlay':
   target=overlays.ingest(src,d,Path(name).stem.strip()[:80] or 'Overlay',mode,fit,run);src=None
  elif kind=='font':
   from PIL import ImageFont
   ImageFont.truetype(str(src),40)
  elif kind=='reference':
   if probe(src)['seconds']<=0:raise ValueError('Reference has no duration.')
  elif kind=='clip':
   info=probe(src)
   if info['codec']!='h264' or ext!='.mp4' or abs(info['fps']-round(info['fps'],2))>.0001 and min(abs(info['fps']-k*1000/1001) for k in [24,30,60])>.0001:
    target=target.with_suffix('.mp4');transcoded=Path(tmp)/'converted.mp4'
    run(['ffmpeg','-v','error','-i',src,'-vf','fps=30','-c:v','libx264','-crf','15','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-b:a','224k','-movflags','+faststart',transcoded])
    src=transcoded
  else:run(['ffmpeg','-v','error','-i',src,'-t','0.2','-map','0:a:0','-f','null','-'])
  if src:os.replace(src,target)
 with state_lock:assets,items=library()
 return next(it for it in items if assets[it['id']]==str(target))
spec=importlib.util.spec_from_file_location('monitor',ROOT/'engine.py');monitor=importlib.util.module_from_spec(spec);spec.loader.exec_module(monitor)
monitor_key=''
def scrub(p,f):
 global monitor_key
 with frame_lock:
  if statekey(p)!=monitor_key:
   if monitor_key:monitor.reader.close()
   monitor.configure(p['sheet'],assets[p['source']],p['info'],assets);monitor_key=statekey(p)
  v=io.BytesIO();monitor.frame(min(max(0,f),p['sheet']['length']-1)).save(v,format='JPEG',quality=94);return v.getvalue()
def seed():
 global token
 token=secrets.token_urlsafe(22)
seed()
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def answer(self,value,kind='application/json',code=200):
  raw=value if isinstance(value,bytes) else json.dumps(value,allow_nan=False).encode()
  self.send_response(code);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(raw)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Referrer-Policy','no-referrer')
  self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://i.ytimg.com; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'")
  self.end_headers();self.wfile.write(raw)
 def route(self):
  global last_use
  url=urllib.parse.urlsplit(self.path);host='127.0.0.1:'+str(self.server.server_port)
  if self.headers.get('Host')!=host or not url.path.startswith('/'+token+'/') or self.headers.get('Origin','http://'+host)!='http://'+host:raise ValueError('Unknown session')
  last_use=time.monotonic()
  return url.path[len(token)+2:],dict(urllib.parse.parse_qsl(url.query))
 def do_POST(self):
  try:
   k,q=self.route();n=int(self.headers.get('Content-Length',0))
   if self.headers.get('X-Cutroom')!='1':raise ValueError('Request denied')
   if k=='import':return self.answer(upload(self,q['name'],q['kind'],n,q.get('mode','screen'),q.get('fit','fill')))
   if k=='wordart' and 0<n<12000:
    return self.answer(playback.sprite(json.loads(self.rfile.read(n)),assets))
   if k!='api' or n>4000000:raise ValueError('Invalid request')
   x=json.loads(self.rfile.read(n))
   if x.get('op')=='trial':return self.answer(handle(x),'image/jpeg')
   with state_lock:r=handle(x)
   self.answer(r)
  except (ConnectionError,BrokenPipeError):return
  except Exception as e:self.answer(dict(error=str(e)[:600]),code=400)
 def do_GET(self):
  try:
   k,q=self.route()
   if k=='status':return self.answer(dict(status,build='studio-7.1'))
   if k=='live':return self.answer(still or b'','image/jpeg')
   if k=='version':return self.answer(project(q['id'])['rev'])
   if k=='frame':return self.answer(scrub(project(q['id']),int(q['f'])),'image/jpeg')
   if k=='poster':return self.answer(story.thumbnail(q,assets),'image/jpeg')
   if k=='pcm':return self.answer(playback.pcm(q,assets,project),'application/octet-stream')
   if k=='layer':
    if not q['id'].startswith('fx_'):raise ValueError('Select a library effect.')
    return self.answer(playback.strip(assets[q['id']],int(q['slice'])),'image/png')
   if k=='labDemo':file=style_lab.draft_path(q['id'])
   elif k=='selectFile':
    rec=story.catalog()['clips'][q['id']]
    file=story.BASE/(rec['campaign'] or 'Independent')/'Clips'/rec['file']
   elif k=='emblem':
    file=AS/'skull.png'
    if not file.exists():return self.answer(b'','image/png',204)
   elif k=='Outfit.ttf' and not (ROOT/'web'/k).exists():
    file=AS/'fonts'/k
    if not file.exists():return self.answer(b'','font/ttf',204)
   elif k in ('fxposter','fxdemo'):
    if not q['id'].startswith('fx_'):raise ValueError('Choose an imported effect.')
    file=Path(assets[q['id']]).with_name('poster.jpg' if k=='fxposter' else 'demo.mp4')
   elif k=='asset':file=Path(assets[q['id']])
   elif k=='duration':
    duration=float(run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',assets[q['id']]]))
    return self.answer(duration)
   elif k in ['video','strip','memory']:
    d=MEM/ident(q['id']) if k=='memory' else (visualdir if k=='strip' else preview)(project(q['id']))
    file=d/('strip.jpg' if k=='strip' else 'video.mp4')
   else:
    if k and not re.fullmatch('[a-zA-Z0-9_.-]+',k):raise ValueError('Unknown resource')
    file=ROOT/'web'/(k or 'home.html')
   if not file.is_file():raise ValueError('Unavailable')
   size=file.stat().st_size;start=0;end=size-1
   r=re.fullmatch(r'bytes=(\d+)-(\d*)',self.headers.get('Range',''))
   if r:start=int(r[1]);end=min(end,int(r[2] or end))
   if start>end:return self.send_error(416)
   self.send_response(206 if r else 200);self.send_header('Content-Type','video/mp4' if file.suffix.lower()=='.mov' else mimetypes.guess_type(file.name)[0] or 'application/octet-stream')
   self.send_header('X-Content-Type-Options','nosniff');self.send_header('Accept-Ranges','bytes');self.send_header('Content-Length',str(end-start+1))
   if r:self.send_header('Content-Range',f'bytes {start}-{end}/{size}')
   if k=='memory' and q.get('save'):self.send_header('Content-Disposition','attachment; filename="Cutroom-'+ident(q['id'])+'.mp4"')
   if file.suffix in ('.html','.css','.js'):self.send_header('Cache-Control','no-store')
   if file.suffix=='.html':
    self.send_header('Referrer-Policy','no-referrer');self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://i.ytimg.com; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'")
   self.end_headers()
   with file.open('rb') as src:
    src.seek(start)
    while start<=end:
     buf=src.read(min(end+1-start,256*1024))
     if not buf:break
     self.wfile.write(buf);start+=len(buf)
  except (ConnectionError,BrokenPipeError):return
  except Exception as e:self.answer(dict(error=str(e)),code=404)
if __name__=='__main__':
 import socket
 def launch(url):
  for browser in [Path('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'),Path('C:/Program Files/Google/Chrome/Application/chrome.exe')]:
   if browser.exists():
    sp.Popen([str(browser),'--app='+url,'--start-maximized','--no-first-run'],creationflags=sp.CREATE_NO_WINDOW);return
  webbrowser.open(url)
 state=ROOT/'.session'
 if state.exists():
  import urllib.request
  try:
   u=load(state)
   if re.fullmatch(r'http://127\.0\.0\.1:\d+/[A-Za-z0-9_-]+/',u):
    with urllib.request.urlopen(u+'status',timeout=2) as response:previous=json.load(response)
    # Keep active jobs attached to their original window during an upgrade.
    if previous.get('build')=='studio-7.1' or previous.get('busy'):
     if '--headless' not in sys.argv:launch(u)
     sys.exit()
  except Exception:pass
 server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
 url='http://127.0.0.1:'+str(server.server_port)+'/'+token+'/'
 state.write_text(url)
 last_use=time.monotonic()
 def idle():
  while True:
   time.sleep(30)
   if time.monotonic()-last_use>300 and not status['busy']:
    if ai_center.accounts.pending:ai_center.accounts.check_login(True)
    server.shutdown()
    if monitor_key:monitor.reader.close()
    if state.exists() and load(state)==url:state.unlink(missing_ok=True)
    return
 threading.Thread(target=idle,daemon=True).start()
 if '--headless' not in sys.argv:launch(url)
 server.serve_forever()
