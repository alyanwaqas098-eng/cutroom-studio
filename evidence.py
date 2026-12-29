"""Read-only source and analysis identity shared by the editor and session handoff."""
import hashlib, json, os, re
from pathlib import Path

PROFILE = 'small-faces4-v1'
LEGACY = 'small-faces4-v1'

def digest(value):
    raw = json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(',',':'))
    return hashlib.sha256(raw.encode()).hexdigest()[:24]

def fingerprint(path):
    stat=path.stat()
    return digest([str(path.resolve()),stat.st_size,stat.st_mtime_ns])

def scan_matches(data,fp):
    return (isinstance(data,dict) and data.get('fingerprint')==fp
            and data.get('profile',LEGACY)==PROFILE
            and all(isinstance(data.get(k),list) for k in ('faces','words','cuts')))

def index_matches(folder,key,fp):
    stamp=folder/(key+'.stamp')
    if not (folder/(key+'.json')).is_file() or not stamp.is_file():
        return False
    saved=stamp.read_text(encoding='utf-8')
    return saved==fp+':'+PROFILE or (PROFILE==LEGACY and saved==fp)

def find_source(root,key):
    for path in (root/'assets'/'media').rglob('*'):
        if 'clip_'+digest(path.relative_to(root/'assets').as_posix())==key:
            return path

def cache_status(root,key):
    if not re.fullmatch('clip_[a-f0-9]{24}',key):
        return 'unknown source ID'
    path=find_source(root,key)
    if not path or not path.is_file():
        return 'source missing'
    fp=fingerprint(path)
    index=index_matches(root/'Campaigns'/'Footage',key,fp)
    scan=root/'Projects'/(key+'.scan')
    status='missing'
    if scan.is_file():
        try:
            data=json.loads(scan.read_text(encoding='utf-8-sig'))
            status='current' if scan_matches(data,fp) else 'stale or unverified'
        except (OSError,ValueError):
            status='unreadable'
    return dict(analysis=status,indexCurrent=index)
