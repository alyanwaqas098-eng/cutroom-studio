"""Read-only, offline Cutroom session brief. Does not start the server or a model."""
import argparse, json, re, styles
from foundation import resume
from evidence import cache_status
from pathlib import Path

root = Path(__file__).resolve().parent

def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def quick(target=None):
    """Small local handoff. Never scan media or load older exports."""
    if not target:
        return [dict(id=f.stem,name=p['name'],rev=p['rev'])
                for f in sorted((root/'Projects').glob('*.json'))
                for p in [read(f)]]
    if not re.fullmatch('[a-z0-9_-]{1,60}',target):
        raise SystemExit('Use an exact project ID')
    path = root/'Projects'/(target+'.json')
    if not path.is_file():
        raise SystemExit('Unknown project ID')
    p=read(path)
    if p['id']!=target:
        raise SystemExit('Project ID mismatch')
    row=describe(p)
    row.update(id=target,**resume(root,p))
    db=root/'Campaigns'/'library.json'
    catalog=read(db) if db.is_file() else {}
    link=catalog.get('links',{}).get(target,{})
    row.update(link)
    campaign=catalog.get('campaigns',{}).get(link.get('campaign'),{})
    row['brief']=campaign.get('brief','')[:360]
    row['notes']=row['notes'][:480]
    row['pins']=len(catalog.get('pins',{}).get(styles.pin_key(styles.key(p),link.get('campaign'),p['source']),[]))
    v=styles.pinned(p)
    row['style']=dict(id=v['id'],name=v['name'],version=v['version'])
    draft=path.with_suffix('.draft')
    needs=p.get('assetNeeds',[])
    if draft.is_file():
        try:
            saved=read(draft)
            if saved['rev']==p['rev']:
                row['proposal']='Review in Drafts before editing'
                needs=saved.get('needs',[])
        except (OSError,ValueError,KeyError):
            row['proposal']='Unreadable draft. Check before replacing.'
    if needs:
        row['requests']=len(needs)
        row['nextFiles']=[dict(kind=n['kind'],purpose=n['description'][:100],attached=n.get('provided','')) for n in needs[:3]]
    if v.get('lessons'):row['styleLessons']=v['lessons'][:240]
    if p.get('styleOverride'):row['override']=p['styleOverride']
    if campaign.get('notes'):row['campaignNotes']=campaign['notes'][:300]
    feedback=root/'Campaigns'/'feedback.json'
    if feedback.is_file():
        scopes=dict(project=target,source=p['source'],style=v['id'],campaign=link.get('campaign'),globalNotes='all')
        row['feedback']=[[n['scope'],n['kind'],n['text'][:160]] for n in read(feedback)
                         if not n.get('retired') and scopes.get(n['scope'])==n['target']][-6:]
    if p.get('storyboard'):
        row['originalPlan']=[[b['role'],b['a'],b['b']] for b in p['storyboard']['beats']]
    row['undoSteps']=len(p['history'])
    row['redoSteps']=len(p['redo'])
    row['cache']=cache_status(root,p['source'])
    return {k:v for k,v in row.items() if v not in (None,'')}

def describe(p):
    sheet = p["sheet"]
    return dict(name=p["name"], revision=p["rev"], source=p["source"],
                seconds=round(sheet["length"]/60, 3), origin=p.get("origin"),
                shots=len(sheet["shots"]), phrases=len(sheet["captions"]),
                combinations=len(sheet.get("groups",[])), cues=len(sheet["sounds"])+sum(l["on"] and l["kind"]=="sound" for g in sheet.get("groups",[]) for l in g["layers"]), closingFrames=sheet["length"]-sheet["finish"],
                notes=p.get("notes", ""), locks=[{k:v for k,v in lock.items()
                if k in ("start","end","layer","a","b")} for lock in p.get("locks", [])])

def brief(target=None):
    catalog = root/"Campaigns"/"library.json"
    db = read(catalog) if catalog.exists() else {}
    result = dict(projects={},approved={},campaigns={k:v["name"] for k,v in db.get("campaigns",{}).items()})
    for path in sorted((root/"Projects").glob("*.json")):
        p = read(path)
        if target and target not in (path.stem,p["name"]):
            continue
        row = describe(p)
        link = db.get("links",{}).get(path.stem,{})
        row.update(link)
        if target:
            row["brief"] = db.get("campaigns",{}).get(link.get("campaign"),{}).get("brief","")
            cam=link.get('campaign')
            row["style"]=styles.description(p,db.get("campaigns",{}).get(cam))
            row["pins"] = db.get("pins",{}).get(styles.pin_key(styles.key(p),cam,p["source"]),[])[:20]
            selected_style=styles.key(p)
            row["scanAvailable"] = (root/"Projects"/(p["source"]+".scan")).is_file()
        result["projects"][path.stem] = row
    if target and len(result["projects"]) != 1:
        raise SystemExit("Use one exact project ID from continuity.py")
    for path in sorted((root/"Memory").glob("*/cut.json")):
        p = read(path)
        if p.get("approved") and (not target or styles.key(p)==selected_style):
            result["approved"][path.parent.name] = dict(describe(p),feedback=p.get("feedback",""))
    return result

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", nargs="?")
    parser.add_argument('--quick',action='store_true')
    args=parser.parse_args()
    if args.quick:
        print(json.dumps(quick(args.project),separators=(',',':')))
    else:
        print(json.dumps(brief(args.project),indent=2,ensure_ascii=True))
