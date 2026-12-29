from pathlib import Path
import overlays,combos
import hashlib,json,math,os,re,subprocess as sp,tempfile,shutil,time,sys,threading,uuid
from fractions import Fraction
from PIL import Image
import numpy as np
ROOT=Path(__file__).resolve().parent
AS=ROOT/'assets';PROJ=ROOT/'Projects';MEM=ROOT/'Memory';CACHE=ROOT/'Preview'
for d in [MEM,PROJ,CACHE,AS/'music',AS/'media',AS/'audio',AS/'fonts']:d.mkdir(parents=True,exist_ok=True)
def effect_presets():
 file=AS/'presets.json'
 return read(file) if file.is_file() else []
def run(args,**kw):
 r=sp.run([str(x) for x in args],stdout=sp.PIPE,stderr=sp.PIPE,**kw)
 if r.returncode: raise ValueError((r.stderr.decode('utf8','replace') or 'Media operation failed')[-480:])
 return r.stdout
def load(p):return Path(p).read_text(encoding='utf-8-sig')
def read(p):return json.loads(load(p))
def write(p,obj):
 tmp=p.with_suffix('.'+uuid.uuid4().hex+'.tmp')
 try:
  with tmp.open('w',encoding='utf-8') as f:
   json.dump(obj,f,ensure_ascii=False,indent=1,allow_nan=False)
   f.flush();os.fsync(f.fileno())
  os.replace(tmp,p)
 finally:tmp.unlink(missing_ok=True)
def sig(x):
 return hashlib.sha256(json.dumps(x,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()[:24]
def safe(s):return re.sub('[^A-Za-z0-9 _.-]','',s).strip(' .')[:75] or 'Cut'
def probe(path):
 streams=json.loads(run(['ffprobe','-v','error','-show_entries','stream=codec_type,width,height,r_frame_rate,avg_frame_rate,nb_frames,duration,codec_name:stream_side_data=rotation:format=duration','-of','json',path]))
 v=next((s for s in streams['streams'] if s['codec_type']=='video'),None)
 if not v:raise ValueError('Choose a video with a readable picture.')
 fps=float(Fraction(v.get('avg_frame_rate','0/1') if v.get('avg_frame_rate')!='0/0' else v['r_frame_rate']))
 w,h=v['width'],v['height']
 if any(row.get('rotation',0)%180 for row in v.get('side_data_list',[])):w,h=h,w
 return dict(w=w,h=h,fps=fps,seconds=float(v.get('duration') or streams['format']['duration']),audio=any(s['codec_type']=='audio' for s in streams['streams']),codec=v['codec_name'],count=int(v.get('nb_frames',0)))
def library():
 assets={};items=[]
 for kind,folder in [('sound','audio'),('music','music'),('font','fonts'),('clip','media')]:
  for p in sorted((AS/folder).rglob('*')):
   if not p.is_file() or p.suffix.lower() not in {'sound':('.wav','.mp3','.ogg','.m4a','.flac'),'music':('.wav','.mp3','.ogg','.m4a','.flac'),'font':('.otf','.ttf'),'clip':('.mp4','.mov','.mkv','.webm','.m4v')}[kind]:continue
   key=kind+'_'+sig(p.relative_to(AS).as_posix())
   if folder=='audio' and p.parent==AS/'audio' and p.name in ['Bell.wav','Miss.wav','Wipe.wav','End1.wav','Tap.wav']:key=p.name
   assets[key]=str(p)
   items.append(dict(id=key,name={'End1.wav':'Closing impact','Bell.wav':'Correct • bell','Miss.wav':'Miss • impact','Wipe.wav':'Scratch wipe','Tap.wav':'Typing taps'}.get(key,p.stem),kind=kind,group=p.parent.name))
 for path,item in overlays.catalog(AS/'effects'):
  assets[item['id']]=path;items.append(item)
 return assets,items
def stock(info):
 length=max(2,int(info['seconds']*60))
 w,h=info['w'],info['h'];pt=[w/2,h/2,min(w*4/3,h)]
 return dict(length=length,shots=[[0,length,0,1,[[0,*pt],[length,*pt]]]],audio=[[0,0,length/60]] if info['audio'] else [],bed=[[0,0]],tints=[],sounds=[],split=[],captions=[],shake=[],punch=[],wipes=[],finish=length,skull=False)
def intervals(j):
 if 'colorStrength' in j:yield 'grade',0,j['length'],j['colorStrength']
 yield from combos.parts(j)
 for key in ['shots','tints','wipes','captions','shake','punch','sounds','split','audio','overlays']:
  for e in j.get(key,[]):
   if key in ('shots','punch','split','overlays'):a,b=e[:2]
   if key=='tints':a,b=e[0],e[0]+e[2]
   if key=='wipes':a,b=e-8,e+28
   if key=='captions':a,b=math.floor(e[0]*60),math.ceil(e[1]*60)
   if key=='shake':a,b=e[0],e[0]+16
   if key=='sounds':a,b=math.floor((e[0]-e[2])*60),math.ceil((e[0]-e[2]+e[4])*60)
   if key=='audio':a,b=math.floor(e[0]*60),math.ceil((e[0]+e[2]-e[1])*60)
   yield key,a,b,e
 if j['finish']<j['length']:yield 'finish',j['finish'],j['length'],[j['finish'],j['skull'],j['length']]
 if j.get('hold'):yield 'hold',j['hold'][0],j['length'],j['hold']
 if j.get('split_hit')!=None:yield 'split',j['split_hit'],j['split_hit']+14,['hit',j['split_hit']]
 yield 'bed',0,j['length'],j['bed']
def section(j,a,b,layer='all'):
 groups={'video':('shots','split','hold','punch','shake'),'effects':('grade','tints','wipes','finish','overlays'),'audio':('audio','sounds','bed'),'captions':('captions',)}
 return [(k,e) for k,s,t,e in intervals(j) if s<b and t>a and (layer=='all' or k in groups.get(layer,()) or k=='combo_'+layer or (layer=='effects' and k.startswith('combo_') and k!='combo_audio'))]
def guard(old,new,locks):
 for item in locks:
  a,b,l=item['a'],item['b'],item['layer']
  if new['length']<b or section(old,a,b,l)!=section(new,a,b,l):raise ValueError(f'Locked {l} • {a/60:.2f}–{b/60:.2f}s. Unlock that span before changing overlapping items.')
def validate(j,info,assets):
 def check(cond,msg='Invalid timeline data'):
  if not cond:raise ValueError(msg)
 def numbers(*z):check(all(type(a) in (float,int) and math.isfinite(a) for a in z))
 def at(x):check(type(x)==int and 0<=x<=n,'Use whole frame numbers inside the timeline.')
 if 'colorStrength' in j:
  numbers(j['colorStrength']);check(0<=j['colorStrength']<=150)
 combos.validate(j,assets)
 n=j['length'];at(n);check(1<n<=max(60*600,int(info['seconds']*120)+600));at(j['finish'])
 overlays.validate(j.get('overlays',[]),assets,n)
 check(type(j['skull'])==bool)
 if 'split_hit' in j:at(j['split_hit'])
 if j.get('hold'):
  at(j['hold'][0]);check(type(j['hold'][1])==int and 0<=j['hold'][1]<info['seconds']*info['fps'])
 last=0
 for a,b,k,speed,keys in j['shots']:
  at(a);at(b);numbers(speed,k)
  check(last==a and a<b and len(keys)>0 and speed>=0 and k>=0,'Shots must cover the timeline without gaps.')
  check(int(k+(b-a-1)*info['fps']*speed/60+1e-5)<(info['count'] or math.ceil(info['seconds']*info['fps'])),'Shot extends past the last source frame.')
  last=b;prev=-1
  for f,x,y,h in keys:
   numbers(f,x,y,h);check(f>prev and h>=8 and 0<=x<=info['w'] and 0<=y<=info['h'],'Invalid camera keyframe.');prev=f
 check(last==n)
 for a,b,y,size,words in j['captions']:
  numbers(a,b,y,size);check(0<=a<b<=n/60+.03 and .01<=y<=.99 and 8<=size<=125 and 0<len(words)<1300,'Check caption duration, size and position.')
  check(len(words.split('|'))<=4)
  for line in words.split('|'):
   check(line.strip())
   for token in line.split():
    t,col,w=token.split(':',2);color,_,face=col.partition('.')
    check(a-.03<=float(t)<b and 0<len(w)<=64 and color in ['w','c','r','y','o','g','b','p'],'Use time:color.face:word for each word.')
    check(face in ['','main','i','wide','serif','race','strong','tremor','hit','script','note'] or (face.startswith('font_') and face in assets),'Unknown font.')
 for f,c,size in j['tints']:at(f);check(c in ('green','red') and type(size)==int and 1<=size<=300)
 for f in j['wipes']:at(f)
 for a,z in j['shake']:at(a);numbers(z);check(0<=z<=60)
 for a,b,z in j.get('punch',[]):at(a);at(b);numbers(z);check(a<b and .5<=z<=3)
 for a,b,*c in j['split']:
  at(a);at(b);numbers(*c);check(a<b and len(c)==6 and all(8<=h<=min(info['h'],info['w']/1.5) for h in c[2::3]),'Split crop outside image.')
 for atime,start,end in j['audio']:
  numbers(atime,start,end);check(0<=atime<n/60 and 0<=start<end<=info['seconds']+.05 and end-start+atime<=n/60+.04,'Audio lies outside source or timeline.')
 check(j['bed'])
 for t,db in j['bed']:numbers(t,db);check(-96<=db<=12)
 for t,id,offset,db,limit in j['sounds']:
  numbers(t,offset,db,limit);check(id in assets and Path(assets[id]).suffix.lower() in ['.mp3','.wav','.m4a','.ogg','.flac'] and 0<=t<=n/60 and -80<=db<=0 and 0<=offset<limit<=max(600,n/60),'Invalid sound, length, or level.')
def statekey(p):
 frozen=[l['pcm'] for l in p.get('locks',[]) if 'pcm' in l and l.get('original')!=sig(p['sheet'])]
 return sig([p['source'],p['sheet'],*frozen,*encoder_key(p)])
def normalized(snd,n):
 return run(['ffmpeg','-v','error','-i',snd,'-af',f'loudnorm=I=-14:TP=-1.5:LRA=8,aresample=48000,atrim=end_sample={n*800},asetpts=N/SR/TB','-ar','48000','-ac','2','-f','s16le','-'])
def locked_pcm(p,pcm):
 n=p['sheet']['length']*3200
 buf=bytearray(pcm[:n].ljust(n,b'\x00'))
 for lock in p['locks']:
  if 'pcm' in lock:
   if not re.fullmatch(r'[a-f0-9]{32}\.pcm',lock['pcm']):raise ValueError('Invalid audio lock')
   buf[lock['a']*3200:lock['b']*3200]=(PROJ/lock['pcm']).read_bytes()
 return bytes(buf)
def encoder_key(p):
 return ['nvenc-p5-16-nvdec'] if p.get('_encoder')=='gpu' else []
def encoder_args(mode,threads):
 if mode=='gpu':return ['-c:v','h264_nvenc','-preset','p5','-rc','vbr','-cq','16','-b:v','0']
 if mode!='cpu':raise ValueError('Select CPU or NVIDIA GPU')
 return ['-c:v','libx264','-preset','veryfast','-crf','15','-threads',str(threads)]
def chunkkey(p,a,b):
 j=p['sheet'];return sig([p['source'],a,b,*encoder_key(p),*(section(j,a,b,k) for k in ['video','effects','captions'])])
def chunks(p):
 n=p['sheet']['length']
 for f in range(0,n,120):
  stop=min(n,f+120);yield f,stop,CACHE/(chunkkey(p,f,stop)+'.mp4')
def render(p,assets,out,notify,master=None):
 import engine
 job=p['sheet'];info=p['info'];source=assets[p['source']]
 validate(job,info,assets)
 engine.configure(job,source,info,assets)
 engine.reader.cuda=p.get('_encoder')=='gpu' and info['codec'] in ('h264','hevc','vp9')
 engine.reader.fallback=False
 timing=time.monotonic()
 n=job['length'];pieces=list(chunks(p))
 total=sum(b-a for a,b,c in pieces if not c.exists())
 done=0
 with tempfile.TemporaryDirectory(dir=CACHE) as temp:
  temp=Path(temp)
  try:
   for a,b,dest in pieces:
    if dest.exists():continue
    part=temp/'v.mp4'
    enc=sp.Popen(['ffmpeg','-loglevel','error','-f','rawvideo','-s','720x960','-framerate','60','-pix_fmt','rgb24','-i','-','-an',*encoder_args(p.get('_encoder','cpu'),5),'-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-vf','scale=out_color_matrix=bt709','-video_track_timescale','60000',str(part)],stdin=sp.PIPE)
    try:
     for f in range(a,b):
      if f%4==0:notify('Rendering frames',.04+.82*done/max(total,1),f)
      picture=engine.frame(f)
      if f%15==0 and hasattr(notify,'live'):notify.live(f,picture)
      enc.stdin.write(picture.tobytes());done+=1
    finally:
     try:enc.stdin.close()
     finally:enc.wait()
    if enc.returncode:raise ValueError('Video encoder failed')
    os.replace(part,dest)
  finally:engine.reader.close()
  composed=time.monotonic()
  notify('Mixing sound',.87,n-1)
  snd=temp/'mix.wav';engine.mix(snd)
  manifest=temp/'list.txt'
  manifest.write_text(''.join("file '../"+c.name+"'\nduration %.9f\n"%((b-a)/60) for a,b,c in pieces))
  output=temp/'out.mp4'
  mixed=time.monotonic()
  notify('Assembling video',.91,n-1)
  pcm=locked_pcm(p,normalized(snd,n))
  # FFmpeg treats # in a manifest's absolute URL as a fragment when resolving chunks.
  run(['ffmpeg','-v','error','-f','concat','-safe','0','-i',manifest.name,'-f','s16le','-ar','48000','-ac','2','-i','-','-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-b:a','224k','-t',str(n/60),'-movflags','+faststart',output.name],input=pcm,cwd=temp)
  notify('Checking export',.97,n-1)
  v=probe(output)
  if v['count']!=n or not v['audio']:raise ValueError('Incomplete export')
  run(['ffmpeg','-v','error','-xerror','-i',output,'-f','null','-'])
  os.replace(output,out)
  return dict(compositeEncode=round(composed-timing,3),mix=round(mixed-composed,3),
              muxVerify=round(time.monotonic()-mixed,3),decoder='cached' if total==0 else 'CPU fallback' if engine.reader.fallback else 'NVDEC' if engine.reader.cuda else 'CPU')
def visuals(path,folder,n,start=None):
 inp=['-i',path] if start is None else ['-ss',str(start),'-t',str(n/60),'-i',path]
 folder.mkdir(exist_ok=True,parents=True)
 if not (folder/'strip.jpg').exists():
  run(['ffmpeg','-v','error',*inp,'-vf',f'fps={60*40/n},scale=48:72:force_original_aspect_ratio=increase,crop=48:72,tile=40x1:nb_frames=40','-frames:v','1','-q:v','3','-y',folder/'strip.jpg'])
 if not probe(path)['audio']:return
 x=np.frombuffer(run(['ffmpeg','-v','error',*inp,'-vn','-ar','6000','-ac','1','-f','f32le','-']),'<f4')
 x=np.pad(x,(0,(-len(x))%1300))
 if len(x):
  y=np.sqrt(np.mean(x.reshape(1300,-1)**2,axis=1))
  write(folder/'wave.json',(np.clip(y/max(np.quantile(y,.995),.0001),0,1)**.64*100).astype(int).tolist())
