"""Small local editing policy and execution layer shared by Lab, Finder and Studio."""
from core import *
import styles,story,review
from copy import deepcopy
ENUMS=dict(face=['main','strong','serif','wide','race','script'],transition=['cut','soft','snap','dip'],audio=['source','rewind'],accent=['w','y','c','p'])
BOUNDS=dict(beat=(.55,12),motion=(0,90),color=(0,150),size=(18,58),y=(.18,.85),words=(1,7),cueLevel=(-35,-15))
def settings(v):
    out={}
    for k,(a,b) in BOUNDS.items():
        val=v.get(k)
        if type(val) not in (int,float) or not a<=val<=b:raise ValueError('Check '+k+' in the calibration panel.')
        out[k]=round(val) if k in ('motion','color','size','words','cueLevel') else round(val,2)
    for k,values in ENUMS.items():
        if v.get(k) not in values:raise ValueError('Unknown '+k)
        out[k]=v[k]
    if type(v.get('captions')) is not bool:raise ValueError('Choose caption visibility.')
    return dict(out,captions=v['captions'])
def guide(task):
    if task not in ('style','story','edit'):raise ValueError('Invalid task.')
    return '\n'+(ROOT/'brain'/(task+'.md')).read_text('utf8')+'\n'

def phrase(row,v):
    a,b,_,_,line=row
    tokens=[]
    for word in line.replace('|',' ').split():
        t,face,txt=word.split(':',2)
        # Keep explicit keyword accents from a directed cut.
        face=v['accent']+'.'+v['face'] if face in ('w','w.main') else face
        tokens.append((float(t),face,txt))
    chunks=[]
    for token in tokens:
        if not chunks or (len(chunks[-1])>=v['words'] and token[0]>chunks[-1][0][0]+.08):chunks.append([])
        chunks[-1].append(token)
    for i,g in enumerate(chunks):
        lo=a if i==0 else g[0][0]
        hi=chunks[i+1][0][0] if i+1<len(chunks) else b
        words=[f'{min(hi-.001,max(lo,t)):.3f}:{face}:{s}' for t,face,s in g]
        if len(words)>1 and sum(len(z[2]) for z in g)>15:
            mid=(len(g)+1)//2;label=' '.join(words[:mid])+'|'+' '.join(words[mid:])
        else:label=' '.join(words)
        if hi>lo:yield [lo,hi,v['y'],v['size'],label]

def apply(sheet,profile,assets,beats,demo=False):
    if 'recipe' not in profile:return sheet
    v=settings(profile['recipe']);j=deepcopy(sheet);n=j['length']
    j['colorStrength']=v['color']
    j['captions']=[c for row in j['captions'] for c in phrase(row,v)] if v['captions'] else []
    # Never change a story's duration or invent cuts to force the measured cadence.
    events={b['frame']:b['role'] for b in beats if 0<=b['frame']<n}
    transitions={s[0] for s in j['shots'][1:]}|set(events)
    if demo and n>=48:transitions.add(n//2)
    if v['motion']:
        for a,b,k,speed,keys in j['shots']:
            if speed<=0 or b-a<6:continue
            if len(keys)==1:keys.append([b-a,*keys[0][1:]])
            for pt in keys:
                pt[3]=max(8,pt[3]/(1+.0015*v['motion']*min(1,pt[0]/(60*v['beat']))))
    last=-10000
    for f in sorted(transitions):
        if f<6 or f>=n-5:continue
        if f-last<60*v['beat'] and f not in events:continue
        role=events.get(f)
        if any(abs(g['at']-f)<16 for g in j.get('groups',[])):continue
        if len(j.get('groups',[]))>=120:break
        layers=[]
        if role=='Flashback' or demo and v['audio']=='rewind' and f==n//2:
            layers.append(combos.layer('mono',0,26,45))
            if v['audio']=='rewind' and 'Wipe.wav' in assets:
                layers.append(combos.layer('sound',0,21,v['cueLevel'],'Wipe.wav',.146))
        if role in ('Reaction','Payoff'):
            if v['motion']:layers.append(combos.layer('push',0,48,min(28,v['motion'])))
        elif v['transition']=='soft':layers.append(combos.layer('focus',-5,12,26))
        elif v['transition']=='dip':layers.append(combos.layer('dip',-6,14,67))
        elif v['transition']=='snap':layers.extend([combos.layer('impact',0,20,32),combos.layer('focus',-3,9,43)])
        if not layers:continue
        group=dict(name='Style · '+(role or 'Cut'),rule='Calibrated accent. Preserve original speech.',at=f,layers=layers)
        j,_=combos.prepare(j,group,-1,'quiet',False,False,assets)
        last=f
    return j

def inventory(terms,kind,items,favorites):
    keys=story.terms(terms)
    candidates=[]
    for it in items:
        if it['kind']!=kind:continue
        match=sorted(keys&story.terms(it['name']+' '+it.get('group','')))
        favorite=it['id'] in favorites
        if match or favorite:
            candidates.append(dict(id=it['id'],name=it['name'],matched=match,favorite=favorite))
    return sorted(candidates,key=lambda r:(-len(r['matched']),not r['favorite']))[:6]

ROLES=('Hook','Context','Stakes','Turn','Flashback','Reaction','Payoff')
def resources(rows):
    clean=[]
    if not isinstance(rows,list):return clean
    for q in rows[:8]:
        if not isinstance(q,dict) or q.get('kind') not in ('sound','overlay') or q.get('role') not in ROLES:continue
        text=story.caption(q.get('description',''),200)
        if text:clean.append(dict(kind=q['kind'],role=q['role'],description=text))
    return clean
def initial_needs(p):
    out=[]
    beats=p.get('storyboard',{}).get('beats',[])
    for q in styles.pinned(p).get('recipe',{}).get('resources',[]):
        t=next((b['frame']/60 for b in beats if b['role']==q['role']),None)
        out.append(dict(q,time=t))
    return out
def needs(p,asks,items):
    out=deepcopy(p['assetNeeds']) if 'assetNeeds' in p else initial_needs(p)
    for r in out:
        if r['time'] is not None and r['time']>=p['sheet']['length']/60:r['time']=None
    for row in asks[:12]:
        if not isinstance(row,dict) or row.get('kind') not in ('overlay','sound'):continue
        t=row.get('time')
        if type(t) not in (int,float) or not 0<=t<p['sheet']['length']/60:continue
        desc=story.caption(row.get('description',''),200)
        if not desc:continue
        existing=next((r for r in out if r['description']==desc and r['kind']==row['kind']),None)
        if existing is None:
            out.append(dict(kind=row['kind'],description=desc,time=t))
        elif existing['time'] is None:
            existing['time']=t
    return out
def packet(p,assets):
    db=story.catalog();cam=db['campaigns'].get(db['links'].get(p['id'],{}).get('campaign')) or {}
    v=styles.description(p,cam,assets)
    v['feedback']=review.guidance(p)
    v['missingFavorites']=[k for k in v['favorites'] if k not in assets and k not in [z[0] for z in effect_presets()]]
    v['sourceStatus']='Indexed' if p['source'] in assets and story.current(p['source'],Path(assets[p['source']])) else 'Needs local analysis'
    v['requestedAssets']=p.get('assetNeeds',[])[:16]
    v['roleSequence']=[b['role'] for b in p.get('storyboard',{}).get('beats',[])]
    return v

def board_check(beats):
    issues=[]
    roles=[b['role'] for b in beats]
    if roles.count('Hook')>1:issues.append('Multiple hooks. Check that the opening asks one clear question.')
    if 'Payoff' in roles:
        i=roles.index('Payoff')
        if i==0 or any(r in ('Hook','Stakes','Context') for r in roles[i+1:]):issues.append('The answer comes before part of the setup. Verify that the reveal still works.')
        if i+1<len(roles) and roles[i+1:]!=['Reaction']:issues.append('Check whether the material after the payoff earns its place.')
    for i,b in enumerate(beats):
        if b['role']=='Flashback' and (not i or b['a']>=beats[i-1]['a']):issues.append('Check the flashback against the original chronology.')
        if b['role'] in ('Payoff','Turn') and not b.get('evidence'):issues.append('Verify the visual turn or response in the original footage.')
    if len(beats)>1 and beats[0]['b']-beats[0]['a']>8:issues.append('Listen for a faster way into the opening question.')
    return issues
def asset_sheet(p,x,items,assets):
    j=deepcopy(p['sheet']);f=x['frame'];key=x['asset']
    item=next((a for a in items if a['id']==key),None)
    if type(f)!=int or not 0<=f<j['length'] or not item:raise ValueError('Check the insertion frame and file.')
    length=min(j['length']-f,round(float(x['seconds'])*60))
    if not 1<=length<=600:raise ValueError('Choose up to 10 seconds.')
    if item['kind']=='overlay':
        if not item['still']:length=min(length,item['frames'])
        j.setdefault('overlays',[]).append([f,f+length,key,item['mode'],100,0])
        return j,[]
    if item['kind']!='sound':raise ValueError('Choose a sound or visual.')
    if key in ('Bell.wav','Miss.wav'):raise ValueError('Verify answer cues in Effects → Combinations.')
    g=dict(name='Asset · '+item['name'][:40],rule='Editorial sound',at=f,layers=[combos.layer('sound',0,length,-22,key)])
    j,alerts=combos.prepare(j,g,-1,'duck',False,False,assets)
    if not j['groups'][-1]['layers'][0]['on']:raise ValueError('A cue already plays here. Choose a different frame.')
    return j,alerts
