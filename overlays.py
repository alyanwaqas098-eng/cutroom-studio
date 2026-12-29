"""Silent 60 fps overlays. Each library item is published as one atomic folder."""
import json, hashlib, subprocess as sp, tempfile, os, re
from pathlib import Path
from PIL import Image, ImageChops
from functools import lru_cache
import numpy as np

FORMATS = ['.mp4','.mov','.m4v','.webm','.mkv','.png']
MODES = ['normal','screen','multiply','green']
W,H = 720,960

@lru_cache(256)
def metadata(file):
    return json.loads(Path(file).with_name('info.json').read_text(encoding='utf8'))

def catalog(folder):
    for info in sorted(folder.glob('fx_*/info.json'), key=lambda p:-p.stat().st_mtime):
        key = info.parent.name
        if not re.fullmatch('fx_[0-9a-f]{24}',key):continue
        file = info.with_name('layer.mkv')
        if file.is_file():
            yield str(file), dict(metadata(str(file)),id=key,kind='overlay',group='Imported')

def ingest(src, folder, name, mode, fit, run):
    if mode not in MODES or fit not in ['fill','fit']:raise ValueError('Choose a blend and fit.')
    with src.open('rb') as fp:
        h=hashlib.file_digest(fp,'sha256')
    h.update((mode+fit).encode())
    dest=folder/('fx_'+h.hexdigest()[:24])
    if (dest/'info.json').is_file():return dest/'layer.mkv'
    probe=json.loads(run(['ffprobe','-v','error','-protocol_whitelist','file,pipe','-select_streams','v:0','-show_streams','-show_format','-of','json',src]))
    if not probe.get('streams'):raise ValueError('Choose a video or PNG with a visible picture.')
    v=probe['streams'][0]
    if v.get('width',0)*v.get('height',0)>3840*2160*2:raise ValueError('Export at 4K or smaller.')
    still=src.suffix=='.png'
    if not still and not 0<float(v.get('duration') or probe['format'].get('duration',0))<=30.05:
        raise ValueError('Trim the effect to 30 seconds or less. Use Media for longer shots.')
    vp_alpha=any(k.lower()=='alpha_mode' and str(val)=='1' for k,val in v.get('tags',{}).items())
    codec=v.get('codec_name')
    decoder=['-c:v',{'vp9':'libvpx-vp9','vp8':'libvpx'}[codec]] if vp_alpha and codec in ('vp8','vp9') else []
    alpha=vp_alpha or v.get('pix_fmt','').startswith(('yuva','rgba','argb','abgr','bgra','gbrap','ya','pal8')) or fit=='fit'
    framing=('scale=720:960:force_original_aspect_ratio=increase:flags=lanczos,crop=720:960'
             if fit=='fill' else 'scale=720:960:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba,pad=720:960:(ow-iw)/2:(oh-ih)/2:color=black@0')
    filters=('' if still else 'setpts=PTS-STARTPTS,fps=60:round=near,')+framing+',setsar=1'
    enc=['-c:v','ffv1','-pix_fmt','bgra','-g','1'] if alpha else ['-c:v','libx264','-crf','12','-preset','veryfast','-pix_fmt','yuv420p','-g','30']
    with tempfile.TemporaryDirectory(dir=src.parent) as tmp:
        d=Path(tmp)/'package';d.mkdir()
        movie=d/'layer.mkv'
        ff=['ffmpeg','-v','error','-xerror','-nostdin']
        run([*ff,'-protocol_whitelist','file,pipe',*decoder,'-i',src,'-map','0:v:0','-an','-sn','-map_metadata','-1','-vf',filters,'-frames:v','1' if still else '1800',*enc,'-threads','4',movie])
        count=int(run(['ffprobe','-v','error','-count_packets','-select_streams','v:0','-show_entries','stream=nb_read_packets','-of','csv=p=0',movie]))
        if count<1:raise ValueError('The effect contains no frames.')
        # An inexpensive muted browser preview. The compositor reads the full-resolution master.
        run([*ff,'-i',movie,'-vf','scale=288:384,setsar=1','-c:v','libx264','-crf','19','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart',d/'demo.mp4'])
        run([*ff,'-i',d/'demo.mp4','-vf',f'select=eq(n\\,{count//2})','-frames:v','1','-q:v','2',d/'poster.jpg'])
        data=dict(name=name,frames=count,still=still,mode=mode,fit=fit)
        (d/'info.json').write_text(json.dumps(data,ensure_ascii=False),encoding='utf8')
        try:os.rename(d,dest)
        except FileExistsError:
            if not (dest/'info.json').exists():raise
    return dest/'layer.mkv'

def validate(rows,assets,n):
    if not isinstance(rows,list) or len(rows)>500:raise ValueError('Invalid overlay list')
    events=[]
    for a,b,key,mode,opacity,offset in rows:
        if not all(type(x)==int for x in (a,b,offset)) or not 0<=a<b<=n or offset<0:
            raise ValueError('Keep the effect within the timeline and use whole frames.')
        if not isinstance(key,str) or not key.startswith('fx_') or key not in assets:
            raise ValueError('Imported effect is missing from the library.')
        if mode not in MODES or type(opacity) not in (int,float) or not 0<=opacity<=100:
            raise ValueError('Check the blend mode and opacity.')
        m=metadata(assets[key])
        if (m['still'] and offset) or (not m['still'] and b-a+offset>m['frames']):
            raise ValueError('Trim the duration or offset to fit the imported effect.')
        events.extend([(a,1),(b,-1)])
    active=0
    for _,delta in sorted(events):
        active+=delta
        if active>4:raise ValueError('Use up to four overlapping imported effects.')

class Layer:
    def __init__(self,file):
        self.file=file
        self.proc=None
        self.index=-1
    def close(self):
        if self.proc:
            self.proc.stdout.close()
            self.proc.wait()
            self.proc=None
    def get(self,i):
        if i==self.index:return self.image
        if not self.proc or i<self.index or i>self.index+32:
            self.close()
            # Matroska timestamps have millisecond precision. Seek just before the requested frame.
            self.proc=sp.Popen(['ffmpeg','-v','quiet','-nostdin','-threads','2','-ss',str(max(0,i/60-.002)),'-i',self.file,'-an','-fps_mode','passthrough','-pix_fmt','rgba','-f','rawvideo','-'],stdout=sp.PIPE)
            self.index=i-1
        while self.index<i:
            data=self.proc.stdout.read(W*H*4)
            if len(data)!=W*H*4:
                self.close()
                raise ValueError('Could not read overlay frame '+str(i))
            self.index+=1
        self.image=Image.frombytes('RGBA',(W,H),data)
        return self.image

def blend(base,rgba,mode,opacity):
    top=rgba.convert('RGB')
    mask=rgba.getchannel('A')
    if mode=='screen':top=ImageChops.screen(base,top)
    elif mode=='multiply':top=ImageChops.multiply(base,top)
    elif mode=='green':
        arr=np.array(top,dtype=np.int16)
        rb=np.maximum(arr[:,:,0],arr[:,:,2])
        diff=arr[:,:,1]-rb
        key=Image.fromarray(np.clip((87-diff)*4,0,255).astype('uint8'))
        mask=ImageChops.multiply(mask,key)
        arr[:,:,1]=np.minimum(arr[:,:,1],rb+12)
        top=Image.fromarray(arr.astype('uint8'))
    if opacity!=100:mask=mask.point(lambda x:round(x*opacity/100))
    return Image.composite(top,base,mask)

class Stack:
    def __init__(self):self.readers={}
    def close(self):
        for reader in self.readers.values():reader.close()
        self.readers.clear()
    def draw(self,im,rows,assets,f):
        active={i:r for i,r in enumerate(rows) if r[0]<=f<r[1] and r[4]}
        for i in self.readers.keys()-active.keys():self.readers.pop(i).close()
        for i,(a,b,key,mode,opacity,offset) in active.items():
            path=assets[key]
            if i not in self.readers:self.readers[i]=Layer(path)
            frame=0 if metadata(path)['still'] else f-a+offset
            im=blend(im,self.readers[i].get(frame),mode,opacity)
        return im
