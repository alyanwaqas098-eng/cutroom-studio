"""Local campaign catalog, reusable episode indexes and source-linked selects."""
from core import *
from collections import Counter
from bisect import bisect_left
from copy import deepcopy
from functools import lru_cache
import director,datetime
import evidence,styles
BASE=ROOT/'Campaigns'
INDEX=BASE/'Footage'
INBOX=AS/'media'/'Inbox'
for folder in (BASE,INDEX,INBOX):folder.mkdir(exist_ok=True)
DB=BASE/'library.json'
STAGES=['Selected','Editing','Review','Delivered']
lock=threading.RLock()
thumbs=threading.BoundedSemaphore(3)
def catalog():
 return read(DB) if DB.exists() else dict(campaigns={},links={},pins={},clips={})
def uid():return uuid.uuid4().hex[:12]
def source(k,assets):
 if not re.fullmatch('clip_[a-f0-9]{24}',k) or k not in assets or not Path(assets[k]).is_file():raise ValueError('Source missing. Restore the original file in Media.')
 return Path(assets[k])
def fingerprint(path):
 return evidence.fingerprint(path)
def indexpath(k):return INDEX/(k+'.json')
def current(k,path):
 return evidence.index_matches(INDEX,k,fingerprint(path))
def index(k,assets):
 path=source(k,assets)
 if not current(k,path):raise ValueError('Analyze this source in Clip Finder first.')
 return read(indexpath(k))
def campaign(db,id):
 if not id:return None
 if id not in db['campaigns']:raise ValueError('Campaign not found.')
 return db['campaigns'][id]
def span(x,info):
 a=round(float(x['a']),3);b=round(float(x['b']),3)
 if not 0<=a<b<=info['seconds']+.002 or b-a<.1:raise ValueError('Choose at least 0.1 seconds within the source.')
 return a,min(info['seconds'],b)
def caption(s,limit=90):return ' '.join(str(s).split())[:limit]
def group(words,duration):
 rows=[];g=[]
 def push():
  if not g:return
  start=max(0,g[0][0]);end=min(duration,max(start+.08,g[-1][1]))
  if start<end:
   rows.append(dict(a=start,b=round(end,3),text=' '.join(o[2] for o in g),confidence=round(sum(o[3] for o in g)/len(g),2)))
  g.clear()
 for w in words:
  if g and (w[0]-g[-1][1]>.68 or w[0]-g[0][0]>6.5 or g[-1][2].endswith(('.','?','!'))):push()
  g.append(w)
 push()
 return rows
STOP=set('have that with your from know like just them they this would were there gonna going want their what will about dont some then think into when here only really could because come more right yeah been thats guys youve should well does make where back very doing'.split())
STOP.update('okay time good look hold best youre said great never gonna thats gotta stop lets love need well these those people guys down always much telling doing please thing wait thank something still gonna cant hope feel ready before after take keep give over even than same again everyone everything anything anyone being didnt didnt dont some'.split())
def terms(t):
 return {s for s in re.findall(r"\w{4,}",t.lower().replace("'","")) if s not in STOP}
def links(rows,a,b):
 selected=[q for q in rows if q['b']>a and q['a']<b]
 keys=terms(' '.join(q['text'] for q in selected))
 frequency=Counter(s for r in rows for s in terms(r['text']) if s in keys)
 matches=[]
 for r in rows:
  if r['b']>a-.3:continue
  shared=terms(r['text'])&keys
  if not shared or (len(shared)==1 and min(frequency[s] for s in shared)>max(5,len(rows)*.025)):continue
  weight=sum(math.log(1+len(rows)/frequency[s]) for s in shared)
  matches.append((weight,r['a'],dict(a=r['a'],b=r['b'],text=r['text'],shared=sorted(shared))))
 return [m[2] for m in sorted(matches,key=lambda x:(-x[0],-x[1]))[:3]]
def rank(rows,cuts,peaks,duration,target=35,brief=''):
 # Score contiguous speech spans. The shortlist is an editorial aid, never a view prediction.
 options=[];tags=terms(brief)
 for i,r in enumerate(rows):
  a=max(0,r['a']-.16);parts=[]
  for n in range(i,min(len(rows),i+60)):
   row=rows[n]
   if n>i and row['a']-rows[n-1]['b']>3.2:break
   b=min(duration,row['b']+.22);length=b-a
   if length>max(12,target*1.55):break
   parts.append(row)
   if length<min(10,target*.47,duration*.65):continue
   text=' '.join(x['text'] for x in parts)
   if b<duration-.1 and n+1<len(rows):b=min(b,max(row['b'],rows[n+1]['a']-.025))
   if i and rows[i-1]['b']<=r['a']:a=max(a,rows[i-1]['b'])
   nc=bisect_left(cuts,b)-bisect_left(cuts,a)
   peak=bisect_left(peaks,b)-bisect_left(peaks,a)
   questions=[x for x in parts if '?' in x['text']]
   pivot=re.search(r'\b(but|unless|instead|except|until|never|suddenly|actually|finally|however)\b',text,re.I)
   complete=row['text'].endswith(('.','!','?'))
   answer=any(q['b']<row['a'] for q in questions)
   matched=tags&terms(text)
   quality=sum(q['confidence'] for q in parts)/len(parts)
   stakes=bool(re.search(r'\b(trust|promise|deal|lose|eliminat\w*|prize|vote|win|risk|bet)\b',text,re.I))
   resolved=answer and complete and not row['text'].endswith('?') and questions[0]['a']-a<length*.42
   score=(1.25*stakes+1.15*resolved-.9*row['text'].endswith('?')+2.4*answer+1.2*bool(questions)+1.25*bool(pivot)+.9*complete+.8*('!' in text)+min(nc,5)*.18+
          min(peak,3)*.25+quality+min(3,len(matched))*1.2-abs(length-target)/target*3.3-
          .85*bool(re.match(r'^(and|so|because|then)\b',r['text'],re.I))-.8*(not complete))
   if n+1==len(rows) or rows[n+1]['a']-row['b']>.4:score+=.65
   hook=(questions or parts)[0]
   why=[]
   if matched:why.append('Brief • '+', '.join(sorted(matched)[:3]))
   if questions:why.append('Question + follow-up' if answer else 'Question')
   if stakes:why.append('Stakes language')
   if resolved:why.append('Question followed by a complete line')
   if pivot:why.append('Contrast in dialogue')
   if peak:why.append('Audio peak')
   why.append(str(nc)+' scene changes')
   options.append((score,dict(a=round(a,3),b=round(b,3),title=caption(hook['text'],75),hook=hook['a'],why=why,text=caption(text,220),last=row['text'],kind='Speech')))
 winners=[];known=[]
 for score,x in sorted(options,key=lambda p:-p[0]):
  if any(min(v['b'],x['b'])-max(v['a'],x['a'])>0 for v in winners):continue
  if any(len(terms(x['text'])&old)/max(1,len(terms(x['text'])|old))>.72 for old in known):continue
  x['related']=links(rows,x['a'],x['b'])
  winners.append(x);known.append(terms(x['text']))
  if len(winners)>=24:break
 # Also include sustained nonverbal action that a speech-only search would miss.
 for center in sorted(set(cuts+peaks),key=lambda t:-(bisect_left(cuts,t+6)-bisect_left(cuts,t-6))):
  if len(winners)>=24:break
  a=max(0,center-min(target*.42,12));b=min(duration,a+target)
  if b-a<3 or any(min(b,v['b'])>max(a,v['a']) for v in winners):continue
  if rows and any(a<=r['a']<b for r in rows):continue
  nc=bisect_left(cuts,b)-bisect_left(cuts,a)
  if not nc and not peaks:continue
  winners.append(dict(a=round(a,3),b=round(b,3),title='Review action at '+clock(center),hook=center,why=[str(nc)+' scene changes','Check picture and sound'],text='',last='',kind='Visual',related=[]))
  if len(winners)>=24:break
 if not winners and duration>=.1 and duration<=target*1.55:
  winners.append(dict(a=0,b=round(duration,3),title='Review full source',hook=0,why=['Short source'],text='',kind='Manual',related=[]))
 return winners
def clock(t):return '%02d:%02d'%(int(t)//60,int(t)%60)
def analyze(k,assets,notify,watch):
 path=source(k,assets);fp=fingerprint(path)
 if current(k,path):return 'Reused footage memory'
 info=probe(path)
 data=director.analysis(dict(source=k,info=info),assets,notify,watch)
 notify('Measuring sound levels',.81,0)
 peaks=[];levels=[]
 if info['audio']:
  proc=sp.Popen(['ffmpeg','-v','error','-nostdin','-i',str(path),'-vn','-ar','8000','-ac','1','-f','s16le','-'],stdout=sp.PIPE)
  watch(proc)
  try:
   while True:
    v=proc.stdout.read(4000)
    if not v:break
    y=np.frombuffer(v,'<i2').astype(float)
    levels.append(round(float(20*np.log10(1e-6+np.sqrt(np.mean(y*y))/32768)),1))
    if len(levels)%120==0:notify('Measuring sound levels',min(.94,.81+.13*len(levels)/4/info['seconds']),0)
   if proc.wait():raise ValueError('Could not read audio')
  finally:
   if proc.poll() is None:proc.kill();proc.wait()
   proc.stdout.close();watch(None)
  if levels:
   threshold=max(-35,float(np.quantile(levels,.88)))
   for i,v in enumerate(levels):
    if v>=threshold and v==max(levels[max(0,i-4):i+5]) and (not peaks or i/4>peaks[-1]+1.1):peaks.append(i/4)
 notify('Indexing dialogue and scenes',.96,0)
 rows=group(data['words'],info['seconds'])
 if fp!=fingerprint(path):raise ValueError('Source changed while scanning. Analyze it again.')
 write(indexpath(k),dict(source=k,info=info,rows=rows,cuts=data['cuts'],peaks=peaks,faces=len(data['faces']),wordCount=len(data['words']),device=data.get('device','cached'),fingerprint=fp))
 (INDEX/(k+'.stamp')).write_text(fp+':'+evidence.PROFILE)
 return f"Indexed {len(rows)} dialogue passages and {len(data['cuts'])} cuts"
def reviewfile(data,cam):
 return INDEX/('review-'+sig([data['source'],data['fingerprint'],(cam or {}).get('id'),(cam or {}).get('brief'),(cam or {}).get('notes'),data['editorial'],data['duration'],data.get('board',{}).get('brief'),data.get('board',{}).get('cast')])+'.json')
def detail(x,assets):
 k=x['source'];path=source(k,assets);db=catalog();cam=campaign(db,x.get('campaign'))
 style=styles.pick_style(x,cam)
 sc=styles.catalog()
 v=styles.resolve(sc,style)
 pin=styles.pin_key(style,x.get('campaign'),k)
 target=int(x.get('duration') or (cam or {}).get('duration',35))
 if not 12<=target<=90:raise ValueError('Target duration must be 12–90 seconds.')
 data=index(k,assets) if current(k,path) else None
 info=data['info'] if data else probe(path)
 res=dict(info=info,source=k,editorial=dict(id=style,version=v['version'],story=v['story'],avoid=v['avoid'],lessons=v['lessons'],globalNotes=sc['globalNotes']),queue=db.get('queues',{}).get(pin,[]),pins=db['pins'].get(pin,[]),indexed=bool(data),rows=[],cuts=[],peaks=[],picks=[],duration=target)
 if data:
  res.update(data)
  if 'at' in x:
   t=float(x['at'])
   res['earlier']=links(data['rows'],max(0,t-2),t+6)
   return res
  res['picks']=rank(data['rows'],data['cuts'],data['peaks'],info['seconds'],target,(cam or {}).get('brief',''))
  res['board']=db.get('director',{}).get(pin,{})
  path=reviewfile(res,cam)
  if path.exists():res['review']=read(path)
  import narrative
  narrative.enrich(res,db,style,x.get('campaign'),k)
 return res
def create_range(x,assets,info):
 k=x['source'];a,b=span(x,info);uid0=uid()
 frames=math.floor((b-a)*60+1e-6);fps=info['fps']
 if info['count']:frames=min(frames,int((info['count']/fps-a)*60+.001))
 if frames<2:raise ValueError('Range too short.')
 j=stock(info);j.update(length=frames,finish=frames)
 j['shots'][0][1]=frames;j['shots'][0][2]=a*fps;j['shots'][0][-1][-1][0]=frames
 if j['audio']:j['audio']=[[0,a,round(a+frames/60,7)]]
 validate(j,info,assets)
 return dict(id=uid0,source=k,name=caption(x['name'],72) or 'Select '+clock(a),sheet=j,info=info,locks=[],history=[],redo=[],rev=1,notes='Original range '+clock(a)+' – '+clock(b),origin=[a,round(a+frames/60,7)])
def extract(x,assets,notify,watch):
 src=source(x['source'],assets);info=probe(src)
 with lock:style=styles.pick_style(x,campaign(catalog(),x.get('campaign')))
 rows=x['rows']
 if not 1<=len(rows)<=24:raise ValueError('Select 1–24 clips.')
 dest=BASE/(x.get('campaign') or 'Independent')/'Clips';dest.mkdir(parents=True,exist_ok=True)
 for i,row in enumerate(rows):
  a,b=span(row,info)
  key=uid();name=safe(row['name'])[:53]+'-'+key[:6]+'.mp4'
  notify('Extracting '+str(i+1)+' of '+str(len(rows)),i/len(rows),0)
  with tempfile.TemporaryDirectory(dir=dest) as folder:
   tmp=Path(folder)/'part.mp4'
   proc=sp.Popen(['ffmpeg','-v','error','-nostdin','-ss',str(a),'-i',str(src),'-t',str(b-a),'-map','0:v:0','-map','0:a:0?','-c:v','libx264','-crf','15','-preset','veryfast','-threads','4','-pix_fmt','yuv420p','-c:a','aac','-b:a','224k','-movflags','+faststart',str(tmp)],stderr=sp.PIPE)
   watch(proc)
   try:
    err=proc.communicate()[1]
    if proc.returncode:raise ValueError('Extraction failed. '+err.decode('utf8','replace')[-180:])
   finally:watch(None)
   v=probe(tmp)
   if abs(v['seconds']-(b-a))>max(.15,2/info['fps']) or v['audio']!=info['audio']:raise ValueError('Output length or sound did not match.')
   notify('Checking extracted clip',(i+.95)/len(rows),0)
   with lock:
    db=catalog();os.replace(tmp,dest/name)
    db['clips'][key]=dict(style=style,id=key,campaign=x.get('campaign') or '',source=x['source'],a=a,b=b,name=caption(row['name']),file=name)
    write(DB,db)
 return f'Extracted {len(rows)} unedited clips'
def workspace(assets,items,projects,preview):
 db=catalog();clips=[]
 for it in items:
  if it['kind']=='clip':
   k=it['id'];p=Path(assets[k])
   if p.is_file():clips.append(dict(**it,indexed=current(k,p),stamp=p.stat().st_mtime))
 for p in projects:
  j=p['sheet']
  p['duration']=j['length']/60;p['cover']=(j['shots'][0][2]/p['info']['fps'])+min(.4,p['duration']*.3)
  p['ready']=(preview(p)/'video.mp4').is_file()
  p.update(style=styles.key(p),styleVersion=p.get('styleVersion',1))
  p.update(db['links'].get(p['id'],dict(campaign='',stage='Editing')))
  for field in list(p):
   if field not in ('id','name','source','rev','duration','stamp','campaign','stage','origin','cover','ready','style','styleVersion'):p.pop(field)
 return dict(db=db,projects=projects,sources=sorted(clips,key=lambda c:(c['group'] not in ('Inbox','Episodes'),-c['stamp'])),stages=STAGES)
def change(x,assets):
 with lock:
  db=catalog();a=x['op'];cam=x.get('campaign') or '';c=campaign(db,cam)
  style=styles.pick_style(x,c)
  if a=='campaignNotes':
   if not c:raise ValueError('Select a campaign.')
   c['notes']=str(x['notes']).strip()[:2000]
   result=True
  elif a=='campaign':
   name=caption(x.get('name'),70);duration=int(x.get('duration',35))
   if not name or not 12<=duration<=90:raise ValueError('Give the campaign a name and target of 12–90 seconds.')
   if not cam:cam=uid()
   db['campaigns'][cam]=dict(style=style,notes=(c or {}).get('notes',''),id=cam,name=name,brief=caption(x.get('brief',''),1200),duration=duration,due=caption(x.get('due',''),10),archived=bool(x.get('archived')),sources=(c or {}).get('sources',[]))
   result=cam
  elif a=='assign':
   if not re.fullmatch('[a-z0-9_-]{1,60}',x['id']) or x['stage'] not in STAGES:raise ValueError('Check the project and stage.')
   p=read(PROJ/(x['id']+'.json'))
   if styles.key(p)!=style:raise ValueError('Choose a campaign in the same style or make a style copy.')
   db['links'][p['id']]=dict(campaign=cam,stage=x['stage'])
   if c and p['source'] not in c['sources']:c['sources'].append(p['source'])
   result=True
  else:
   k=x['source'];path=source(k,assets)
   if c and k not in c['sources']:c['sources'].append(k)
   pin=styles.pin_key(style,cam,k)
   if a=='saveQueue':
    if len(x['rows'])>24:raise ValueError('Queue holds up to 24 moments.')
    rows=[]
    for row in x['rows']:
     a0,b0=float(row['a']),float(row['b'])
     if not 0<=a0<b0<1e8:raise ValueError('Invalid range.')
     rows.append(dict(a=a0,b=b0,name=caption(row['name'],72)))
    db.setdefault('queues',{})[pin]=rows
    result=True
   elif a=='attach':result=True
   elif a=='pin':
    begin,end=span(x,probe(path))
    mark=dict(id=uid(),a=begin,b=end,name=caption(x.get('name',''),120) or 'Moment '+clock(begin),tag=caption(x.get('tag','Moment'),25))
    db['pins'].setdefault(pin,[]).append(mark);result=mark
   elif a=='favoritePin':
    match=next((row for row in db['pins'].get(pin,[]) if row['id']==x['pin']),None)
    if match is None:raise ValueError('Moment unavailable. Refresh the episode.')
    match['favorite']=not match.get('favorite',False)
    result=match['favorite']
   elif a=='unpin':
    db['pins'][pin]=[p for p in db['pins'].get(pin,[]) if p['id']!=x['pin']];result=True
   elif a=='selects':
    info=probe(path)
    if not 1<=len(x['rows'])<=24:raise ValueError('Select between one and 24 ranges.')
    projects=[create_range(dict(row,source=k),assets,info) for row in x['rows']]
    result=[]
    for p in projects:
     styles.pin(p,style)
     import brain
     p['assetNeeds']=brain.initial_needs(p)
     write(PROJ/(p['id']+'.json'),p);result.append(p['id'])
     db['links'][p['id']]=dict(campaign=cam,stage='Selected')
    db.setdefault('queues',{})[pin]=[]
   else:raise ValueError('Unknown campaign action')
  write(DB,db)
  return result
@lru_cache(75)
def poster(path,stamp,t):
 with thumbs:
  return run(['ffmpeg','-nostdin','-v','error','-ss',t,'-threads','2','-i',path,'-frames:v','1','-vf','scale=512:288:force_original_aspect_ratio=increase,crop=512:288','-q:v','4','-f','image2pipe','-vcodec','mjpeg','-'])
def thumbnail(q,assets):
 src=source(q['id'],assets);t=float(q.get('t',0))
 if not 0<=t<864000:raise ValueError('Invalid time')
 return poster(src,fingerprint(src),round(t,2)) or poster(src,fingerprint(src),0)
