"""Measure local style evidence, audition a real timeline and pin a version."""
from core import *
from copy import deepcopy
import story,styles,director,ai_center,brain
from PIL import ImageOps
import io
BASE=ROOT/'Campaigns'/'Lab'
PROFILE='lab-v1'
def folder(key):
    if not re.fullmatch('[a-f0-9]{12}',key):raise ValueError('Choose a style study.')
    return BASE/key
def get(key):
    return read(folder(key)/'study.json')
def draft_path(key):
    return folder(key)/'demo.mp4'
def blocks(args,size,watch):
    proc=sp.Popen(['ffmpeg','-v','error','-nostdin',*map(str,args),'-'],stdout=sp.PIPE,stderr=sp.DEVNULL)
    watch(proc)
    try:
        while chunk:=proc.stdout.read(size):
            yield chunk
        if proc.wait():raise ValueError('Reference decode failed. Try another file.')
    finally:
        if proc.poll() is None:proc.terminate()
        proc.wait();proc.stdout.close();watch(None)
def measure(src,assets,progress,watch):
    path=story.source(src,assets);fp=story.fingerprint(path)
    cache=BASE/('metrics-'+sig([fp,PROFILE])+'.json')
    if cache.exists():return read(cache)
    info=probe(path);fps=info['fps'];duration=info['seconds']
    if fps<=0 or duration<.2:raise ValueError('Use a reference with at least 0.2 seconds of video.')
    prev=None;diff=[];luma=[];sat=[];contrast=[];bands=np.zeros(48);count=0
    for buf in blocks(['-i',path,'-an','-vf','scale=80:48:flags=area','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo'],80*48*3*48,watch):
        v=np.frombuffer(buf,np.uint8).reshape(-1,48,80,3).astype(np.float32)
        gray=v.mean(axis=3)
        luma.extend(gray.mean(axis=(1,2)).tolist())
        contrast.extend(gray.std(axis=(1,2)).tolist())
        sat.extend(np.ptp(v,axis=3).mean(axis=(1,2)).tolist())
        # A bright edge band is only a possible text position. It is not OCR.
        edge=(np.abs(np.diff(gray,axis=2))>58)&(np.maximum(gray[:,:,1:],gray[:,:,:-1])>174)
        bands+=edge[:,:,10:69].sum(axis=(0,2))
        if prev is None:prev=gray[:1]
        diff.extend(np.abs(np.diff(np.concatenate([prev,gray]),axis=0)).mean(axis=(1,2)).tolist())
        prev=gray[-1:];count+=len(v)
        progress('Measuring motion and cuts',.74*min(1,count/fps/duration))
    if not count:raise ValueError('Reference contains no readable frames.')
    d=np.array(diff);median=float(np.median(d));threshold=max(24,median+6*np.median(np.abs(d-median)))
    hits=[]
    for i in np.flatnonzero(d>threshold):
        if not hits or (i-hits[-1])/fps>.18:hits.append(i)
        elif d[i]>d[hits[-1]]:hits[-1]=i
    cuts=[round(float(i/fps),3) for i in hits if .08<i/fps<duration-.08]
    spans=np.diff([0,*cuts,duration]);peaks=[];levels=[]
    if info['audio']:
        for buf in blocks(['-i',path,'-vn','-ar','8000','-ac','1','-f','s16le'],320*500,watch):
            samples=np.frombuffer(buf[:len(buf)//320*320],'<i2').astype(float).reshape(-1,160)
            levels.extend((20*np.log10(np.maximum(1e-6,np.sqrt((samples**2).mean(axis=1))/32768))).tolist())
            progress('Measuring transients and pauses',.74+.25*min(1,len(levels)*.02/duration))
    if levels:
        db=np.asarray(levels)
        for i in np.flatnonzero((np.diff(db,prepend=db[0])>9)&(db>-33)):
            if not peaks or i*.02-peaks[-1]>.16:peaks.append(round(float(i*.02),3))
    band=int(np.argmax(np.convolve(bands,np.ones(3),'same')[23:41]))+23
    pos=round((band+.5)/48,2) if bands[band]>max(1,bands.mean()*1.4) else None
    report=dict(source=src,fp=fp,frames=count,seconds=round(duration,3),fps=round(fps,3),width=info['w'],height=info['h'],
                cutCount=len(cuts),cuts=cuts[:160],medianShot=round(float(np.median(spans)),3),
                movement=round(median,2),luma=round(float(np.median(luma)),1),contrast=round(float(np.median(contrast)),1),
                chroma=round(float(np.median(sat)),1),edgeBand=pos,peakCount=len(peaks),peaks=peaks[:100],
                quietPct=round(100*float(np.mean(np.asarray(levels)<-42)),1) if levels else None,
                nearCuts=sum(any(abs(t-u)<.125 for u in peaks) for t in cuts[:160]))
    if story.fingerprint(path)!=fp:raise ValueError('Reference changed during analysis.')
    write(cache,report)
    return report

def learn(x,assets,notify,watch):
    ids=list(dict.fromkeys(x['sources']))
    if not 1<=len(ids)<=5:raise ValueError('Choose 1 to 5 references.')
    name=story.caption(x['name'],55)
    if not name:raise ValueError('Name this style.')
    BASE.mkdir(parents=True,exist_ok=True)
    reports=[]
    for i,key in enumerate(ids):
        report=measure(key,assets,lambda t,p:notify(f'{i+1}/{len(ids)} · '+t,.65*(i+p)/len(ids),0),watch)
        reports.append(report)
    def med(field):return float(np.median([r[field] for r in reports]))
    shot=med('medianShot');move=med('movement');bands=[r['edgeBand'] for r in reports if r['edgeBand']]
    knobs=dict(beat=round(min(12,max(.55,shot)),2),motion=round(min(80,12+move*3)),color=round(min(130,max(45,70+med('chroma')*.7))),
               size=34,y=round(float(np.median(bands)),2) if bands else .69,face='main',words=5,transition='soft',audio='source',
               captions=True,accent='w',cueLevel=-22)
    profile=dict(name=name,ratio=min(styles.RATIOS,key=lambda ratio:abs(eval_ratio(ratio)-med('width')/med('height'))),
                 fps=30 if med('fps')<40 else 60,favorites=[],lessons='',avoid='Avoid unverified outcomes, unsupported cutaways and competing sounds.',
                 story='Preserve the opening question, evidence, response and reaction. Check that a first-time viewer can follow.',
                 camera='Keep the speaker visible. Add movement only around motivated changes.',
                 effects=f'Measured median shot estimate {shot:.2f}s. Use this as an accent interval, preserve complete thoughts.',
                 captions='Verify typography and position against the sample. Bright edges alone do not identify text.',
                 sound='Preserve location audio and original reactions. A transient is not proof of an added effect.')
    requests=[]
    if x.get('useAI'):
        contact=Image.new('RGB',(240*4,144*len(ids)*2))
        samples=[]
        for i,r in enumerate(reports):
            path=story.source(r['source'],assets)
            for j in range(8):
                t=(j+.5)*r['seconds']/8
                raw=run(['ffmpeg','-v','error','-ss',str(max(0,t-1/r['fps'])),'-i',path,'-frames:v','1','-vf','scale=240:144:force_original_aspect_ratio=decrease','-c:v','png','-f','image2pipe','-'])
                if not raw:raise ValueError('Missing reference sample. Check the file.')
                img=Image.open(io.BytesIO(raw))
                contact.paste(img,(240*(j%4)+(240-img.width)//2,144*(2*i+j//4)+(144-img.height)//2))
                notify('Collecting visual evidence',.66+.08*(i+j/8)/len(ids),0)
            scan=director.analysis(dict(source=r['source'],info=probe(path)),assets,lambda t,p,f:notify(t,.75+.05*(i+p)/len(ids),0),watch)
            words=scan.get('words',[])
            samples.append(dict(metrics=r,words=words if len(words)<=850 else words[:400]+words[len(words)//2:len(words)//2+200]+words[-250:]))
        with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
            pic=Path(tmp)/'evidence.jpg';contact.save(pic,quality=90)
            advice=ai_center.run_ai(x['_ai'],brain.guide('style'),dict(references=samples),pic,notify,watch)
        requests=brain.resources(advice.get('resources',[]))
        for f in styles.FIELDS:
            if type(advice.get(f)) is str and advice[f].strip():profile[f]=story.caption(advice[f],760)
        for f,options in brain.ENUMS.items():
            if f!='audio' and advice.get(f) in options:knobs[f]=advice[f]
        if type(advice.get('captionsVisible')) is bool:knobs['captions']=advice['captionsVisible']
    key=story.uid();folder(key).mkdir()
    result=dict(id=key,resources=requests,reports=reports,profile=profile,knobs=knobs,ai=bool(x.get('useAI')),created=int(time.time()))
    write(folder(key)/'study.json',result)
    return result
def eval_ratio(r):
    a,b=r.split(':');return int(a)/int(b)
def prepare(x,assets):
    study=get(x['study'])
    v=deepcopy(study['profile'])
    for field in (*styles.FIELDS,'name'):
        v[field]=story.caption(x['profile'].get(field,v[field]),55 if field=='name' else 800)
    v['ratio']=x['profile'].get('ratio',v['ratio']);v['fps']=x['profile'].get('fps',v['fps'])
    if not v['name'] or v['ratio'] not in styles.RATIOS or v['fps'] not in (30,60):raise ValueError('Check the style settings.')
    for r in study['reports']:
        if story.fingerprint(story.source(r['source'],assets))!=r['fp']:raise ValueError('A reference has changed. Analyze again.')
    v['recipe']=dict(brain.settings(x['knobs']),study=study['id'],resources=brain.resources(x.get('resources',study.get('resources',[]))))
    return study,v
def demo(x,assets,notify,watch):
    study,v=prepare(x,assets)
    key=study['id'];path=story.source(x['source'],assets);info=probe(path)
    start=float(x.get('start',0))
    end=min(info['seconds'],start+5)
    if not 0<=start<=end-.25:raise ValueError('Choose a demo start inside the footage.')
    notify('Preparing calibration',.03,0)
    # The demo uses real audio. Caption sample text is supplied separately by the editor.
    sample=story.caption(x.get('sample',''),95)
    data=dict(words=[],faces=[],cuts=[])
    if story.current(x['source'],path):
        data=read(PROJ/(x['source']+'.scan'))
    if sample:
        data=dict(data,words=[[start+i*(end-start)/len(sample.split()),start+(i+.8)*(end-start)/len(sample.split()),word,1] for i,word in enumerate(sample.split())])
    j=director.assemble(info,data,dict(ranges=[[start,end]]))
    j=brain.apply(j,v,assets,[],demo=True)
    p=dict(id='study',sheet=j,info=info,source=x['source'],locks=[])
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        out=Path(tmp)/'demo.mp4'
        render(p,assets,out,notify)
        notify('Verifying sample',.99,0)
        os.replace(out,draft_path(key))
    study.update(resources=v['recipe']['resources'],profile={k:w for k,w in v.items() if k!='recipe'},knobs=x['knobs'],
                 demo=dict(signature=sig(v),source=x['source'],start=start,sample=sample,fp=story.fingerprint(path),token=story.uid()))
    write(folder(key)/'study.json',study)
    return study
def lock(x,items,assets):
    study,v=prepare(x,assets)
    demo=study.get('demo',{})
    if demo.get('source')!=x['source'] or demo.get('start')!=float(x.get('start',0)) or demo.get('sample')!=story.caption(x.get('sample',''),95):
        raise ValueError('Preview these demo settings before locking the style.')
    if demo.get('signature')!=sig(v) or demo.get('token')!=x.get('token') or not draft_path(study['id']).is_file():
        raise ValueError('Preview the current settings before locking the style.')
    if story.fingerprint(story.source(demo['source'],assets))!=demo['fp']:raise ValueError('Demo footage changed. Preview again.')
    existing=study.get('style')
    if existing and styles.resolve(styles.catalog(),existing)['version']!=study.get('version'):
        raise ValueError('This style was revised separately. Start a new study.')
    key=styles.change(dict(revision=x['revision'],style=existing,profile=v,op='styleSave'),items,[],recipe=v['recipe'])
    study.update(style=key,version=styles.resolve(styles.catalog(),key)['version'])
    write(folder(study['id'])/'study.json',study)
    return key
