"""Optional text-only ElevenLabs requests. One explicit action generates one asset."""
import http.client,json,re,uuid,time
from core import AS,run,safe,write,ROOT
import ai_center
from functools import lru_cache
import numpy as np

@lru_cache(maxsize=64)
def waveform(path,stamp):
    data=np.abs(np.frombuffer(run(['ffmpeg','-v','error','-i',path,'-vn','-t','10','-ac','1','-ar','12000','-f','f32le','-']),'<f4'))
    if not len(data) or not np.isfinite(data).all():raise ValueError('Unreadable waveform.')
    step=max(1,int(np.ceil(len(data)/192)))
    heights=np.maximum.reduceat(data,np.arange(0,len(data),step))
    return dict(shape=np.round(heights/max(float(data.max()),.0001),3).tolist(),seconds=round(len(data)/12000,4),peak=round(int(np.argmax(data))/12000,4))
def generate(x):
    key=ai_center.keys.get('eleven')
    if not key or x.get('confirm') is not True:raise ValueError('Connect ElevenLabs and confirm a single generation first.')
    text=x['text'].strip()
    if not 1<=len(text)<=450:raise ValueError('Enter a short description or narration.')
    if x['kind']=='speech':
        voice=x.get('voice','')
        if not re.fullmatch('[A-Za-z0-9_-]{4,90}',voice):raise ValueError('Use a voice ID you are authorized to use.')
        route='/v1/text-to-speech/'+voice
        payload=dict(text=text,model_id='eleven_multilingual_v2')
    elif x['kind']=='effect':
        seconds=float(x['seconds'])
        if not .5<=seconds<=10:raise ValueError('Select 0.5 to 10 seconds.')
        route='/v1/sound-generation'
        payload=dict(text=text,duration_seconds=seconds)
    else:raise ValueError('Choose speech or sound effect.')
    con=http.client.HTTPSConnection('api.elevenlabs.io',timeout=90)
    try:
        con.request('POST',route,json.dumps(payload).encode(),{'Content-Type':'application/json','Accept':'audio/mpeg','xi-api-key':key})
        res=con.getresponse()
        if res.status!=200:raise ValueError('ElevenLabs HTTP '+str(res.status)+'. Check permissions and balance before retrying.')
        audio=res.read(12000001)
        if not 0<len(audio)<=12000000:raise ValueError('Audio response size invalid.')
    except (OSError,http.client.HTTPException):raise ValueError('Provider connection interrupted. Check usage before retrying.') from None
    finally:con.close()
    folder=AS/'audio'/'Generated';folder.mkdir(exist_ok=True)
    name=safe(x.get('name') or x['kind'])[:46]+'-'+uuid.uuid4().hex[:8]
    file=folder/(name+'.mp3')
    try:
        run(['ffmpeg','-v','error','-f','mp3','-i','-','-t','0.3','-f','null','-'],input=audio)
        file.write_bytes(audio)
        write(folder/(name+'.json'),dict(provider='ElevenLabs',at=int(time.time()),kind=x['kind'],request=payload,peak=waveform(str(file),file.stat().st_mtime_ns)['peak'],cost=None))
    except Exception:
        file.unlink(missing_ok=True)
        raise
    return file
