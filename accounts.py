"""Short-lived local Codex App Server connections. Never return credentials to web UI."""
import hashlib,json,os,queue,shutil,subprocess as sp,threading,time,urllib.parse,webbrowser
from pathlib import Path

def cli():
    base=Path(os.environ.get('APPDATA',''))/'npm/node_modules/@openai/codex'
    exe=next(base.glob('node_modules/@openai/codex-win32-*/vendor/*/bin/codex.exe'),None)
    if exe:return str(exe)
    if shutil.which('codex.exe'):return shutil.which('codex.exe')
    raise ValueError('Install the Codex CLI to connect.')

def environment(profile):
    env=os.environ.copy()
    for name in ('OPENAI_API_KEY','CODEX_API_KEY','OPENAI_BASE_URL','ANTHROPIC_API_KEY','ELEVENLABS_API_KEY'):
        env.pop(name,None)
    if profile=='private':
        home=Path(os.environ['LOCALAPPDATA'])/'Cutroom'/'Codex'
        home.mkdir(parents=True,exist_ok=True)
        env['CODEX_HOME']=str(home)
    elif profile!='local':
        raise ValueError('Choose a Codex sign-in first.')
    return env

class Rpc:
    def __init__(self,profile):
        self.proc=sp.Popen([cli(),'app-server','--stdio'],env=environment(profile),
                           stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.DEVNULL)
        self.events=queue.Queue()
        self.n=0
        threading.Thread(target=self.read,daemon=True).start()
        try:
            self.call('initialize',dict(clientInfo=dict(name='cutroom',title='Cutroom Studio',version='4.0')))
            self.send(dict(method='initialized',params={}))
        except Exception:
            self.close()
            raise

    def read(self):
        try:
            for raw in self.proc.stdout:
                try:self.events.put(json.loads(raw))
                except ValueError:continue
        finally:self.events.put(None)

    def send(self,data):
        self.proc.stdin.write((json.dumps(data)+'\n').encode())
        self.proc.stdin.flush()

    def call(self,method,params=None):
        self.n+=1
        request=dict(id=self.n,method=method)
        if params is not None:request['params']=params
        self.send(request)
        until=time.monotonic()+16
        while True:
            try:r=self.events.get(timeout=max(0,until-time.monotonic()))
            except queue.Empty:raise ValueError('Codex timed out. Retry the connection.') from None
            if r is None:raise ValueError('Codex closed the connection.')
            if r.get('id')!=self.n:continue
            if 'error' in r:raise ValueError('Codex could not complete '+method+'. Check sign-in and network.')
            return r.get('result') or {}

    def close(self):
        try:self.proc.stdin.close()
        except OSError:pass
        try:self.proc.wait(timeout=1)
        except sp.TimeoutExpired:
            self.proc.kill()
            self.proc.wait()
        self.proc.stdout.close()

def windows(raw):
    source=(raw.get('rateLimitsByLimitId') or {}).get('codex') or raw.get('rateLimits') or {}
    result={'fiveHour':None,'weekly':None}
    if source.get('limitId') not in ('codex',None):return result
    for key in ('primary','secondary'):
        row=source.get(key) or {}
        name={300:'fiveHour',10080:'weekly'}.get(row.get('windowDurationMins'))
        used,reset=row.get('usedPercent'),row.get('resetsAt')
        if name and type(used) in (int,float) and 0<=used<=100 and type(reset)==int and reset>time.time():
            result[name]=dict(used=used,reset=reset)
    return result

def snapshot(profile):
    rpc=Rpc(profile)
    try:
        account=rpc.call('account/read',{'refreshToken':False}).get('account') or {}
        if account.get('type')!='chatgpt':
            return {'connected':False,'message':'ChatGPT sign-in required.'}
        email=account.get('email') or ''
        who=hashlib.sha256(json.dumps([profile,email,account.get('accountId'),account.get('planType')]).encode()).hexdigest()
        view=dict(connected=True,plan=account.get('planType') or 'ChatGPT',who=who,
                  label=email if '@' in email else 'ChatGPT')
        try:view.update(windows(rpc.call('account/rateLimits/read')))
        except ValueError:view.update(weekly=None,fiveHour=None,message='Usage unavailable. Refresh to retry.')
        return dict(view,at=int(time.time()))
    finally:rpc.close()

pending=None
def login():
    global pending
    if pending:raise ValueError('A sign-in is already open.')
    rpc=Rpc('private')
    try:
        result=rpc.call('account/login/start',{'type':'chatgpt'})
        url=result['authUrl']
        parsed=urllib.parse.urlsplit(url)
        if parsed.scheme!='https' or parsed.hostname not in ('auth.openai.com','chatgpt.com','auth0.openai.com'):
            raise ValueError('Unexpected sign-in address.')
        try:opened=webbrowser.open(url)
        except Exception:opened=False
        if not opened:raise ValueError('Could not open the sign-in browser.')
        pending=(rpc,result['loginId'],time.monotonic()+300)
    except Exception:
        rpc.close()
        raise

def check_login(cancel=False):
    global pending
    if not pending:return 'idle'
    rpc,ident,until=pending
    if not cancel and time.monotonic()<until:
        while True:
            try:event=rpc.events.get_nowait()
            except queue.Empty:return 'pending'
            if event is None:break
            if event.get('method')=='account/login/completed' and event['params'].get('loginId')==ident:
                pending=None
                rpc.close()
                return 'success' if event['params'].get('success') else 'failed'
    pending=None
    try:rpc.call('account/login/cancel',{'loginId':ident})
    except (ValueError,OSError):pass
    finally:rpc.close()
    return 'cancelled'

def logout():
    rpc=Rpc('private')
    try:rpc.call('account/logout')
    finally:rpc.close()
