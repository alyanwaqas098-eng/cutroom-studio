"""Offline smoke test. Use an empty temp hub and copy code only."""
from pathlib import Path
import os,sys,shutil,subprocess,tempfile,threading
src=Path(__file__).resolve().parents[1]
def run(root):
    os.environ['CUTROOM_HUB']=str(root)
    for f in src.glob('*.py'):shutil.copy(f,root)
    shutil.copytree(src/'brain',root/'brain')
    (root/'web').mkdir()
    for f in (src/'web').iterdir():
        if f.suffix in ('.js','.css','.html','.svg'):shutil.copy(f,root/'web')
    sys.path.insert(0,str(root))
    import studio as s
    assert not s.handle(dict(op='workspace'))['projects']
    assert not s.handle(dict(op='bootstrap'))['presets']
    assert not s.handle(dict(op='styleLibrary'))['items']
    assert s.monitor.glyphs('Hello','main',40)[1]>0
    try:s.handle(dict(op='scSearch'))
    except ValueError as e:assert 'coming soon' in str(e)
    else:raise AssertionError('Scout enabled')
    print('PASS clean start, editor, empty library, fallback typography and Scout gate')
    import core,io
    from types import SimpleNamespace
    sample=root/'sample.mp4'
    core.run(['ffmpeg','-v','error','-f','lavfi','-i','testsrc2=s=240x320:r=30','-f','lavfi','-i','anullsrc','-t','1','-c:v','libx264','-c:a','aac',sample])
    raw=sample.read_bytes()
    key=s.upload(SimpleNamespace(rfile=io.BytesIO(raw)),'test.mp4','clip',len(raw))['id']
    p=s.handle(dict(op='new',name='Local edit',source=key))
    out=root/'review.mp4'
    p['sheet']['captions']=[[0,.8,.68,35,'0.000:w.main:Studio']]
    core.render(p,s.assets,out,lambda *args:None)
    info=core.probe(out)
    assert info['count']==60 and info['audio']
    print('PASS empty installation import, project, caption and 60-frame export with audio stream')
    if '--ui' not in sys.argv:return
    server=s.ThreadingHTTPServer(('127.0.0.1',0),s.Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=next(str(p) for p in [Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe'),Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')] if p.exists())
    url='http://127.0.0.1:'+str(server.server_port)+'/'+s.token+'/home.html#'
    try:
        for route,needle in [('home','Start a new edit'),('lab','Learn from references'),('styles','Style workspaces'),('scout','Coming soon'),('sources','Coming soon'),('drafts','All projects'),('finder','Choose an episode'),('projects','All projects'),('footage','Footage library'),('campaigns','Create your first campaign.'),('exports','Export a project')]:
            flags=['--headless','--disable-gpu','--no-first-run','--disable-sync','--disable-background-networking','--disable-extensions','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--user-data-dir='+str(root/'browser'),'--window-size='+('900,680' if route=='lab' else '1366,820'),'--virtual-time-budget=2500','--dump-dom']
            if '--screens' in sys.argv and route in ('home','lab','scout','styles'):
                flags+=['--screenshot='+str(src/(route+'-qa.png'))]
            out=subprocess.run([browser,*flags,url+route],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=30,creationflags=subprocess.CREATE_NO_WINDOW)
            dom=out.stdout.decode('utf8','replace')
            assert needle in dom,route
            assert 'data-x="go:drafts"' not in dom and 'id="ytQuery"' not in dom
            if route=='home':assert 'Recent projects' not in dom and 'class="card"' not in dom
            print('PASS',route)
    finally:
        server.shutdown();server.server_close()
if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='crclean',ignore_cleanup_errors=True) as d:run(Path(d))
