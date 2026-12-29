"""Send a revision-checked edit to the running Cutroom Studio."""
from pathlib import Path
import argparse,json,re,urllib.request,urllib.error,sys
root=Path(__file__).resolve().parent
def call(op,**params):
 url=(root/'.session').read_text()
 if not re.fullmatch(r'http://127\.0\.0\.1:\d+/[\w-]+/',url):raise ValueError('Open Cutroom first')
 body=json.dumps(dict(op=op,**params)).encode()
 try:
  if op=='status':req=url+'status'
  else:req=urllib.request.Request(url+'api',data=body,headers={'X-Cutroom':'1'})
  with urllib.request.urlopen(req,timeout=40) as response:return json.load(response)
 except urllib.error.HTTPError as exc:raise ValueError(json.load(exc)['error']) from None
if __name__=='__main__':
 parser=argparse.ArgumentParser()
 parser.add_argument('op',choices=['workspace','footage','projects','effects','read','commit','preview','export','status','stop','pause','lock','unlock','undo','redo','memory','check','patch','excerpt','checkpoint'])
 parser.add_argument('id',nargs='?')
 parser.add_argument('--track')
 parser.add_argument('--encoder',choices=['cpu','gpu'],default='cpu')
 parser.add_argument('--revision',type=int)
 parser.add_argument('--file',type=Path)
 parser.add_argument('--start',type=float);parser.add_argument('--end',type=float)
 parser.add_argument('--layer',default='all');parser.add_argument('--index',type=int)
 a=parser.parse_args()
 if a.op not in ('workspace','projects','effects','memory','status','stop','pause') and not a.id:
  parser.error('Supply an explicit project or source ID')
 if a.op in ('commit','preview','export','lock','unlock','undo','redo','check','patch','checkpoint') and a.revision is None:
  parser.error('Supply --revision from the current project')
 if a.op in ('commit','check','patch','checkpoint') and not a.file:parser.error('Supply --file')
 if a.op in ('lock','excerpt') and None in (a.start,a.end):parser.error('Supply --start and --end in seconds')
 if a.op=='unlock' and (a.index is None or a.index<0):parser.error('Supply a non-negative --index')
 if a.op=='workspace':out=call('workspace')
 elif a.op=='footage':out=call('footage',source=a.id)
 elif a.op=='effects':out=[i for i in call('bootstrap')['items'] if i['kind']=='overlay']
 elif a.op in ['projects','memory']:out=call('bootstrap')['projects' if a.op=='projects' else 'mem']
 else:
  args=dict(id=a.id,rev=a.revision)
  if a.op=='export':args['output']=dict(encoder=a.encoder,ratio='3:4',fps=60)
  if a.op=='excerpt':args.update(start=round(a.start*60),end=round(a.end*60),track=a.track)
  if a.op in ('check','patch','checkpoint'):
   data=json.loads(a.file.read_text(encoding='utf-8-sig'))
   if a.op=='checkpoint':args['progress']=data
   else:args['edits']=data['edits']
  if a.op=='commit':
   data=json.loads(a.file.read_text(encoding='utf-8-sig'));args['sheet']=data.get('sheet',data)
  if a.op=='lock':args.update(start=round(a.start*60),end=round(a.end*60),layer=a.layer)
  if a.op=='unlock':args['index']=a.index
  out=call(a.op,**args)
  if isinstance(out,dict):
   out.pop('wave',None)
   if a.op!='read':out.pop('sheet',None)
 print(json.dumps(out,ensure_ascii=True))
