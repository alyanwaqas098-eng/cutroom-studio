"""Campaign source links. Only a user-selected local file is treated as footage."""
import urllib.parse as url
from core import *
import story,styles
HOSTS={'Twitch':['twitch.tv','clips.twitch.tv','m.twitch.tv'],'Instagram':['instagram.com'],'TikTok':['tiktok.com','vm.tiktok.com','vt.tiktok.com','m.tiktok.com'],'YouTube':['youtube.com','youtu.be','m.youtube.com']}
FILE=story.BASE/'source-links.json'
def action(x,assets):
    c=x.get('campaign','')
    style=styles.pick_style(x,story.campaign(story.catalog(),c))
    key=styles.scope(style,c)
    db=read(FILE) if FILE.exists() else {}
    records=db.setdefault(key,[])
    if x['op']=='linkSave':
        platform=x['platform']
        parsed=url.urlsplit(x['url'].strip())
        if parsed.scheme!='https' or (parsed.hostname or '').removeprefix('www.') not in HOSTS[platform] or parsed.username or parsed.password or parsed.port or not parsed.path.strip('/'):
            raise ValueError('Paste a public HTTPS link for the selected platform.')
        args={k:v for k,v in url.parse_qsl(parsed.query) if k in ('v','t','list','start')}
        u=url.urlunsplit(('https',parsed.hostname,parsed.path,url.urlencode(args),''))
        if len(u)>700:raise ValueError('Use a shorter public link.')
        if not any(r['url']==u for r in records):
            records.insert(0,dict(id=story.uid(),platform=platform,url=u,note=story.caption(x.get('note',''),200)))
    elif x['op'] in ('linkMatch','linkRemove'):
        r=next((r for r in records if r['id']==x['key']),None)
        if not r:raise ValueError('Refresh the campaign first.')
        if x['op']=='linkRemove':records.remove(r)
        else:
            story.change(dict(op='attach',source=x['source'],campaign=c,style=style),assets)
            r['source']=x['source']
    elif x['op']=='linkList':return records
    else:raise ValueError('Unknown source operation.')
    write(FILE,db)
    return records
