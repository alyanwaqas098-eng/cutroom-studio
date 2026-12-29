"""Local 60 fps portrait compositor. Inputs are a source video and an authored cut sheet."""
import overlays,combos
from pathlib import Path
import subprocess as sp, numpy as np, math, json, sys, os, tempfile, wave
from PIL import Image,ImageDraw,ImageFilter,ImageFont,ImageOps,ImageEnhance
from functools import lru_cache
from fractions import Fraction
root=Path(__file__).resolve().parent/'assets'
W,H,rate=720,960,48000
def configure(sheet,path,info,assets):
 global source,job,fps,sw,sh,frames,media,reader,styles,largeSource
 largeSource=info['seconds']>150
 source=Path(path);job=sheet;sw,sh,fps=info['w'],info['h'],info['fps'];frames=job['length'];media=assets
 reader.close();reader=Frames();contents.clear()
 for key,val in media.items():
  if key.startswith('font_'):styles[key]=(val,0,2,1,0)

def decode(file,stereo=True):
 return np.frombuffer(sp.check_output(['ffmpeg','-loglevel','error','-i',str(file),'-vn','-ar','48000','-ac','2' if stereo else '1','-f','f32le','-']),'<f4').reshape(-1,2 if stereo else 1)
@lru_cache(16)
def short_sample(path,stamp,limit):
 return sound_samples(path,limit)
def sound_samples(path,limit):
 return np.frombuffer(sp.check_output(['ffmpeg','-v','error','-i',path,'-t',str(limit),'-vn','-ar','48000','-ac','2','-f','f32le','-']),'<f4').reshape(-1,2)
def cue_samples(path,stamp,limit):
 return short_sample(path,stamp,limit) if limit<=5 else sound_samples(path,limit)
def mix(file):
 x=decode(source) if job["audio"] and not largeSource else None;out=np.zeros((frames*800,2))
 for timeline,start,stop in job['audio']:
  s=round(timeline*rate)
  if largeSource:
   samples=sp.check_output(['ffmpeg','-loglevel','error','-ss',str(start),'-i',str(source),'-t',str(stop-start),'-vn','-ar','48000','-ac','2','-f','f32le','-'])
   seg=np.frombuffer(samples,'<f4').reshape(-1,2)[:len(out)-s].copy()
  else:seg=x[round(start*rate):round(stop*rate)][:len(out)-s].copy()
  r=min(len(seg)//2,360)
  if not r:continue
  seg[:r]*=np.linspace(0,1,r)[:,None];seg[-r:]*=np.linspace(1,0,r)[:,None];s=round(timeline*rate)
  out[s:s+len(seg)]=seg
 knots=np.asarray(job['bed'])
 out*=10**(np.interp(np.arange(len(out))/rate,knots[:,0],knots[:,1])[:,None]/20)
 for t,fx,anchor,level,limit in [*job['sounds'],*combos.cues(job)]:
  x=cue_samples(media[fx],os.stat(media[fx]).st_mtime_ns,limit)[:round(rate*limit)].astype(float)
  if not len(x):continue
  x/=max(np.max(abs(x)),1e-7);x*=10**(level/20)
  fade=min(len(x)//3,3600);x[-fade:]*=np.linspace(1,0,fade)[:,None]
  if fx=='Wipe.wav':
   fq=np.fft.rfftfreq(len(x),1/rate)
   x=np.fft.irfft(np.fft.rfft(x,axis=0)*np.clip((15500-fq)/4500,0,1)[:,None],n=len(x),axis=0)
  if fx=='Miss.wav':
   x*=np.interp(np.arange(len(x))/rate,[0,.185,.28,.55],[1,1,.49,.24])[:,None]
  s=round((t-anchor)*rate);a=max(0,-s);start=max(s,0);chunk=x[a:a+len(out)-start];out[start:start+len(chunk)]+=chunk
 fade=min(24000,len(out)//4)
 out[-fade:]*=np.linspace(1,0,fade)[:,None]
 # Measure the actual print before gain. Never amplify above the peak ceiling without limiting.
 out/=max(np.max(abs(out)),1e-6)
 with wave.open(str(file),'wb') as w:
  w.setparams((2,2,48000,len(out),'NONE','NONE'));w.writeframes((out*29400).astype('<i2').tobytes())

palette={'w':'#ffffff','y':'#ffdc21','g':'#5eff2b','b':'#36f1ff','r':'#ff3927','p':'#ff83cd','o':'#ff642b'}
palette['c']='#fff8d8'
# Family, weight, tracking at 160px, scale by cap height, slant.
styles={'main':('LeagueSpartan',810,4,1,0),'i':('LeagueSpartan',850,4,1,.18),
 'wide':('Outfit',900,6,1.04,0),'serif':('PlayfairDisplay',860,0,1.29,.115),
 'race':('RacingSansOne',0,3,1.1,0),'strong':('Anton',0,5,1.18,0),
 'tremor':('Anton',0,6,1.19,0),'hit':('Bangers',0,7,1.39,0),
 'script':('Lobster',0,0,1.58,0),'note':('Kalam',0,0,1.17,0)}
@lru_cache(16)
def getfont(family,weight):
 path=Path(family) if Path(family).is_absolute() else root/'fonts'/(family+'.ttf')
 if not path.exists() and not Path(family).is_absolute():
  # Clean Windows installations may have no personal font library.
  folder=Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts'
  fallback={'PlayfairDisplay':'georgiab.ttf','Lobster':'georgiai.ttf','Anton':'impact.ttf','Bangers':'impact.ttf','Outfit':'seguisb.ttf'}
  for name in (fallback.get(family,'segoeuib.ttf'),'arialbd.ttf'):
   if (folder/name).is_file():return ImageFont.truetype(str(folder/name),160)
  return ImageFont.load_default(size=160)
 ft=ImageFont.truetype(str(path),160)
 if weight:ft.set_variation_by_axes([weight])
 return ft
def glyphs(word,style,cap):
 family,weight,gap,mult,slant=styles[style];ft=getfont(family,weight)
 width=int(ft.getlength(word)+gap*len(word)+220)
 m=Image.new('L',(width,320));dr=ImageDraw.Draw(m)
 x=80
 for part in (word if gap else [word]):
  dr.text((x,210),part,font=ft,anchor='ls',fill=255)
  x+=ft.getlength(part)+gap
 if slant:m=m.transform(m.size,Image.Transform.AFFINE,(1,slant,-210*slant,0,1,0),Image.Resampling.BICUBIC)
 left,top,right,base=m.getbbox() or (0,0,12,12);mask=m.crop((left,top,right,base))
 _,a,_,b=ft.getbbox('H');scale=cap*mult/(b-a)
 return mask,round(mask.width*scale),round(mask.height*scale),round((210-top)*scale)
def wordim(mask,color):
 w,h=mask.size
 a=Image.new('L',(w+128,h+128));a.paste(mask,(64,64))
 img=Image.new('RGBA',a.size)
 for sig,y,col,op in [(21,5,'#070408',.95),(10,4,'#06030a',.98),(3,4,'#030208',1),(11,0,color,.46),(4,0,color,.22),(1,2,'#080608',.82),(0,0,color,1)]:
  layer=Image.new('RGBA',img.size,col);al=a.filter(ImageFilter.GaussianBlur(sig)) if sig else a
  layer.putalpha(al.point(lambda u:int(min(255,u*op))))
  if sig==0 and color!='#ffffff':
   rgb=np.array(layer.getpixel((0,0))[:3],float)
   v=np.linspace(0,1,h)[:,None]
   grad=rgb+(255-rgb)*.41*np.maximum(0,1-3*v)-rgb*.15*v*v
   layer.paste(Image.fromarray(grad.astype('uint8')[:,None,:]).resize((w,h)),(64,64))
   layer.putalpha(al)
  img.alpha_composite(layer,(0,y))
 return img
def caption(c):
 start,end,y,cap,lines=c
 labels=[];widths=[];height=cap*1.64
 for line in lines.split('|'):
  words=[]
  for token in line.split():
   t,color,word=token.split(':',2)
   color,_,face=color.partition('.');face=face or 'main'
   words.append((float(t),palette[color],*glyphs(word,face,cap),face))
  labels.append(words);widths.append(sum(u[3] for u in words)+(len(words)-1)*.46*cap)
 ratio=min(1,652/max(widths));elems=[]
 for j,words in enumerate(labels):
  x=(720-widths[j]*ratio)/2;cy=H*y+(j-(len(labels)-1)/2)*height*ratio
  top=max(v[5] for v in words);bottom=max(v[4]-v[5] for v in words)
  for t,col,mask,w,h,above,face in words:
   w=max(1,round(w*ratio));h=max(1,round(h*ratio));mask=mask.resize((w,h),Image.Resampling.LANCZOS)
   img=wordim(mask,col);elems.append((t,img,round(x)-64,round(cy+((top-bottom)/2-above)*ratio)-64,face))
   x+=w+.46*cap*ratio
 return (start,end,elems,round(cy))
def paste(im,lay,x,y,a):
 if a<.999:
  lay=lay.copy();lay.putalpha(lay.getchannel('A').point(lambda u:int(u*a)))
 im.paste(lay,(x,y),lay)
def text(im,t):
 for j,c in enumerate(job['captions']):
  if t<c[0] or t>=c[1]:continue
  if j not in contents:contents[j]=caption(c)
  start,end,elems,cy=contents[j];exit=min(1,(end-t)/.09)
  for when,lay,x,y,face in elems:
   if t<when:continue
   age=t-when;hit=face=='hit';soft=face in ('script','note','serif')
   r=min(1,age/(.084 if hit else .145 if soft else .115)+.19);alpha=min(1,r*1.24)*exit
   zoom=1-(.44 if hit else .25)*(1-r)**2
   zoom+=(.134 if hit else .06 if face in ('race','script') else .025)*math.sin(math.pi*min(1,age/(.18 if hit else .22)))
   for kind,z,w in combos.active(job,round(t*60)):
    if kind=='emphasis':zoom*=1+.22*w*math.sin(math.pi*z)
   y+=round(32*(1-r)**2-9*(1-exit)**2)
   if face=='tremor' and age<.38:
    x+=round(math.sin(age*71)*5*(1-age/.38));y+=round(math.cos(age*58)*3*(1-age/.38))
   if alpha<.995 or abs(zoom-1)>.003:
    if abs(zoom-1)>.003:
     nw=round(lay.width*zoom);nh=round(lay.height*zoom)
     x+=(lay.width-nw)//2;y+=(lay.height-nh)//2;lay=lay.resize((nw,nh),Image.Resampling.BICUBIC)
    if alpha<.995:lay=lay.filter(ImageFilter.GaussianBlur(3*(1-alpha)))
   paste(im,lay,x,y,alpha)
contents={}
def emblem():
 src=Image.open(root/'skull.png').convert('RGBA')
 src=src.resize((128,128),Image.Resampling.LANCZOS)
 out=Image.new('RGBA',(222,222));alpha=Image.new('L',out.size);alpha.paste(src.getchannel('A'),(47,47))
 for blur,strength,col,dy in [(16,1.3,'#160e0a',7),(5,.75,'#0c0605',4),(14,.32,'#fffdf9',0)]:
  layer=Image.new('RGBA',out.size,col);layer.putalpha(alpha.filter(ImageFilter.GaussianBlur(blur)).point(lambda x:min(255,int(x*strength))))
  out.alpha_composite(layer,(0,dy))
 out.alpha_composite(src,(47,47))
 return out
icon=emblem() if (root/'skull.png').is_file() else None
def ease(n):return min(1,max(0,n))**2*(3-2*min(1,max(0,n)))
def interpolate(keys,u):
 for a,b in zip(keys,keys[1:]):
  if u<=b[0]:
   m=ease((u-a[0])/(b[0]-a[0]));return [p+(q-p)*m for p,q in zip(a[1:],b[1:])]
 return keys[-1][1:]
# Sequential bounded frame reader, reopening at backward edits.
class Frames:
 def __init__(self):self.proc=None;self.k=-1;self.layers=overlays.Stack();self.cuda=False;self.fallback=False
 def close(self):
  self.layers.close()
  if self.proc:
   self.proc.stdout.close();self.proc.wait();self.proc=None
 def get(self,k):
  if k==self.k and hasattr(self,'im'):return self.im
  if not self.proc or k<self.k or k>self.k+42:
   self.close();self.k=k-1
   self.proc=sp.Popen(['ffmpeg','-v','quiet',*(['-hwaccel','cuda'] if self.cuda else []),'-threads','3','-ss',f'{max(0,k/fps-.000001):.8f}','-i',str(source),'-an','-fps_mode','passthrough','-f','rawvideo','-pix_fmt','rgb24','-'],stdout=sp.PIPE)
  while self.k<k:
   data=self.proc.stdout.read(sw*sh*3)
   if len(data)!=sw*sh*3:
    if self.cuda:
     self.cuda=False;self.fallback=True;self.close();self.k=-1
     return self.get(k)
    raise ValueError('Missing source frame '+str(k))
   self.k+=1
  self.im=Image.frombytes('RGB',(sw,sh),data)
  return self.im
reader=Frames()
def view(k,x,y,height):
 raw=reader.get(k)
 h=min(height,sh,sw*4/3);w=h*.75
 left=int(max(0,min(sw-w,x-w/2)));top=int(max(0,min(sh-h,y-h/2)))
 return raw.resize((W,H),Image.Resampling.BICUBIC,(left,top,left+int(w),top+int(h)))
GRADE_TABLE=[min(255,max(0,round((i-120)*1.067+117+offset))) for offset in (1,0,0) for i in range(256)]
def grade(im):
 return im.point(GRADE_TABLE)
yy,xx=np.mgrid[-1:1:960j,-1:1:720j];vignette=Image.fromarray((np.clip(.27*(xx**2+yy**2)**1.65,0,.78)*255).astype('uint8'))
black=Image.new('RGB',(W,H));white=Image.new('RGB',(W,H),'white')
def pulse(im,kind,u):
 # Fit initial contrast / means to the two demonstration frames, then release.
 data=np.asarray(im)[::7,::7].reshape(-1,3).astype(float)
 avg=data.mean(0);spread=np.maximum(data.std(0),12)
 goal,contrast=((12,189,15),(12,15,14)) if kind=='green' else ((221,34,10),(17,18,15))
 mix=max(0,1-u/30)
 vals=np.arange(256)
 lut=np.stack([vals*(1-mix)+mix*(goal[i]+(vals-avg[i])*contrast[i]/spread[i]) for i in range(3)])
 return im.point(lut.round().clip(0,255).astype('uint8').ravel().tolist())
def jump(im,u):
 if u>=0:
  sat=.08+.92*ease((u-4)/23)
  im=ImageEnhance.Color(im).enhance(sat)
  if u<17:im=im.filter(ImageFilter.GaussianBlur(5.4*(1-u/17)**2))
 if not -8<=u<10:return im
 if u in (0,1):
  im=im.point([min(255,round(i*1.45+29)) for i in range(256)]*3)
  scan=ImageDraw.Draw(im,'RGBA')
  for z in range(0,960,6):scan.line((0,z,719,z),fill=(23,26,34,68),width=2)
 if -3<=u<=3:
  bar=(175-u*126)%960 if u<0 else (360+u*150)
  for y,w,o in [(bar,28,204),(bar+17,3,240),(bar-52,9,130),(bar-74,1,240),(bar+412,16,237)]:
   y=y%960
   im.paste(Image.blend(im.crop((0,y,720,min(y+w,960))),white.crop((0,0,720,min(w,960-y))),o/255),(0,y))
 r=np.random.default_rng(316+u//2)
 amount=1-abs(u)/11
 for _ in range(12):
  y=int(r.integers(0,945));h=int(r.integers(1,10))
  strip=im.crop((0,y,720,y+h));strip=strip.resize((46,h)).resize((720,h))
  im.paste(Image.blend(strip,Image.new('RGB',strip.size,'white'),float(r.uniform(.14,.9))*amount),(int(r.integers(-90,90)),y))
 if u in (-8,-7,-6,-5):
  for k in range(10):
   x=k*76+4;pos=448+u*4;ImageDraw.Draw(im,'RGBA').rectangle((x,pos,x+34,pos+4),fill=(255,255,255,142))
 return im
def streak(im,u):
 if u>=20:return im
 amount=(1-u/20)**2.4
 h=round(960/(1+224*amount))
 streaked=im.resize((720,h),Image.Resampling.BOX).resize((720,960),Image.Resampling.BILINEAR)
 return Image.blend(streaked,im,ease((u-10)/10))
shade=Image.fromarray(np.uint8(255*np.clip(.16*(xx**2+yy**2)**1.5+.22*np.maximum(yy+.26,0)**1.3,0,.76)))
rng=np.random.default_rng(726)
dots=rng.uniform(0,1,(35,5))
def final_look(im,u):
 im=ImageEnhance.Color(im).enhance(.49)
 im=im.point([min(255,max(0,round(((i-115)*1.16+112)*v))) for v in [1.04,.959,.862] for i in range(256)])
 im=Image.composite(black,im,shade)
 glow=im.resize((240,320)).filter(ImageFilter.GaussianBlur(5)).resize(im.size)
 im=Image.blend(im,glow,.135)
 for a,b,m,n,l in dots:
  x=int((a*760+u*(l-.35)*.61)%760-20);y=int((b*1040-u*(.23+n*.66))%1040-40)
  radius=round(1+m**3*4)
  ImageDraw.Draw(im,'RGBA').ellipse((x-radius,y-radius,x+radius,y+radius),fill=(255,247,229,round((1-m*.72)*(64+42*math.sin(l*30+u*.06)))))
 if job.get('skull') and icon is not None:
  paste(im,icon,249,404,1)
 return im
def frame(f):
 t=f/60
 for a,b,start,speed,keys in job['shots']:
  if a<=f<b:break
 else:raise ValueError('No shot at '+str(f))
 k=int(start+((f-a)*fps*speed/60)+1e-5)
 if job.get('hold') and f>=job["hold"][0]:k=min(k,job["hold"][1])
 x,y,h=interpolate(keys,f-a)
 for hit,force in job['shake']:
  age=f-hit
  if 0<=age<16:
   amp=force*(1-age/16)**2;x+=amp*math.sin(2.39*age);y+=amp*math.cos(1.7*age);h-=2.4*amp
 for a0,b0,factor in job.get('punch',[]):
  if a0<=f<b0:h/=1+(factor-1)*math.sin(math.pi*(f-a0)/(b0-a0))**2
 fx=list(combos.active(job,f))
 for kind,z,w in fx:
  if kind=='push':h/=1+.32*w*math.sin(math.pi*z)**2
  if kind=='impact':h/=1+.37*w*(1-z)**3
  if kind=='drift':
   glide=math.sin(math.pi*z);x+=h*.11*w*math.sin(2*math.pi*z)*glide;h/=1+.27*w*glide
  if kind=='shake':
   amp=h*.03*w*(1-z)**2;x+=amp*math.sin(z*27);y+=amp*math.cos(z*22);h-=3*amp
 im=None if any(lo<=f<hi for lo,hi,*_ in job["split"]) else grade(view(k,x,y,h))
 for lo,hi,*coords in job.get('split',[]):
  if lo<=f<hi:
   im=Image.new("RGB",(W,H));src=reader.get(k)
   for j in range(2):
    cx,cy,hh=coords[j*3:j*3+3];hh=int(hh*(1-.07*ease((f-lo)/(hi-lo))));ww=int(hh*1.5)
    age=f-job.get('split_hit',-100)
    if 0<=age<14:
     cx+=int(14*math.sin(1.85*age)*(1-age/14)**2);cy+=int(8*math.cos(2.4*age)*(1-age/14)**2)
    cx=min(sw-ww//2-1,max(ww//2,cx))
    cy=min(sh-hh//2-1,max(hh//2,cy))
    tile=src.resize((720,480),Image.Resampling.BICUBIC,(cx-ww//2,cy-hh//2,cx+ww//2,cy+hh//2))
    im.paste(grade(tile),(0,j*480))
   ImageDraw.Draw(im).rectangle((0,478,719,481),fill='#080909')
 if job.get('colorStrength',100)!=100:im=ImageEnhance.Color(im).enhance(job['colorStrength']/100)
 for hit,color,length in job['tints']:
  if 0<=f-hit<length:im=pulse(im,color,30*(f-hit)/length)
 for hit in job['wipes']:
  if -8<=f-hit<28:im=jump(im,f-hit)
 for kind,z,w in fx:
  if kind in ('red','green'):im=Image.blend(im,pulse(im.copy(),kind,30*z),w)
  if kind=='wipe':im=Image.blend(im,jump(im.copy(),round(z*35)-8),w)
  if kind=='mono':im=ImageEnhance.Color(im).enhance(1-w*(1-z)**2)
  if kind=='dip':im=Image.blend(im,black,w*math.sin(math.pi*z)**2)
  if kind=='flash':im=Image.blend(im,white,w*(1-z)**3)
  if kind=='focus':im=im.filter(ImageFilter.GaussianBlur(9*w*math.sin(math.pi*z)))
 u=f-job['finish']
 if u>=0:im=final_look(im,u)
 if job.get("overlays"):im=reader.layers.draw(im,job["overlays"],media,f)
 text(im,t)
 if u>=0:
  im=streak(im,u)
  lift=float(np.interp(u,[0,2,6,12,18,27,46,87],[.83,.16,.42,.19,.04,.24,.10,0]))
  if lift>0:
   im=im.point([max(0,min(255,round(i*(1+lift*.77)+(lift**2)*49))) for i in range(256)]*3)
  if f>=frames-31:im=Image.blend(im,black,ease((f-frames+31)/30))
 return im
