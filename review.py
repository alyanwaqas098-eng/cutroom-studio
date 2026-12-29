"""Offline inspection and scoped editorial feedback. No account calls."""
from core import *
from collections import Counter
import styles,story,combos,evidence
FILE=ROOT/'Campaigns'/'feedback.json'

def scope(p):
    cam=story.catalog()['links'].get(p['id'],{}).get('campaign','')
    return dict(project=p['id'],source=p['source'],campaign=cam,style=styles.key(p),globalNotes='all')

def notes(p):
    where=scope(p)
    rows=read(FILE) if FILE.exists() else []
    return [r for r in rows if where.get(r['scope'])==r['target'] and not r.get('retired')]

def change(p,x):
    where=scope(p)
    rows=read(FILE) if FILE.exists() else []
    if x['op']=='retireNote':
        allowed={n['id'] for n in notes(p)}
        if x['note'] not in allowed:raise ValueError('Feedback unavailable')
        for r in rows:
            if r['id']==x['note']:r['retired']=True
    else:
        start,end=x['start'],x['end']
        if not 0<=start<end<=p['sheet']['length']:raise ValueError('Select a range within the edit.')
        scope_id=x['scope']
        if not where.get(scope_id):raise ValueError('Choose an available scope.')
        text=x['text'].strip()
        if not 0<len(text)<=600:raise ValueError('Enter up to 600 characters.')
        row=dict(id=uuid.uuid4().hex[:12],project=p['id'],revision=p['rev'],scope=scope_id,target=where[scope_id],
                 start=start,end=end,element=str(x['element'])[:80],text=text,kind=x['kind'],at=int(time.time()))
        if row['kind'] not in ('Keep','Improve','Bug'):raise ValueError('Select a feedback type.')
        rows.append(row)
    write(FILE,rows)
    return notes(p)

def guidance(p):
    return [dict(scope=r['scope'],kind=r['kind'],text=r['text']) for r in notes(p) if r['kind']!='Bug'][-16:]

def report(p,assets):
    j=p['sheet'];source=assets.get(p['source']);issues=[]
    def flag(frame,msg,category='Review'):issues.append(dict(frame=max(0,min(j['length']-1,int(frame))),message=msg,category=category))
    if not source or not Path(source).is_file():flag(0,'Source is missing','Error')
    try:validate(j,p['info'],assets)
    except Exception as e:flag(0,str(e),'Error')
    for lock in p['locks']:
        if lock.get('pcm') and not (PROJ/lock['pcm']).is_file():flag(lock['a'],'Missing locked audio','Error')
    for s in j['shots']:
        if s[1]-s[0]<5:flag(s[0],'Shot shorter than five frames.')
        if any(q[1]-q[3]*.375<0 or q[1]+q[3]*.375>p['info']['w'] for q in s[4]):flag(s[0],'Camera reaches a source edge. Check composition.')
    seen=-1
    for a,b,y,size,txt in sorted(j['captions']):
        if a<seen-.015:flag(a*60,'Overlapping caption phrases.')
        if y<.1 or y>.87:flag(a*60,'Caption close to the top or bottom edge.')
        if b-a<.16:flag(a*60,'Very short caption.')
        seen=max(seen,b)
    cues=sorted([*j['sounds'],*combos.cues(j)])
    for i,(t,k,offset,db,dur) in enumerate(cues):
        if i and t-cues[i-1][0]<.19:flag(t*60,'Multiple impacts within 190 ms.')
        if any(t-r[0]<1.3 and k==r[1] for r in cues[:i]):flag(t*60,'Same sound repeats within 1.3 seconds.')
        if db>-18 and any(a<t-offset+dur and b>t-offset for a,b,*_ in j['captions']):flag(t*60,'Strong cue overlaps a caption. Listen for masked speech.')
        if t-offset+dur>j['length']/60+.01:flag(t*60,'Sound tail extends beyond the cut.')
    for f,color,d in j['tints']:flag(f,'Verify the '+color+' verdict against the original.')
    for g in j.get('groups',[]):
        if any(l['kind'] in ('green','red') and l['on'] for l in g['layers']):flag(g['at'],'Confirm source verdict timing.')
    return dict(issues=issues,shots=len(j['shots']),cues=len(cues),captions=len(j['captions']),locks=len(p['locks']),notes=notes(p))

def reframe(p,assets,a,b):
    j=p['sheet'];data=read(PROJ/(p['source']+'.scan')) if (PROJ/(p['source']+'.scan')).exists() else {}
    if not evidence.scan_matches(data,story.fingerprint(Path(assets[p['source']]))):
        raise ValueError('Analyze this source in Clip Finder first.')
    if not 0<=a<b<=j['length']:raise ValueError('Select a valid range.')
    from copy import deepcopy
    out=deepcopy(j);count=0
    for shot in out['shots']:
        lo,hi,src,speed,keys=shot
        if lo<a or hi>b or speed<=0:continue
        if any(r['layer'] in ('video','all') and r['a']<hi and r['b']>lo for r in p['locks']):continue
        points=[]
        for t,x,y,*_ in data['faces']:
            f=round((t-src/p['info']['fps'])*60/speed)
            if f<0 or f>=hi-lo or points and f-points[-1][0]<12:continue
            h=min(p['info']['h'],p['info']['w']*4/3,keys[0][3])
            target=min(p['info']['w']-.375*h,max(.375*h,x))
            if points:target=.42*target+.58*points[-1][1]
            points.append([f,target,min(p['info']['h']-.5*h,max(h*.5,y+.11*h)),h])
        if points:
            shot[4]=points;count+=1
    if not count:raise ValueError('No unlocked whole shots with detected faces in that range.')
    return out,count

def check_export(path,frames,fps):
    v=probe(path)
    if not v['audio'] or abs(v['count']-round(frames*fps/60))>1 or abs(v['fps']-fps)>.01:
        raise ValueError('Final frame or sound verification failed.')
    peak=0;count=0
    with sp.Popen(['ffmpeg','-v','error','-xerror','-i',str(path),'-vn','-ar','48000','-ac','2','-f','f32le','-'],stdout=sp.PIPE,stderr=sp.DEVNULL) as proc:
        try:
            while chunk:=proc.stdout.read(384000):
                samples=np.frombuffer(chunk,'<f4')
                if not np.isfinite(samples).all():raise ValueError('Invalid audio samples.')
                peak=max(peak,float(np.max(np.abs(samples))))
                count+=len(samples)
        finally:
            proc.stdout.close()
    if proc.returncode or not count or abs(count/96000-frames/60)>.095:
        raise ValueError('Incomplete export audio. Check the mix length.')
    return dict(frames=v['count'],fps=v['fps'],peakDb=round(20*math.log10(max(peak,1e-6)),2),ceiling=peak>=1,
                audioSeconds=round(count/96000,3),silent=peak<1e-5)
