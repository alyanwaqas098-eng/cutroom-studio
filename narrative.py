"""Local story board. A timeline can only be built from checked source intervals."""
from collections import Counter
import re
import story,styles,evidence,director
from core import read,write,PROJ,validate,sig

ROLES=('Hook','Context','Flashback','Stakes','Turn','Reaction','Payoff')
def matching(rows,a,b):
    return [r for r in rows if r['a']<b and r['b']>a]

def candidates(rows):
    names={}
    for i,r in enumerate(rows):
        for name in re.findall(r"(?<![.!?])\b[A-Z][a-z]{2,18}\b",r['text']):
            if name in ('Yes','The','That','You','What','This','Okay','Well','Can','And','But','How','Who','Now','Why','Wait','Just','Yeah','Let','They','Then','Our','Did','Look','All','Hey','Not','For','With','Are','There','Will','Here','When','Where','Your','Have','Guys','She','Please','Because'):continue
            names.setdefault(name,[]).append(i)
    return [dict(term=n,hits=ids[:30],count=len(ids)) for n,ids in sorted(names.items(),key=lambda x:-len(x[1])) if len(ids)>=2][:18]

def signals(rows):
    events=[]
    for i,r in enumerate(rows):
        kind=next((name for name,pat in [('Commitment',r'\b(promise|swear|trust|deal|give my word)\b'),('Stakes',r'\b(eliminat\w*|lose|survive|win|last|million|prize|vote)\b'),('Turn',r'\b(but|instead|actually|unless|until|however|except)\b'),('Question',r'\?')] if re.search(pat,r['text'],re.I)),None)
        if kind:events.append([i,kind])
    return events

def enrich(result,db,style,cam,source):
    slot=styles.pin_key(style,cam,source)
    state=db.get('director',{}).get(slot,{})
    if state.get('fp')!=result.get('fingerprint'):state={}
    result['board']=state
    result['events']=signals(result['rows'])
    result['terms']=candidates(result['rows'])
    result['reservations']=occupied(db,slot,result.get('fingerprint'))
    for pick in result.get('picks',[])+result.get('review',[]):
        source_rows=matching(result['rows'],pick['a'],pick['b'])
        pick['check']=checks(source_rows)
        pick['reserved']=next((r['name'] for r in result['reservations'] if crosses(r,pick)),None)

def crosses(a,b):
    return min(a['b'],b['b'])>max(a['a'],b['a'])+.02

def occupied(db,slot,fp):
    return [r for r in db.get('payoffs',{}).get(slot,[]) if r['fp']==fp]

def checks(rows):
    issues=[]
    if not rows:return ['No transcript evidence here. Review picture and original sound.']
    if re.match(r'^(he|she|they|it|this|that|so|because)\b',rows[0]['text'],re.I):
        issues.append('The opening may need a name or context.')
    if rows[-1]['text'].rstrip().endswith('?'):issues.append('Ends on a question. Check that this is intentional.')
    if not re.search(r'[.!?][\'"]?$',rows[-1]['text']):issues.append('Check whether the last word is cut off.')
    if any(r.get('confidence',1)<.75 for r in rows):issues.append('Low transcription confidence. Verify the audio.')
    return issues

def checked(x,data,db,slot):
    beats=[];notes=[];rows=[];last=None
    if len(x['beats'])>32:raise ValueError('Use up to 32 beats per cut.')
    frames=0
    for raw in x['beats']:
        a,b=story.span(raw,data['info'])
        if raw['role'] not in ROLES:raise ValueError('Unknown beat.')
        beat=dict(a=a,b=b,role=raw['role'],frame=frames)
        frames+=int((b-a)*60+.00001)
        included=matching(data['rows'],a,b)
        beat['evidence']=story.caption(' '.join(r['text'] for r in included),500)
        if any(crosses(old,beat) for old in beats):notes.append('Source footage repeats. Check the replay is intentional.')
        if last is not None and a<last-.05 and beat['role']!='Flashback':notes.append('Time goes backwards. Check context around the cut.')
        if included and (included[0]['a']<a-.1 or included[-1]['b']>b+.1):notes.append('A trim falls inside a transcript passage. Listen across the cut.')
        last=b;rows+=included;beats.append(beat)
    if frames>60*300:raise ValueError('Keep the rough cut under five minutes.')
    if beats and beats[0]['role']!='Hook':notes.append('Check what draws a viewer in at the start.')
    if not any(b['role']=='Payoff' for b in beats):notes.append('Label the moment that answers the opening.')
    if not any(b['role'] in ('Stakes','Context','Flashback') for b in beats):notes.append('Would a new viewer understand the stakes?')
    brief=story.caption(x.get('brief',''),900)
    keywords=story.terms(brief)
    matches=sorted(keywords&story.terms(' '.join(r['text'] for r in rows)))
    if keywords and not matches:notes.append('No matching brief words in selected dialogue. Check visual evidence.')
    import brain
    notes+=checks(rows)+brain.board_check(beats)
    return dict(beats=beats,title=story.caption(x.get('title',''),72),brief=brief,fp=data['fingerprint'],
                issues=list(dict.fromkeys(notes)),matches=matches[:10],frames=frames)

def work(x,assets):
    with story.lock:
        source=x['source'];cam=x.get('campaign') or ''
        db=story.catalog();campaign=story.campaign(db,cam);style=styles.pick_style(x,campaign)
        slot=styles.pin_key(style,cam,source)
        data=story.index(source,assets)
        if data['fingerprint']!=x.get('fp'):raise ValueError('Footage changed. Reopen Clip Finder.')
        if x['op']=='storyRank':
            picks=story.rank(data['rows'],data['cuts'],data['peaks'],data['info']['seconds'],int(x['duration']),story.caption(x['brief'],900))
            enrich(dict(data,picks=picks),db,style,cam,source)
            return picks
        current=db.setdefault('director',{}).get(slot,{})
        if current.get('fp')!=data['fingerprint']:current={}
        board=checked(x,data,db,slot)
        board['rev']=current.get('rev',0)
        if x['op']=='storyCheck':return board
        if x.get('revision',0)!=board['rev']:raise ValueError('Board changed. Refresh before saving.')
        board['rev']+=1
        board['cast']=story.caption(x.get('cast',''),500)
        if campaign and source not in campaign['sources']:campaign['sources'].append(source)
        db['director'][slot]=board
        if x['op']=='storySave':
            write(story.DB,db)
            return board
        if not board['beats']:raise ValueError('Add a source beat first.')
        payoffs=[b for b in board['beats'] if b['role']=='Payoff']
        reservations=db.setdefault('payoffs',{}).setdefault(slot,[])
        for r in occupied(db,slot,data['fingerprint']):
            if any(crosses(b,r) for b in payoffs) and not x.get('allowRepeat'):
                raise ValueError('Payoff already used in '+r['name']+'. Choose another or explicitly allow reuse.')
        scan=PROJ/(source+'.scan')
        raw=read(scan) if scan.exists() else {}
        if not evidence.scan_matches(raw,data['fingerprint']):
            raise ValueError('Current word timestamps required. Refresh analysis before assembling.')
        name=board['title'] or 'Story '+story.clock(board['beats'][0]['a'])
        p=story.create_range(dict(source=source,name=name,**board['beats'][0]),assets,data['info'])
        ranges=[[r['a'],r['b']] for r in board['beats']]
        sheet=director.assemble(p['info'],raw,dict(ranges=ranges))
        import brain
        sheet=brain.apply(sheet,styles.resolve(styles.catalog(),style),assets,board['beats'])
        validate(sheet,p['info'],assets)
        p.pop('origin')
        p.update(sheet=sheet,storyboard=board,notes=board['brief'] or name)
        styles.pin(p,style)
        p['assetNeeds']=brain.initial_needs(p)
        db['links'][p['id']]=dict(campaign=cam,stage='Editing')
        for b in payoffs:reservations.append(dict(a=b['a'],b=b['b'],id=p['id'],name=name,fp=board['fp']))
        write(PROJ/(p['id']+'.json'),p)
        write(story.DB,db)
        return dict(id=p['id'],rev=1)
