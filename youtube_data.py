"""Optional session-only public YouTube Data API search. No access to account information."""
import http.client,json,re,urllib.parse as url
KEY=''
def connect(value):
    global KEY
    key=value.strip()
    if key and not re.fullmatch(r'[\w-]{20,200}',key,re.ASCII):raise ValueError('Check the YouTube Data API key.')
    KEY=key
    return bool(KEY)
def query(resource,**params):
    conn=http.client.HTTPSConnection('www.googleapis.com',timeout=15)
    try:
        conn.request('GET','/youtube/v3/'+resource+'?'+url.urlencode({k:v for k,v in params.items() if v}),headers={'X-Goog-Api-Key':KEY})
        res=conn.getresponse()
        if res.status!=200:raise ValueError('YouTube Data API returned HTTP '+str(res.status)+'. Check the key, API access and quota, or switch to standard search.')
        return json.loads(res.read(4000000))
    except (OSError,http.client.HTTPException):raise ValueError('Cannot reach the YouTube Data API.') from None
    finally:conn.close()
def duration(s):
    m=re.fullmatch(r'P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?',s)
    if m:return sum(int(n or 0)*f for n,f in zip(m.groups(),(86400,3600,60,1)))
def videos(ids):
    import scout
    data=query('videos',part='snippet,statistics,contentDetails',id=','.join(ids)) if ids else {}
    result={}
    for v in data.get('items',[]):
        sn=v['snippet'];c=v['contentDetails']
        views=v.get('statistics',{}).get('viewCount')
        rec=scout.item(dict(id=v['id'],title=sn['title'],channel=sn['channelTitle'],channel_id=sn['channelId'],
          duration=duration(c['duration']),view_count=int(views) if views else None,upload_date=sn['publishedAt'][:10].replace('-','')))
        rec['live']=sn.get('liveBroadcastContent') in ('live','upcoming')
        rec['captionFlag']=c.get('caption')=='true'
        result[rec['id']]=rec
    return [result[k] for k in ids if k in result]
def listing(kind,value,token):
    if not KEY:raise ValueError('Add a Data API key or use standard search.')
    opts=dict(maxResults=12,pageToken=token)
    if kind=='search':
        data=query('search',part='snippet',q=value,type='video',**opts)
        ids=[v['id']['videoId'] for v in data.get('items',[])]
    else:
        if kind=='list':pid=url.parse_qs(url.urlsplit(value).query)['list'][0]
        else:
            path=url.unquote(url.urlsplit(value).path).strip('/').split('/')
            if path[0].startswith('@'):arg=dict(forHandle=path[0])
            elif path[0]=='channel':arg=dict(id=path[1])
            elif path[0]=='user':arg=dict(forUsername=path[1])
            else:raise ValueError('Use an @handle or standard search for this channel URL.')
            channels=query('channels',part='contentDetails',**arg).get('items',[])
            if not channels:raise ValueError('Channel unavailable. Check the @handle.')
            pid=channels[0]['contentDetails']['relatedPlaylists']['uploads']
        data=query('playlistItems',part='contentDetails',playlistId=pid,**opts)
        ids=[v['contentDetails']['videoId'] for v in data.get('items',[])]
    return dict(kind=kind,entries=videos(ids),next=data.get('nextPageToken',''),previous=data.get('prevPageToken',''))
