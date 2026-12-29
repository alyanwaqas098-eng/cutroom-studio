"""Read-only, bounded inputs for the interactive monitor. No preview files are written."""
from core import *
import io, base64, importlib.util
from functools import lru_cache
from PIL import Image

# Separate font registry from both the still-frame and final compositors.
spec=importlib.util.spec_from_file_location('live_text',ROOT/'engine.py')
text_engine=importlib.util.module_from_spec(spec)
spec.loader.exec_module(text_engine)
font_lock=threading.Lock()
audio_slots=threading.BoundedSemaphore(3)
overlay_slots=threading.BoundedSemaphore(2)

def sprite(row,assets):
    # Use the same word masks, gradients, tracking and shadows as the export renderer.
    s,e,y,size,words=row
    if not isinstance(words,str) or not 0<len(words)<=1300 or not 8<=size<=125 or not .01<=y<=.99 or not 0<=s<e:
        raise ValueError('Invalid caption')
    if len(words.split('|'))>4 or any(not v.strip() for v in words.split('|')):raise ValueError('Invalid line')
    with font_lock:
        for token in words.replace('|',' ').split():
            t,style,w=token.split(':',2)
            if not 0<len(w)<=64 or not s-.03<=float(t)<e:raise ValueError('Invalid caption word')
            face=style.partition('.')[2]
            if face.startswith('font_'):text_engine.styles[face]=(assets[face],0,2,1,0)
        return _sprite(tuple(row))

@lru_cache(40)
def _sprite(row):
    result=[]
    for when,im,x,y,face in text_engine.caption(row)[2]:
        stream=io.BytesIO()
        im.save(stream,'PNG',compress_level=1)
        result.append([when,x,y,face,base64.b64encode(stream.getvalue()).decode('ascii')])
    return result

def pcm(q,assets,project):
    """Decode only the requested 12 s block. Interleaved stereo s16 at 24 kHz."""
    n=int(q['block'])
    if not 0<=n<=86400:raise ValueError('Invalid block')
    if 'lock' in q:
        p=project(q['id'])
        if int(q['rev'])!=p['rev']:raise ValueError('Refresh the timeline')
        key=p['locks'][int(q['lock'])]['pcm']
        if not re.fullmatch(r'[a-f0-9]{32}\.pcm',key):raise ValueError('Bad lock')
        with (PROJ/key).open('rb') as fp:
            fp.seek(n*12*48000*4)
            return np.frombuffer(fp.read(12*48000*4),'<i2').reshape(-1,2)[::2].tobytes()
    key=q['id']
    if key not in assets or not (key.startswith(('clip_','music_','sound_')) or key.endswith('.wav')):
        raise ValueError('Audio unavailable')
    with audio_slots:
        return run(['ffmpeg','-nostdin','-v','error','-ss',12*n,'-i',assets[key],'-map','0:a:0','-vn','-t','12','-ar','24000','-ac','2','-f','s16le','-'])

@lru_cache(10)
def strip(file,n):
    # Sample transparent overlays at 15 fps. Keep up to five seconds in RAM.
    if not 0<=n<60:raise ValueError('Invalid overlay slice')
    with overlay_slots:
        w,h=270,360
        data=run(['ffmpeg','-nostdin','-v','error','-ss',max(0,n*.5-.002),'-i',file,'-frames:v','8',
                  '-vf',r'select=not(mod(n\,4)),scale=270:360','-fps_mode','passthrough','-f','rawvideo','-pix_fmt','rgba','-'])
        count=len(data)//(w*h*4)
        if not count:raise ValueError('Unavailable overlay')
        out=io.BytesIO()
        Image.frombytes('RGBA',(w,h*count),data).save(out,'PNG',compress_level=1)
        return out.getvalue()
