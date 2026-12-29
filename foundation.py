"""Local, provider-independent timeline commands and resumable work records."""
from copy import deepcopy
from pathlib import Path
import json, time

TRACKS = ('captions','shots','punch','shake','wipes','tints','sounds','audio','split','bed','overlays','groups')


def patch(sheet, edits):
    """Apply ordered changes to a private copy. Caller validates and guards before save."""
    if not isinstance(edits, list) or len(edits) > 1000:
        raise ValueError('Expected at most 1000 row edits')
    result = deepcopy(sheet)
    for name, index, value in edits:
        if name not in TRACKS or type(index) is not int:
            raise ValueError('Unsupported track or row')
        rows = result.setdefault(name, [])
        if index == -1 and value is not None:
            rows.append(value)
        elif not 0 <= index < len(rows):
            raise ValueError('Row outside track')
        elif value is None:
            rows.pop(index)
        else:
            rows[index] = value
    return result


def excerpt(p, start, end, track=None):
    from core import intervals
    if not 0 <= start < end <= p['sheet']['length']:
        raise ValueError('Use a range inside the timeline')
    if track and track not in TRACKS:
        raise ValueError('Unknown track')
    found = []
    counts = {}
    for key, a, b, row in intervals(p['sheet']):
        if key not in TRACKS or (track and key != track):
            continue
        if key == 'split' and row[0] == 'hit':
            continue
        if key == 'bed':
            if a < end and b > start:
                found.extend([key, i, v] for i, v in enumerate(row))
            continue
        i = counts.get(key, 0)
        counts[key] = i + 1
        if a < end and b > start:
            found.append([key, i, row])
    if track in (None,'groups'):
        from combos import parts
        for i,g in enumerate(p['sheet'].get('groups',[])):
            if any(a<end and b>start for _,a,b,_ in parts(dict(groups=[g]))):
                found.append(['groups',i,g])
    return dict(id=p['id'], rev=p['rev'], frames=[start,end], rows=found)


def checkpoint(p, data):
    if not isinstance(data, dict) or not data or set(data) - {'task','done','next','concern'}:
        raise ValueError('Use task, done, next or concern')
    if any(type(value) is not str or len(value) > 360 for value in data.values()):
        raise ValueError('Each work note must be text up to 360 characters')
    p['progress'] = dict(data, revision=p['rev']+1)


def marker(root, project):
    return root/'Projects'/(project+'.job')


def job_record(root, p, action, state, output=None):
    from core import write
    data = dict(operation=action, revision=p['rev'], state=state, at=int(time.time()))
    if action == 'export' and isinstance(output, dict):
        data['output'] = {k:output[k] for k in ('fps','ratio','encoder') if k in output}
    write(marker(root, p['id']), data)


def resume(root, p):
    record = marker(root, p['id'])
    job = None
    if record.exists():
        try:
            job = json.loads(record.read_text(encoding='utf-8'))
            if job['state'] == 'started':
                job['state'] = 'unfinished — check server status before retry'
            job['current'] = job['revision'] == p['rev']
        except (OSError,ValueError,KeyError,TypeError):
            job = {'state':'unreadable job record'}
    return dict(progress=p.get('progress'), lastJob=job)
