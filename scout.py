"""Local YouTube Scout. Only normalized public YouTube targets reach the downloader."""
from core import *
import html,urllib.parse as url
import story,styles,youtube_data,http.client
from collections import Counter
from bisect import bisect_left
BASE=story.BASE/'Scout'
VID=r'[A-Za-z0-9_-]{11}'
CHANNEL=r'UC[A-Za-z0-9_-]{22}'
YT='https://www.youtube.com/'
def video(key):
    if not isinstance(key,str) or not re.fullmatch(VID,key):raise ValueError('Use a valid YouTube video ID.')
    return YT+'watch?v='+key
def target(text,section='videos'):
    raw=' '.join(text.strip().split())
    if not 1<=len(raw)<=600:raise ValueError('Enter a creator, topic or YouTube link.')
    if section not in ('videos','shorts','streams'):raise ValueError('Choose a channel tab.')
    if re.fullmatch(CHANNEL,raw):raw=YT+'channel/'+raw
    if raw.startswith('@') and ' ' not in raw:raw=YT+raw
    if re.match(r'^(?:(?:www|music|m)\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)/',raw,re.I):raw='https://'+raw
    if not re.match('https?://',raw,re.I):
        if '://' in raw or raw.startswith(('/','-')):raise ValueError('Use a YouTube link or search phrase.')
        return 'search',raw,0
    parsed=url.urlsplit(raw)
    host=parsed.hostname or ''
    if host not in ('www.youtube.com','m.youtube.com','youtube.com','music.youtube.com','youtu.be','www.youtu.be','youtube-nocookie.com','www.youtube-nocookie.com') or parsed.username or parsed.port:
        raise ValueError('Only YouTube links are supported.')
    path=url.unquote(parsed.path).strip('/').split('/')
    head=path[0];args=dict(url.parse_qsl(parsed.query))
    offset=args.get('t') or args.get('start') or dict(url.parse_qsl(parsed.fragment)).get('t','')
    t=re.fullmatch(r'(?:(\d{1,3})h)?(?:(\d{1,5})m)?(\d{1,7})?s?',offset)
    sec=sum(int(v or 0)*f for f,v in zip((3600,60,1),t.groups())) if t else 0
    if host.endswith('youtu.be'):key=head
    elif head in ('shorts','embed','live','v') and len(path)>1:key=path[1]
    elif head=='watch' and 'v' in args:key=args['v']
    elif head in ('playlist','watch') and re.fullmatch(r'[\w-]{2,100}',args.get('list','')):
        return 'list',YT+'playlist?list='+args['list'],0
    else:
        if head.startswith('@'):name=head
        elif head in ('c','channel','user') and len(path)>1:name=head+'/'+path[1]
        elif head not in ('watch','shorts','playlist','embed','live','results','feed','clip','redirect'):name=head
        else:raise ValueError('Paste a video, Shorts, playlist or channel URL.')
        if not re.fullmatch(r'(?:(?:c|channel|user)/|@)?[\w.\-·]{1,100}',name) or name.split('/')[-1] in ('.','..'):raise ValueError('Check the channel URL.')
        if len(path)>1 and path[-1] in ('videos','shorts','streams'):section=path[-1]
        return 'channel',YT+url.quote(name,safe='/@')+'/'+section,0
    video(key)
    return 'video',key,sec

def clean(s,n=170):return story.caption(s or '',n)
def num(x):
    return x if type(x) in (float,int) and math.isfinite(x) and x>=0 else None
def item(raw,channel=''):
    key=raw['id'];video(key)
    cid=raw.get('channel_id') or ''
    return dict(id=key,title=clean(raw.get('title')) or key,channel=clean(raw.get('channel') or raw.get('uploader') or channel,90),
                creator=cid if re.fullmatch(CHANNEL,cid) else '',views=num(raw.get('view_count')),duration=num(raw.get('duration')),
                date=clean(raw.get('upload_date'),8),live=raw.get('live_status') in ('is_live','is_upcoming'))
def scope(x):
    cam=x.get('campaign') or ''
    style=styles.pick_style(x,story.campaign(story.catalog(),cam))
    folder=BASE/sig([style,cam])
    folder.mkdir(parents=True,exist_ok=True)
    return folder
def record(folder,key):
    video(key)
    return folder/(key+'.json')
def put(folder,r):
    r['modified']=time.time()
    write(record(folder,r['id']),r)
def load_record(folder,key):
    file=record(folder,key)
    if not file.exists():raise ValueError('Open this video in Scout first.')
    return read(file)
def command():
    local=Path(sys.executable).with_name('python.exe')
    if not local.exists():local=Path(sys.executable)
    import importlib.util
    if importlib.util.find_spec('yt_dlp'):cmd=[str(local),'-B','-m','yt_dlp']
    elif shutil.which('yt-dlp'):cmd=[shutil.which('yt-dlp')]
    else:raise ValueError('Install yt-dlp for the Studio Python installation.')
    return cmd+['--ignore-config','--no-plugin-dirs','--no-cache-dir','--no-remote-components','--encoding','utf-8',
                '--socket-timeout','15','--retries','1','--extractor-retries','0','--fragment-retries','1',
                '--js-runtimes','node','--no-playlist','--no-colors','--no-warnings']
def process(cmd,watch,notify,transfer=False):
    env=os.environ.copy();env['PYTHONPATH']=str(ROOT/'vendor')+os.pathsep+env.get('PYTHONPATH','')
    with tempfile.TemporaryFile(dir=CACHE) as err:
        proc=sp.Popen(cmd,env=env,stdin=sp.DEVNULL,stdout=sp.PIPE,stderr=err)
        watch(proc)
        out=[]
        try:
            for line in proc.stdout:
                if transfer:
                    match=re.search(rb'(\d+(?:\.\d+)?)%',line)
                    if match:notify('Downloading media',min(.84,float(match[1])*.0084),0)
                else:out.append(line)
            code=proc.wait()
        finally:
            if proc.poll() is None:proc.terminate()
            proc.wait();proc.stdout.close();watch(None)
        if code:
            err.seek(0);msg=err.read(64000).decode('utf8','replace').lower()
            if '429' in msg or 'sign in' in msg or 'bot' in msg:raise ValueError('YouTube requested sign-in or limited this request. Try later or match a local file.')
            if 'no space' in msg:raise ValueError('Not enough disk space for this transfer.')
            if 'format is not available' in msg:raise ValueError('No matching picture and audio streams. Try Best available or use a local file.')
            if any(s in msg for s in ('getaddrinfo','timed out','resolve','connection')):raise ValueError('Cannot reach YouTube. Check your connection.')
            raise ValueError('No accessible results or media for this request. Check the channel tab or use a local file.')
        return b''.join(out).decode('utf8','replace')
def title_lookup(key):
    conn=http.client.HTTPSConnection('www.youtube.com',timeout=8)
    try:
        conn.request('GET','/oembed?'+url.urlencode(dict(url=video(key),format='json')))
        response=conn.getresponse()
        if response.status==200:
            meta=json.loads(response.read(50000))
            return dict(title=clean(meta.get('title')) or key,channel=clean(meta.get('author_name'),90))
    except (ValueError,OSError,http.client.HTTPException):pass
    finally:conn.close()
    return {}

def listing(x,watch,notify):
    kind,value,sec=target(x['query'],x.get('section','videos'))
    folder=scope(x)
    if kind=='video':
        file=record(folder,value)
        r=read(file) if file.exists() else item(dict(id=value))
        if x.get('provider')=='data' and youtube_data.KEY:
            try:
                meta=youtube_data.videos([value])
                if meta:r.update(meta[0])
            except ValueError as e:r['warning']=str(e)
        elif r.get('title')==value:r.update(title_lookup(value))
        notify('Opening source',.9,0)
        r['offset']=sec;put(folder,r)
        return dict(kind=kind,entries=[r])
    if x.get('provider')=='data':return youtube_data.listing(kind,value,x.get('token',''))
    page=int(x.get('page',0))
    if not 0<=page<=49:raise ValueError('Refine your search.')
    total=12*(page+1)
    arg='ytsearch'+str(total)+':'+value if kind=='search' else value
    result=process(command()+['--flat-playlist','--playlist-start',str(total-11),'--playlist-end',str(total),'-J','--',arg],watch,notify)
    data=json.loads(result);entries={}
    for r in data.get('entries') or []:
        if not r or not re.fullmatch(VID,str(r.get('id',''))):continue
        v=item(r,data.get('channel') or data.get('uploader') or (data.get('title') if kind=='channel' else ''))
        if not v['creator'] and kind=='channel' and re.fullmatch(CHANNEL,data.get('channel_id') or ''):v['creator']=data['channel_id']
        entries[v['id']]=v
    return dict(kind=kind,entries=list(entries.values()))

def passages(data):
    rows=[]
    for e in data.get('events',[]):
        if not e.get('segs') or 'tStartMs' not in e:continue
        text=clean(html.unescape(''.join(s.get('utf8','') for s in e['segs'])),600)
        a=e['tStartMs']/1000;b=a+e.get('dDurationMs',0)/1000
        if text and b>a>=0:rows.append(dict(a=a,b=b,text=text))
    return normalize(rows)
def normalize(rows):
    if len(rows)>25000:raise ValueError('Use a shorter caption file.')
    rows.sort(key=lambda r:r['a'])
    out=[]
    for r in rows:
        if out and out[-1]['a']==r['a']:out[-1]=r;continue
        if out:out[-1]['b']=min(out[-1]['b'],r['a'])
        out.append(r)
    return out
def stamp(t):
    a=0
    for n in t.replace(',','.').split(':'):a=60*a+float(n)
    return round(a,3)
def timed(text):
    rows=[]
    for block in re.split(r'\n[ \t]*\n',text.replace('\r','').strip()):
        m=re.search(r'(?m)^([\d:. ,]+)\s*-->\s*([\d:.,]+)[^\n]*\n',block)
        if m:
            a,b=stamp(m[1].strip()),stamp(m[2]);line=clean(html.unescape(re.sub('<[^>]*>','',block[m.end():])),600)
            if line and 0<=a<b<=604800:rows.append(dict(a=a,b=b,text=line))
    if not rows:raise ValueError('Import a timed .srt or .vtt file.')
    return normalize(rows)

def inspect(x,watch,notify):
    folder=scope(x);r=load_record(folder,x['id']);key=r['id']
    notify('Reading source details',.08,0)
    raw=json.loads(process(command()+['-J','--skip-download',video(key)],watch,notify))
    if raw['id']!=key:raise ValueError('Video identity changed.')
    notify('Checking chapters and captions',.35,0)
    r.update(item(raw))
    r['chapters']=[dict(a=v['start_time'],b=v['end_time'],title=clean(v.get('title'))) for v in raw.get('chapters') or [] if num(v.get('start_time'))!=None and num(v.get('end_time'))!=None][:300]
    tracks={}
    for kind in ('subtitles','automatic_captions'):
        for lang,formats in (raw.get(kind) or {}).items():
            if lang=='live_chat' or not re.fullmatch('[a-zA-Z0-9_-]{2,20}',lang):continue
            if any(f.get('ext')=='json3' for f in formats):tracks.setdefault(lang,kind)
    r['languages']=list(tracks)[:300]
    choices=[x.get('lang'),raw.get('language'),'en-orig','en']+[k for k in tracks if k.endswith('-orig')]+list(tracks)
    lang=next((k for k in choices if k in tracks),None)
    r['warning']=''
    if lang and not r['live']:
        notify('Reading timed captions',.6,0)
        with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
            try:
                mode='--write-subs' if tracks[lang]=='subtitles' else '--write-auto-subs'
                process(command()+['--skip-download',mode,'--sub-langs',lang,'--sub-format','json3','-o',str(Path(tmp)/'track.%(ext)s'),video(key)],watch,notify)
                file=next(Path(tmp).glob('*.json3'))
                if file.stat().st_size>20000000:raise ValueError('Caption file too large.')
                rows=passages(read(file))
                if not rows:raise ValueError('Empty caption track.')
                notify('Indexing transcript',.93,0)
                write(folder/(key+'.rows'),rows)
                r.update(captions=('Creator' if mode=='--write-subs' else 'Automatic')+' · '+lang,lang=lang)
            except (ValueError,StopIteration):r['warning']='Caption request failed. Previous evidence, if present, is unchanged. Use a caption file or local analysis.'
    else:r['warning']='No usable timed captions found. Try local analysis.'
    notify('Saving source',.98,0);put(folder,r)
    return r

def download(x,watch,notify):
    if x.get('allowed') is not True:raise ValueError('Confirm download permission first.')
    folder=scope(x);r=load_record(folder,x['id']);key=r['id']
    if r.get('live'):raise ValueError('Choose a finished upload.')
    quality=x.get('quality')
    cap={'720':720,'1080':1080,'best':None}[quality]
    bound=f'[height<=?{cap}]' if cap else ''
    # Require sound. Prefer native H.264/AAC at the chosen cap. Best keeps native resolution.
    spec=('bv'+bound+'[vcodec^=avc1]+ba[acodec^=mp4a]/b'+bound+'[vcodec^=avc1][acodec^=mp4a]/' if cap else '')+'bv'+bound+'+ba/b'+bound
    notify('Checking available streams',.03,0)
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        p=Path(tmp)
        process(command()+['--no-simulate','--newline','--progress','--progress-template','download:%(progress._percent_str)s',
                  '--merge-output-format','mkv','--no-mtime','--match-filters','!is_live & !is_upcoming','-f',spec,
                  '-o',str(p/'input.%(ext)s'),video(key)],watch,notify,True)
        notify('Checking video and sound',.86,0)
        files=[f for f in p.glob('input.*') if f.suffix in ('.mp4','.mkv','.webm','.mov') and len(f.suffixes)==1]
        if len(files)!=1:raise ValueError('Incomplete download. Nothing imported.')
        src=files[0];dest=p/'ready.mp4'
        meta=json.loads(run(['ffprobe','-v','error','-show_streams','-of','json',src]))['streams']
        v=next((s for s in meta if s['codec_type']=='video'),None);a=next((s for s in meta if s['codec_type']=='audio'),None)
        if not v or not a:raise ValueError('Both video and audio are required.')
        if cap and int(v['height'])>cap:raise ValueError('Source exceeds the selected size. Try Best available.')
        copy=v['codec_name']=='h264' and v.get('pix_fmt') in ('yuv420p','yuvj420p')
        if not copy and v.get('color_transfer') in ('smpte2084','arib-std-b67'):raise ValueError('This stream is HDR. Choose an SDR source for the editor.')
        notify('Preparing MP4' if copy else 'Converting to H.264',.89,0)
        process(['ffmpeg','-v','error','-nostdin','-i',str(src),'-map','0:v:0','-map','0:a:0',
                 *(['-c:v','copy'] if copy else ['-c:v','libx264','-crf','16','-preset','fast','-pix_fmt','yuv420p']),
                 *(['-c:a','copy'] if a['codec_name']=='aac' else ['-c:a','aac','-b:a','256k']),
                 '-movflags','+faststart',str(dest)],watch,notify)
        info=probe(dest)
        streams=json.loads(run(['ffprobe','-v','error','-show_entries','stream=duration,codec_type,codec_name','-of','json',dest]))['streams']
        durations={s['codec_type']:float(s.get('duration',0)) for s in streams}
        if not info['audio'] or info['count']<1 or abs(durations['video']-durations['audio'])>1 or (r.get('duration') and abs(info['seconds']-r['duration'])>2):
            raise ValueError('Could not verify the full picture and soundtrack. Nothing imported.')
        for seek in [0,max(0,info['seconds']-.65)]:
            run(['ffmpeg','-v','error','-xerror','-ss',str(seek),'-i',dest,'-t','0.5','-map','0:v:0','-map','0:a:0','-f','null','-'])
        notify('Adding verified MP4',.99,0)
        home=AS/'media'/'YouTube';home.mkdir(exist_ok=True)
        name=safe(r['title'])[:52]+' ['+key+'] '+story.uid()[:6]+'.mp4'
        file=home/name
        os.replace(dest,file)
        r.update(source='clip_'+sig(file.relative_to(AS).as_posix()),localInfo=info,fp=story.fingerprint(file),copied=copy)
        put(folder,r)
        return r

def candidates(rows,target,brief):
    """Score transcript structure. Evidence only, with no inferred outcomes."""
    if not 12<=target<=90:raise ValueError('Select 12–90 seconds.')
    tags=story.terms(brief);options=[]
    for r in rows:
        t=r['text']
        r['_terms']=story.terms(t)
        r['_signals']=set()
        for label,pattern in [('Question',r'\?|\b(why|what if|can you|how did)\b'),('Stakes',r'\b(promise|lost|lose|win|prize|deal|trust|million|vote|eliminated|last chance)\b'),('Turn',r'\b(actually|then|but|finally|suddenly|instead|except|however|until)\b')]:
            if re.search(pattern,t,re.I):r['_signals'].add(label)
    end=rows[-1]['b'] if rows else 0
    for i,r in enumerate(rows):
        a=r['a'];matches=set();signals=set();best=None
        for n in range(i,min(len(rows),i+100)):
            u=rows[n]
            if n>i and u['a']-rows[n-1]['b']>4:break
            dur=u['b']-a
            if dur>1.45*target:break
            matches.update(tags&u['_terms']);signals.update(u['_signals'])
            if dur<min(.52*target,.66*end):continue
            complete=bool(re.search(r'[.!…。！？]["”]?$' ,u['text']))
            pause=n+1==len(rows) or rows[n+1]['a']-u['b']>.5
            score=(2*min(3,len(matches))+1.6*len(signals)+1.5*bool(r['_signals'])+complete+pause
                   -1.4*u['text'].endswith('?')-3*abs(dur-target)/target)
            if best is None or score>best[0]:
                best=(score,i,n,sorted(signals),sorted(matches),complete)
        if best:options.append(best)
    chosen=[];known=[]
    for score,i,n,signals,matches,complete in sorted(options,key=lambda z:-z[0]):
        first,last=rows[i],rows[n];a=first['a'];b=last['b']
        if any(a<v['b'] and b>v['a'] for v in chosen):continue
        words=set().union(*(z['_terms'] for z in rows[i:n+1]))
        if words and any(len(words&q)/max(1,len(words|q))>.68 for q in known):continue
        if not (signals or matches or complete):continue
        hook=next((z for z in rows[i:n+1] if z['_signals']),first)
        turn=next((z for z in rows[i+1:n] if 'Turn' in z['_signals']),None)
        why=signals+(['Brief · '+', '.join(matches[:4])] if matches else [])
        if not why:why=['Sentence boundary']
        evidence=lambda z:dict(a=z['a'],b=z['b'],text=z['text']) if z else None
        chosen.append(dict(a=a,b=b,hook=evidence(hook),turn=evidence(turn),last=evidence(last),why=why,
                          earlier=story.links(rows,a,b)[:2],check='Check the ending' if not complete else 'Verify the response'))
        known.append(words)
        if len(chosen)>=8:break
    return chosen

def evidence_rows(folder,r,assets):
    src=r.get('source')
    if src and src in assets:
        path=Path(assets[src])
        if path.is_file() and story.fingerprint(path)==r.get('fp') and story.current(src,path):
            rows=story.index(src,assets).get('rows',[])
            if rows:return rows,'Local transcript'
    sub=folder/(r['id']+'.rows')
    if sub.exists():return read(sub),r.get('captions','Timed text')
    return [],''

def look(x,assets,notify):
    folder=scope(x)
    query=clean(x.get('brief'),240).casefold()
    if not query:raise ValueError('Enter a phrase to search in My sources.')
    tags=story.terms(query)
    results=[];count=0
    files=list(folder.glob('*.json'))
    for i,f in enumerate(files):
        notify('Scanning saved transcripts',i/max(1,len(files)),0)
        r=read(f)
        rows,kind=evidence_rows(folder,r,assets)
        if not rows:continue
        count+=1;matches=[]
        for z in rows:
            exact=query in z['text'].casefold()
            common=tags&story.terms(z['text'])
            if exact or (common and len(common)>=min(2,len(tags))):
                matches.append(dict(a=z['a'],b=z['b'],text=clean(z['text'],200),score=(100 if exact else 0)+len(common)))
        if matches:
            hits=sorted(matches,key=lambda m:-m['score'])
            results.append(dict(entry=r,example=hits[0],count=len(hits),kind=kind))
    return dict(count=count,results=sorted(results,key=lambda r:(-r['example']['score'],-r['count']))[:50])

def action(x,assets):
    op=x['op'];folder=scope(x)
    if op=='scKey':return youtube_data.connect(x['key'])
    if op=='scReady':return bool(youtube_data.KEY)
    if op=='scList':
        entries=[read(f) for f in folder.glob('*.json')]
        return sorted(entries,key=lambda r:-r['modified'])
    key=x['id'];file=record(folder,key)
    if op=='scOpen':
        if not file.exists():
            raw=x.get('entry',{})
            r=item(dict(id=key,title=raw.get('title'),channel=raw.get('channel'),channel_id=raw.get('creator'),view_count=raw.get('views'),duration=raw.get('duration')))
            r.update(live=raw.get('live') is True,captionFlag=raw.get('captionFlag') is True)
            put(folder,r)
        return read(file)
    r=load_record(folder,key);sub=folder/(key+'.rows')
    if op=='scUnmark':
        r['marks'].pop(int(x['index']));put(folder,r);return r
    if op=='scForget':
        file.unlink();sub.unlink(missing_ok=True);return True
    if op=='scSub':
        rows=timed(x['text'])
        write(sub,rows);r.update(captions='Imported captions',warning='',lang='');put(folder,r);return r
    if op=='scLink':
        source=x['source'];path=story.source(source,assets);info=probe(path)
        if not info['audio']:raise ValueError('Match a file containing both video and audio.')
        if r.get('duration') and abs(r['duration']-info['seconds'])>2:raise ValueError('Duration differs by over two seconds. Match the same version of the video.')
        r.update(source=source,fp=story.fingerprint(path),localInfo=info,copied=None);put(folder,r)
        return r
    if op=='scMoments':
        rows,kind=evidence_rows(folder,r,assets)
        q=clean(x.get('brief'),500)
        out=candidates(rows,int(x.get('seconds',35)),q)
        hits=[dict(a=z['a'],b=z['b'],text=z['text']) for z in rows if q and q.casefold() in z['text'].casefold()]
        return dict(picks=out,matches=hits[:60],count=len(rows),evidence=kind)
    if op=='scMark':
        a,b=story.span(x,dict(seconds=r.get('duration') or 604800))
        marks=r.setdefault('marks',[])
        if len(marks)>=50:raise ValueError('Up to 50 moments per source.')
        if not any(m['a']==a and m['b']==b for m in marks):marks.append(dict(a=a,b=b,name=clean(x['name'],90)))
        put(folder,r);return r
    if op=='scPin':
        src=r['source'];path=story.source(src,assets)
        if r['fp']!=story.fingerprint(path):raise ValueError('Local file changed. Match it again.')
        db=story.catalog()
        cam=x.get('campaign') or ''
        name=clean(x['name'],90)
        for old in db['pins'].get(styles.pin_key(x['style'],cam,src),[]):
            if old.get('tag')=='Scout · verify' and (old['a'],old['b'],old['name'])==(x['a'],x['b'],name):return old
        return story.change(dict(op='pin',source=src,style=x['style'],campaign=x.get('campaign'),a=x['a'],b=x['b'],name=clean(x['name'],90),tag='Scout · verify'),assets)
    raise ValueError('Unknown Scout action')

def work(x,watch,notify):
    return {'scSearch':listing,'scInspect':inspect,'scDownload':download}[x['op']](x,watch,notify)
