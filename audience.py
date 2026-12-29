"""Read-only metrics imports. Measured values stay separate from approved observations."""
from core import *
import csv, io, styles, story, review
from scout import target,stamp,clean
BASE=story.BASE/'Reports'
def table(text):
    text=text.lstrip('\ufeff \n\r')
    if not text:raise ValueError('Choose a CSV or paste a report with a header row.')
    head=text.splitlines()[0]
    sep=max([',',';','\t'],key=head.count)
    key=lambda name:re.sub(r'[^a-z0-9%]','',name.strip().lower().replace('percentage','percent'))
    reader=csv.reader(io.StringIO(text),delimiter=sep)
    names=[key(n) for n in next(reader)]
    rows=[dict(zip(names,row)) for row in reader if any(v.strip() for v in row)]
    if not 1<=len(rows)<=25000:raise ValueError('Use 1–25,000 data rows per file.')
    return names,rows
def val(t):
    n=float(str(t).strip().replace(',','').replace('%',''))
    if not math.isfinite(n) or n<0:raise ValueError('Only finite, nonnegative measurements are supported.')
    return n
def parse(text,seconds,video):
    names,rows=table(text)
    find=lambda options:next((n for n in options if n in names),None)
    ident=find(['videoid','video','content','youtubevideoid'])
    if ident:
        if not video:raise ValueError('Paste the published link to select a video from this report.')
        rows=[r for r in rows if r.get(ident,'').strip()==video]
        if not rows:raise ValueError('No row matches that YouTube ID. Check the published link.')
    pos=find(['elapsedvideotimeratio','elapsedvideotime%','elapsedvideotimepercent','videoposition%','position%','time%','seconds','time','timestamp','elapsedvideotime','elapsedvideotimeseconds','elapsedvideotimes'])
    rate=find(['audiencewatchratio','absoluteaudienceretention%','audienceretention%','audienceretention','retention%','retention','absoluteretention%','absoluteaudienceretention'])
    if pos and rate:
        points=[]
        for r in rows:
            t=r[pos].strip();y=r[rate].strip()
            if not t or not y:continue
            if ':' in t:sec=stamp(t)
            elif pos=='elapsedvideotimeratio':sec=val(t)*seconds
            elif '%' in t+pos or 'percent' in pos:sec=val(t)*seconds/100
            else:sec=val(t)
            v=val(y)*(100 if rate=='audiencewatchratio' and '%' not in y else 1)
            if not 0<=sec<=seconds+.05 or not math.isfinite(v):raise ValueError('Retention timestamps do not match this export.')
            points.append([round(min(sec,seconds),4),round(v,3)])
        points.sort()
        if len(points)<2 or len({t for t,y in points})!=len(points):raise ValueError('Use one curve with at least two distinct times and no duplicate times.')
        return dict(points=points)
    if len(rows)!=1:raise ValueError('Choose a single video summary or a timed retention report.')
    fields={}
    for label,options in [('Views',['views']),('Engaged views',['engagedviews']),('Likes',['likes']),('Comments',['comments','commentsadded']),('Average viewed %',['averagepercentviewed%','averagepercentviewed','averageviewpercent','averageviewdurationpercent']),('Average watch (s)',['averageviewduration','averageviewdurationseconds']),('Stayed to watch %',['stayedtowatch%','stayedtowatch']),('Shares',['shares'])]:
        k=find(options)
        if k and rows[0].get(k,'').strip() not in ('','-','—'):
            s=rows[0][k]
            fields[label]=stamp(s) if label=='Average watch (s)' and ':' in s else val(s)
    if not fields:raise ValueError('Unsupported columns. Try seconds,retention% or a YouTube Studio video summary.')
    return dict(metrics=fields)
def events(p):
    j=p['sheet'];out=[]
    def add(t,label):
        if t>=0:out.append([round(t,3),str(label)[:90]])
    for row in j['shots']:add(row[0]/60,'Cut')
    for f,c,n in j['tints']:add(f/60,c+' verdict')
    for f in j['wipes']:add(f/60,'Wipe')
    for g in j.get('groups',[]):add(g['at']/60,g['name'])
    for a,k,*_ in [*j['sounds'],*combos.cues(j)]:add(a,'Sound · '+k)
    for b in p.get('storyboard',{}).get('beats',[]):add(b['frame']/60,'Plan · '+b['role'])
    return sorted(out)
def describe(report,p):
    pts=report.get('points',[])
    delta=[dict(start=a,at=b,change=round(v-u,3),level=v) for (a,u),(b,v) in zip(pts,pts[1:])]
    highlights=[]
    for sign in (-1,1):
        candidates=sorted((d for d in delta if sign*d['change']>0),key=lambda d:-sign*d['change'])[:3]
        for hit in candidates:
            hit['events']=[[t,k] for t,k in events(p) if hit['start']-.5<=t<=hit['at']+.5][:10]
            highlights.append(hit)
    return dict(report,changes=highlights)
def action(x):
    style=styles.pick_style(x,None)
    BASE.mkdir(exist_ok=True);file=BASE/(sig(style)+'.json')
    db=read(file) if file.exists() else {}
    if x['op']=='audList':
        return {k:dict(label=v['label'],video=v['video'],metrics=v.get('metrics',{}),points=len(v.get('points',[]))) for k,v in db.items()}
    key=x['memory']
    if not re.fullmatch('[a-z0-9_-]{1,60}',key):raise ValueError('Select an export.')
    p=read(MEM/key/'cut.json')
    if styles.key(p)!=style:raise ValueError('Switch to the export’s style.')
    if x['op']=='audForget':
        db.pop(key,None);write(file,db);return True
    r=db.get(key,{})
    if x['op']=='audRead':return describe(r,p)
    if x['op']=='audTeach':
        if not r or x.get('approve') is not True:raise ValueError('Review the imported data first.')
        note=clean(x.get('text'),440)
        if not note:raise ValueError('Write an editing lesson in your own words.')
        review.change(p,dict(op='addNote',scope='style',start=0,end=p['sheet']['length'],element='Export '+key,kind='Improve',text=note))
        return True
    if x['op'] not in ('audPreview','audSave'):raise ValueError('Unknown report request.')
    video=''
    if x.get('url','').strip():
        kind,video,_=target(x['url'])
        if kind!='video':raise ValueError('Paste the published video or Shorts link.')
    label=clean(x.get('label'),90)
    if not label:raise ValueError('Label the reporting period or snapshot.')
    data=parse(x['text'],p['sheet']['length']/60,video)
    if r and (r['video'],r['label'])!=(video,label) and not x.get('replace'):
        raise ValueError('Different video or reporting period. Select Replace to discard the previous snapshot.')
    r=dict({} if x.get('replace') else r,video=video,label=label,at=int(time.time()),**data)
    if x['op']=='audSave':
        if x.get('confirm')!=sig(r.get('points',[])+[r.get('metrics',{}),video,label,key]):raise ValueError('Review the updated import before saving.')
        db[key]=r;write(file,db)
    return dict(describe(r,p),confirm=sig(r.get('points',[])+[r.get('metrics',{}),video,label,key]))
