"""Source-relative event presets, fully resolved before preview or export."""
from pathlib import Path
import json, math, re, uuid
from copy import deepcopy

FILE=Path(__file__).resolve().parent/'Campaigns'/'combinations.json'
VISUAL=('push','impact','drift','shake','red','green','wipe','flash','mono','focus','emphasis','dip')
def layer(kind,offset,length,amount=60,asset='',anchor=0):
    return dict(kind=kind,offset=offset,length=length,amount=amount,asset=asset,anchor=anchor,on=True)
def recipe(label,rule,*layers):
    return dict(name=label,rule=rule,layers=list(layers))
BUILTINS={
    'dip':recipe('Dip to black','Use at a genuine break in time or place. Keep dialogue running.',
        layer('dip',-8,17,82)),
    'settle':recipe('Focus settle','Settle onto a new subject without an extra sound.',
        layer('focus',-4,14,42),layer('push',0,52,24)),
    'accent':recipe('Word accent','Emphasize a single verified word with a small push.',
        layer('emphasis',0,15,42),layer('impact',0,24,21)),
    'wrong':recipe('Wrong answer','Use on a confirmed miss. Keep an existing source buzzer instead of layering a second one.',
        layer('red',0,26,83),layer('impact',0,30,45),layer('shake',0,12,30),layer('emphasis',0,16,42),layer('sound',0,34,-16,'Miss.wav',.124)),
    'right':recipe('Correct answer','Only after confirmation. Skip the added bell when the source carries the result.',
        layer('green',0,25,76),layer('impact',0,26,39),layer('emphasis',0,20,48),layer('sound',0,23,-17,'Bell.wav',.115)),
    'past':recipe('Flashback','At an actual time change. Use one short rewind, away from the opening word.',
        layer('wipe',-8,36,76),layer('mono',0,54,65),layer('sound',0,21,-19,'Wipe.wav',.146)),
    'reveal':recipe('Reveal','Use the actual reveal frame. Keep speech and natural reactions clear.',
        layer('impact',0,34,52),layer('focus',0,14,24),layer('flash',0,10,24),layer('emphasis',0,18,55)),
    'tension':recipe('Build tension','Slow move into a decision. Let the room tone play.',
        layer('push',0,96,52),layer('drift',0,96,32)),
    'quiet':recipe('Reaction hold','Protect a pause or a laugh. No added hit.',
        layer('push',0,62,25),layer('emphasis',0,17,18)),
    'whip':recipe('Whip cut','Bridge a genuine movement or a change in location.',
        layer('drift',-10,24,87),layer('focus',-8,18,80),layer('flash',0,9,24)),
    'closing':recipe('Last word','On the last meaningful word. Use only when the source has room.',
        layer('impact',0,54,34),layer('mono',0,75,43),layer('sound',0,90,-21,'End1.wav',.008))
}
def library(style):
    raw=json.loads(FILE.read_text('utf8')) if FILE.exists() else {}
    return {**BUILTINS,**raw.get(style,{})}
def valid(g,assets,n=None):
    if not isinstance(g,dict) or not 1<=len(g['name'].strip())<=55 or len(g.get('rule',''))>400:raise ValueError('Name the combination and keep its rule under 400 characters.')
    if not 1<=len(g['layers'])<=16:raise ValueError('Use 1–16 layers.')
    if n is not None and (type(g['at'])!=int or not 0<=g['at']<n):raise ValueError('Place the event inside the timeline.')
    for l in g['layers']:
        k=l['kind'];a=l['offset'];b=l['length'];v=l['amount']
        if type(a)!=int or type(b)!=int or not -600<=a<=600 or not 1<=b<=600:raise ValueError('Check timing in frames.')
        if type(v) not in (int,float) or not math.isfinite(v) or type(l['on'])!=bool:raise ValueError('Invalid intensity.')
        if k=='sound':
            if not -60<=v<=0 or not 0<=l['anchor']<b/60:raise ValueError('Check level and sound impact offset.')
            if l['on'] and (l['asset'] not in assets or Path(assets[l['asset']]).suffix.lower() not in ('.mp3','.wav','.flac','.m4a','.ogg')):raise ValueError('Choose an available sound or mute the layer.')
        elif k not in VISUAL or not 0<=v<=100:raise ValueError('Invalid effect layer.')
        if n and l['on'] and (g['at']+a>=n or g['at']+a+b<=0):raise ValueError('A layer lies outside the cut. Adjust its start or mute it.')
        if n and k=='sound' and l['on'] and g['at']+a<0:raise ValueError('Sound impact precedes the cut.')
    if n and not any(l['on'] for l in g['layers']):raise ValueError('Enable at least one layer or remove the combination.')

def validate(sheet,assets):
    if len(sheet.get('groups',[]))>150:raise ValueError('Too many combinations.')
    for g in sheet.get('groups',[]):
        valid(g,assets,sheet['length'])
        colors={l['kind'] for l in g['layers'] if l['on'] and l['kind'] in ('red','green')}
        if colors and (len(colors)>1 or g.get('confirmed') is not True):raise ValueError('Confirm one result per combination.')
        forbidden='Bell.wav' if 'red' in colors else 'Miss.wav' if colors else None
        if forbidden and any(l['on'] and l['kind']=='sound' and l['asset']==forbidden for l in g['layers']):
            raise ValueError('This sound contradicts the verdict. Swap or mute it.')

def store(style,g,assets):
    from core import read,write
    valid(g,assets)
    raw=read(FILE) if FILE.exists() else {}
    key=uuid.uuid4().hex[:12]
    raw.setdefault(style,{})[key]={k:g[k] for k in ('name','rule','layers')}
    write(FILE,raw)
    return key

def layers(j):
    for g in j.get('groups',[]):
        for l in g['layers']:
            if l['on']:yield g['at']+l['offset'],l
def cues(j):
    for f,l in layers(j):
        if l['kind']=='sound':yield [f/60,l['asset'],l['anchor'],l['amount'],l['length']/60]
def parts(j):
    for f,l in layers(j):
        k=l['kind'];a=f
        if k=='sound':a-=l['anchor']*60
        lane='audio' if k=='sound' else 'captions' if k=='emphasis' else 'video' if k in VISUAL[:4] else 'effects'
        yield 'combo_'+lane,math.floor(a),math.ceil(a+l['length']),[f,l]
def active(j,f):
    for start,l in layers(j):
        if start<=f<start+l['length'] and l['kind']!='sound':
            yield l['kind'],(f-start)/l['length'],l['amount']/100
def prepare(j,g,index,policy,confirmed,source_sound,assets):
    """Resolve the exact rows with source speech protection before saving."""
    if policy not in ('duck','quiet','manual'):raise ValueError('Unknown voice protection mode.')
    candidate=deepcopy(j)
    groups=candidate.setdefault('groups',[])
    if index!=-1:
        if not 0<=index<len(groups):raise ValueError('Reopen this preset.')
        groups.pop(index)
    if g is None:return candidate,[]
    g=deepcopy(g);alerts=[]
    if any(l['on'] and l['kind'] in ('red','green') for l in g['layers']) and not confirmed:raise ValueError('Confirm the actual result before using a verdict color.')
    valid(g,assets,j['length'])
    existing=j['sounds']+list(cues(candidate))
    speech=list(j['captions'])
    for l in g['layers']:
        if not l['on'] or l['kind']!='sound':continue
        t=(g['at']+l['offset'])/60
        a=t-l['anchor'];b=a+l['length']/60
        level=l['amount']
        if source_sound or any(abs(r[0]-t)<.18 for r in existing) and policy!='manual':
            l['on']=False;alerts.append('Muted the added cue to avoid a doubled impact.');continue
        if any(abs(r[0]-t)<1.3 and r[1]==l['asset'] for r in existing):
            alerts.append('The same cue repeats within 1.3 seconds.')
            if policy!='manual':l['on']=False;continue
        if policy!='manual' and any(r[0]<b and r[1]>a for r in speech):
            if policy=='quiet':l['on']=False;alerts.append('Muted a cue overlapping captions.');continue
            l['amount']=min(level,-24)
            if level>-24:alerts.append('Reduced the cue to −24 dB over captioned dialogue.')
        existing.append([t,l['asset']])
    g.update(confirmed=bool(confirmed),policy=policy)
    if index==-1:groups.append(g)
    else:groups.insert(index,g)
    return candidate,alerts
