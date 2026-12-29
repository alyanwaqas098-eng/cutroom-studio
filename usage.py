"""Record only numeric usage readings supplied by Codex. No tokens or login data."""
import argparse,json,datetime as dt,os,re,uuid
from pathlib import Path

root=Path(__file__).resolve().parent
ledger=root/'web'/'usage.json'
def stamp():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
def delta(a,b):
    if not a or not b:return None
    if a['reset']!=b['reset'] or b['used']<a['used']:return None
    return round(b['used']-a['used'],3)
def reading(pair):
    if not pair:return None
    used,reset=pair
    if not 0<=used<=100 or reset<=0 or int(reset)!=reset:raise ValueError('Invalid meter value')
    return dict(used=used,reset=int(reset))
def snapshot(a):
    when=dt.datetime.fromisoformat(a.at or stamp())
    if not when.tzinfo:raise ValueError('Use a timestamp with a time zone')
    return dict(at=when.astimezone(dt.timezone.utc).isoformat(timespec='seconds'),weekly=reading(a.weekly),fiveHour=reading(a.five))
def record(a):
    import msvcrt
    with (root/'usage.lock').open('a+b') as lock:
        lock.seek(0)
        msvcrt.locking(lock.fileno(),msvcrt.LK_LOCK,1)
        rows=json.loads(ledger.read_text(encoding='utf8')) if ledger.exists() else []
        if a.op=='pending':
            print(json.dumps([r for r in rows if not r.get('after')]))
            return
        s=snapshot(a)
        if a.op=='start':
            r=dict(run=uuid.uuid4().hex[:12],before=s)
            rows.append(r)
        else:
            r=next((r for r in rows if r['run']==a.run),None)
            if not r or r.get('after'):raise ValueError('Choose an open run from pending')
            if s['at']<r['before']['at']:raise ValueError('End before start')
            if not re.fullmatch('[a-z0-9_-]{1,60}',a.project or ''):raise ValueError('Missing project ID')
            p=json.loads((root/'Projects'/(a.project+'.json')).read_text(encoding='utf8'))
            if a.export:
                if not re.fullmatch('[a-z0-9_-]{1,60}',a.export):raise ValueError('Invalid export ID')
                p=json.loads((root/'Memory'/a.export/'cut.json').read_text(encoding='utf8'))
            if p['id']!=a.project:raise ValueError('Wrong export for project')
            r.update(project=a.project,revision=p['rev'],export=a.export,after=s,
                     points={key:delta(r['before'][key],s[key]) for key in ('weekly','fiveHour')})
        tmp=ledger.with_suffix('.'+uuid.uuid4().hex+'.tmp')
        tmp.write_text(json.dumps(rows,indent=2),encoding='utf8')
        os.replace(tmp,ledger)
        print(json.dumps(r))
if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('op',choices=['start','finish','pending'])
    ap.add_argument('--run')
    ap.add_argument('--project')
    ap.add_argument('--export')
    ap.add_argument('--at',help='ISO 8601 with zone. Defaults to now.')
    for k in ('weekly','five'):
        ap.add_argument('--'+k,nargs=2,type=float,metavar=('USED_PERCENT','RESET_UNIX_SECONDS'))
    record(ap.parse_args())
