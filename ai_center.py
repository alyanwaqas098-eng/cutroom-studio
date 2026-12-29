"""Command-only AI Center. Private state outside web/. API keys live in RAM only."""
import accounts,base64,http.client,json,secrets,subprocess as sp,time,tempfile,shutil
from pathlib import Path
from core import ROOT,read,write,sig
from usage import delta,stamp

OPTIONS=ROOT/'ai-settings.json'
HISTORY=ROOT/'ai-history.json'
DEFAULT=dict(provider='codex',profile='local',mode='assisted',effort='high',reserve=0,model='')
keys={}
models=[]
eleven={}
meter={}
tickets={}

def settings():
    return dict(DEFAULT,**read(OPTIONS)) if OPTIONS.exists() else DEFAULT.copy()

def save_options(data):
    if not isinstance(data,dict) or set(data)-set(DEFAULT):raise ValueError('Unknown setting.')
    c=dict(settings(),**data)
    for k,allowed in dict(provider=('codex','claude'),profile=('private','local','off'),
                          mode=('manual','assisted','auto'),effort=('medium','high','xhigh')).items():
        if c[k] not in allowed:raise ValueError('Invalid '+k)
    if type(c['reserve'])!=int or not 0<=c['reserve']<=100:raise ValueError('Weekly reserve must be 0–100.')
    if c['model'] and c['model'] not in models and c['model']!=settings()['model']:
        raise ValueError('Select a model from the connected account.')
    write(OPTIONS,c)
    tickets.clear()

def external(service,key,payload=None):
    host,path,headers={
        'claude':('api.anthropic.com','/v1/messages' if payload else '/v1/models',
                  {'x-api-key':key,'anthropic-version':'2023-06-01'}),
        'eleven':('api.elevenlabs.io','/v1/user/subscription',{'xi-api-key':key})
    }[service]
    conn=http.client.HTTPSConnection(host,timeout=160 if payload else 12)
    try:
        conn.request('POST' if payload else 'GET',path,json.dumps(payload).encode() if payload else None,
                     dict(headers,**{'Content-Type':'application/json'}))
        resp=conn.getresponse()
        if resp.status!=200:raise ValueError('Provider returned HTTP '+str(resp.status)+'. Check key permissions, model and billing.')
        return json.loads(resp.read(3000000))
    except (OSError,http.client.HTTPException,json.JSONDecodeError):
        raise ValueError('Provider unavailable. Check the connection and retry manually.') from None
    finally:conn.close()

def connect(service,key):
    global models,eleven
    if service not in ('claude','eleven') or not isinstance(key,str) or not key.isascii() or not key.isprintable() or not 8<=len(key)<=1024:
        raise ValueError('Enter a valid provider key.')
    if any(ch.isspace() for ch in key):raise ValueError('Remove spaces from the key.')
    data=external(service,key)
    if service=='claude':
        available=[r['id'] for r in data['data'] if r['id'].startswith('claude-')]
        if not available:raise ValueError('No Claude models available.')
        models=available
    else:
        eleven={k:data.get(k) for k in ('tier','character_count','character_limit','next_character_count_reset_unix')}
    keys[service]=key
    tickets.clear()

def history():
    return read(HISTORY) if HISTORY.exists() else []

def public(row):
    return {k:v for k,v in row.items() if k!='who'}

def view():
    cfg=settings()
    return dict(settings=cfg,codex=public(meter) if meter.get('profile')==cfg['profile'] else {},
                claude=models if 'claude' in keys else [],eleven=eleven if 'eleven' in keys else {},
                pending=bool(accounts.pending),runs=history()[-100:][::-1])

def refresh():
    global meter
    profile=settings()['profile']
    meter={}
    if profile!='off':meter=dict(accounts.snapshot(profile),profile=profile)
    return meter

def control(x):
    op=x['op']
    if op=='aiView':
        return view()
    if op=='aiRuns':return history()
    if accounts.pending and op not in ('aiLoginCheck','aiCancel'):raise ValueError('Finish or cancel sign-in first.')
    if op=='aiSettings':
        old=settings()
        save_options(x['settings'])
        if old['profile']!=settings()['profile']:meter.clear()
    elif op=='aiRefresh':refresh()
    elif op=='aiSwitch':
        if x.get('confirm') is not True:raise ValueError('Confirm the account change first.')
        tickets.clear()
        accounts.login()
    elif op=='aiUseLocal':
        save_options(dict(profile='local',provider='codex'))
        meter.clear()
        refresh()
    elif op=='aiLogin':
        if settings()['profile']!='private':raise ValueError('Choose the Cutroom sign-in first.')
        accounts.login()
    elif op in ('aiCancel','aiLoginCheck'):
        state=accounts.check_login(op=='aiCancel')
        if state=='success':
            save_options(dict(profile='private',provider='codex'))
            meter.clear()
            refresh()
        if state=='failed':raise ValueError('Sign-in failed. Reopen AI Center to retry.')
    elif op=='aiLogout':
        if settings()['profile']!='private' or x.get('confirm') is not True:raise ValueError('Confirm sign-out for Cutroom only.')
        accounts.logout()
        meter.clear()
        tickets.clear()
    elif op=='aiConnect':connect(x['service'],x['key'])
    elif op=='aiBalance':connect('eleven',keys.get('eleven'))
    elif op=='aiDisconnect':
        keys.pop(x['service'],None)
        tickets.clear()
    elif op=='aiPlan':return plan(x)
    else:raise ValueError('Unknown AI action.')
    return view()

def target(x):
    if x['op']=='labLearn':return ['labLearn',x['sources'],x['name'],x.get('style'),x.get('useAI')]
    if x['op']=='astra':return ['astra',x['id'],x['rev'],x['message'],x.get('scope')]
    if x['op']=='reviewStories':return ['reviewStories',x['source'],x.get('campaign',''),x.get('duration'),x.get('style','original')]
    raise ValueError('Select an AI task.')

def guard(cfg,m):
    if not m.get('connected'):raise ValueError('Connect ChatGPT in AI Center first.')
    for k in ('fiveHour','weekly'):
        if m.get(k) and m[k]['used']>=100:raise ValueError('A usage window is exhausted. Task paused.')
    if cfg['reserve'] and (not m.get('weekly') or 100-m['weekly']['used']<=cfg['reserve']):
        raise ValueError('Weekly reserve reached or reading unavailable. No task started.')

def plan(x):
    cfg=settings()
    if cfg['mode']=='manual':raise ValueError('Manual mode is on. Change it in AI Center to send an AI task.')
    task=x['task']
    binding=sig([target(task),cfg])
    before={}
    if cfg['provider']=='codex':
        before=refresh()
        guard(cfg,before)
    elif not keys.get('claude') or cfg['model'] not in models:
        raise ValueError('Connect a Claude key and select a model in AI Center.')
    token=secrets.token_urlsafe(24)
    tickets.clear()
    tickets[token]=(time.monotonic()+120,binding,before)
    return dict(ticket=token,settings=cfg,meter=public(before))

def authorize(x):
    cfg=settings()
    t=tickets.pop(x.get('ticket'),None)
    if accounts.pending or not t or time.monotonic()>t[0] or sig([target(x),cfg])!=t[1]:
        raise ValueError('Review this task in Cutroom before sending it.')
    x['_ai']=dict(config=cfg,who=t[2].get('who'),target=target(x)[:2],rev=x.get('rev'))

def reading(m):
    return dict(at=stamp(),weekly=m.get('weekly'),fiveHour=m.get('fiveHour'))

def run_ai(ctx,instruction,context,image,notify,watch):
    cfg=ctx['config']
    provider=cfg['provider']
    payload=instruction+json.dumps(context,ensure_ascii=False)
    m={}
    if provider=='codex':
        m=refresh()
        guard(cfg,m)
        if m.get('who')!=ctx['who']:raise ValueError('Codex account changed. Review again.')
    scratch=None
    row=dict(run=secrets.token_hex(6),provider=provider,mode=cfg['mode'],task=ctx['target'][0],
             project=ctx['target'][1] if ctx['target'][0]=='astra' else None,
             source=ctx['target'][1] if ctx['target'][0]=='reviewStories' else None,
             revision=ctx['rev'],before=reading(m),after=None,points={},state='unfinished',
             model=cfg['model'] if provider=='claude' else 'Astra · '+cfg['effort'])
    notify('Sending to '+('Claude' if provider=='claude' else 'Codex'),.82,0)
    rows=history()
    rows.append(row)
    write(HISTORY,rows)
    try:
        if provider=='claude':
            photo=base64.b64encode(image.read_bytes()).decode()
            parts=[dict(type='image',source=dict(type='base64',media_type='image/jpeg',data=photo)),dict(type='text',text=payload)]
            result=external('claude',keys['claude'],dict(model=cfg['model'],max_tokens=8192,messages=[dict(role='user',content=parts)]))
            text=''.join(r['text'] for r in result['content'] if r['type']=='text')
            row['tokens']={k:result.get('usage',{}).get(k) for k in ('input_tokens','output_tokens')}
        else:
            scratch=tempfile.TemporaryDirectory()
            dest=Path(scratch.name)/'answer.json'
            image=Path(shutil.copyfile(image,Path(scratch.name)/'context.jpg'))
            args=[accounts.cli(),'exec','--skip-git-repo-check','--ephemeral','--ignore-user-config','--no-subagents',
                  '--web-search','disabled','-s','read-only','-m','gpt-6.3-astra','--effort',cfg['effort'],
                  '-C',str(image.parent),'-o',str(dest),'-i',str(image),'-']
            proc=sp.Popen(args,cwd=image.parent,env=accounts.environment(cfg['profile']),stdin=sp.PIPE,stdout=sp.DEVNULL,stderr=sp.DEVNULL)
            watch(proc)
            try:proc.communicate(payload.encode(),timeout=480)
            except sp.TimeoutExpired:
                proc.kill();proc.wait();raise ValueError('Codex timed out.') from None
            finally:watch(None)
            if proc.returncode or not dest.exists():raise ValueError('Codex request stopped. Check sign-in and limits.')
            text=dest.read_text(encoding='utf-8-sig')
        notify('Validating response',.94,0)
        result=json.loads(text[text.index('{'):text.rindex('}')+1])
        row['state']='response received'
        return result
    except Exception:
        row['state']='failed or stopped'
        raise
    finally:
        if scratch:
            try:scratch.cleanup()
            except OSError:pass
        after={}
        if provider=='codex':
            try:
                sample=refresh()
                if sample.get('who')==ctx['who']:after=sample
            except Exception:pass
        row['after']=reading(after)
        row['points']={k:delta(row['before'][k],row['after'][k]) for k in ('weekly','fiveHour')}
        write(HISTORY,rows)
