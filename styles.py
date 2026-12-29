"""Versioned editorial profiles. Source indexes and actual media remain shared."""
from pathlib import Path
import json, re, uuid
from copy import deepcopy

ROOT=Path(__file__).resolve().parent
FILE=ROOT/'Campaigns'/'styles.json'
BASE='original'
FIELDS=('story','camera','captions','effects','sound','avoid','lessons')
RATIOS=('3:4','9:16','1:1','4:5','16:9')
DEFAULT=dict(name='High Energy Shorts',story='Open with a question. Rewind briefly for context. End on the real response.',
             camera='Track the speaker. Push in on a change in emotion and hold for the reaction.',
             captions='Expressive type with emphasis on key words. Protect faces.',
             effects='Reserve red and green for confirmed results.',sound='Preserve dialogue and source score. Use motivated cues.',
             avoid='No invented outcomes or decorative pops.',lessons='',ratio='3:4',fps=60,favorites=[],version=1)

def catalog():
    if FILE.exists():return json.loads(FILE.read_text(encoding='utf-8-sig'))
    return dict(active=BASE,profiles={BASE:[deepcopy(DEFAULT)]},globalNotes='',revision=0)

def key(obj):
    return (obj or {}).get('style',BASE)

def resolve(data,style,version=None):
    versions=data['profiles'].get(style)
    if not versions:raise ValueError('Open a valid style workspace.')
    if version is None:version=len(versions)
    if type(version)!=int or not 1<=version<=len(versions):
        raise ValueError('Unknown style version.')
    return dict(versions[version-1],id=style)

def pinned(p,data=None):
    return resolve(data or catalog(),key(p),p.get('styleVersion',1))

def pin(p,style,version=None):
    v=resolve(catalog(),style,version)
    p.update(style=style,styleVersion=v['version'])
    return p

def scope(style,campaign=''):
    if campaign:return 'campaign:'+campaign
    return '' if style==BASE else 'style:'+style

def pin_key(style,campaign,source):
    prefix=scope(style,campaign)
    return prefix+'/'+source if prefix else source

def description(p,campaign=None,assets=None):
    data=catalog()
    v=pinned(p,data)
    v['globalNotes']=data['globalNotes']
    v['projectOverride']=p.get('styleOverride','')
    v['campaignBrief']=(campaign or {}).get('brief','')
    v['campaignNotes']=(campaign or {}).get('notes','')
    if assets is not None:
        v['favoriteAssets']=[dict(id=i,name=Path(assets[i]).stem) for i in v['favorites'] if i in assets]
    return v

def change(x,items,presets,recipe=None):
    from core import write
    db=catalog()
    if x.get('revision')!=db['revision']:raise ValueError('Styles changed. Refresh first.')
    style=x.get('style')
    if x['op']=='styleSave':
        if style:resolve(db,style)
        else:style=uuid.uuid4().hex[:12]
        v=x['profile']
        name=' '.join(str(v.get('name','')).split())
        if not 1<=len(name)<=55:raise ValueError('Choose a name up to 55 characters.')
        for other,versions in db['profiles'].items():
            if other!=style and versions[-1]['name'].casefold()==name.casefold():
                raise ValueError('This name is in use.')
        if v['ratio'] not in RATIOS or v['fps'] not in [30,60]:raise ValueError('Invalid output defaults.')
        favorites=list(dict.fromkeys(v.get('favorites',[])))
        ids={i['id'] for i in items if i['kind']!='clip'}|{a[0] for a in presets}
        if len(favorites)>100 or any(i not in ids for i in favorites):raise ValueError('Choose up to 100 available assets.')
        row={k:str(v.get(k,'')).strip() for k in FIELDS}
        if any(len(s)>800 for s in row.values()):raise ValueError('Use up to 800 characters per note.')
        versions=db['profiles'].setdefault(style,[])
        recipe=recipe or (versions[-1].get('recipe') if versions else None)
        if recipe:row['recipe']=deepcopy(recipe)
        versions.append(dict(row,name=name,ratio=v['ratio'],fps=v['fps'],favorites=favorites,version=len(versions)+1))
    elif x['op']=='styleGlobal':
        value=x['notes'].strip()
        if len(value)>800:raise ValueError('Use up to 800 characters.')
        db['globalNotes']=value
        style=db['active']
    elif x['op']=='styleActivate':resolve(db,style)
    else:raise ValueError('Unknown workspace action.')
    db.update(active=style,revision=db['revision']+1)
    write(FILE,db)
    return style

def dashboard(raw,mem,selected=None):
    data=catalog()
    style=selected or data['active']
    active=resolve(data,style)
    db=raw['db']
    all_projects=raw['projects']
    campaigns={k:v for k,v in db['campaigns'].items() if key(v)==style}
    projects=[p for p in all_projects if key(p)==style]
    links={p['id']:db['links'][p['id']] for p in projects if p['id'] in db['links']}
    pins={}
    for src in raw['sources']:
        k=src['id']
        pins[k]=db['pins'].get(pin_key(style,'',k),[])
    for cam in campaigns.values():
        cam['moments']={k:db['pins'].get(pin_key(style,cam['id'],k),[]) for k in cam['sources']}
    profiles=[dict(resolve(data,k),projects=sum(key(p)==k for p in all_projects),
                   campaigns=sum(key(c)==k for c in db['campaigns'].values())) for k in data['profiles']]
    raw.update(projects=projects,exports=[m for m in mem if key(m)==style],
               db=dict(campaigns=campaigns,links=links,pins=pins,clips={k:v for k,v in db['clips'].items() if key(v)==style}),
               styles=profiles,active=active,styleRevision=data['revision'],globalNotes=data['globalNotes'])
    return raw

def pick_style(x,cam):
    style=x.get('style') or key(cam)
    if cam and key(cam)!=style:raise ValueError('Campaign belongs to another workspace.')
    resolve(catalog(),style)
    return style
