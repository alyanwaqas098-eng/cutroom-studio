import os,sys,runpy,subprocess,traceback,ctypes
from pathlib import Path
root=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
os.chdir(root)
bins=sorted((Path.home()/'AppData/Local/Microsoft/WinGet/Packages').glob('Gyan.FFmpeg*/ffmpeg*/bin'))
os.environ['PATH']=os.pathsep.join([*map(str,bins),r'C:\Program Files\nodejs',os.environ.get('PATH','')])
class HiddenProcess(subprocess.Popen):
 def __init__(self,*args,**kwargs):
  kwargs['creationflags']=kwargs.get('creationflags',0)|subprocess.CREATE_NO_WINDOW
  super().__init__(*args,**kwargs)
subprocess.Popen=HiddenProcess
try:
 with open(root/'studio.log','a',encoding='utf8') as log:
  sys.stdout=sys.stderr=log
  try:runpy.run_path(str(root/'studio.py'),run_name='__main__')
  except Exception:
   traceback.print_exc()
   ctypes.windll.user32.MessageBoxW(0,'Cutroom could not open. Check studio.log inside the Studio folder.','Cutroom Studio',16)
except OSError as exc:ctypes.windll.user32.MessageBoxW(0,str(exc),'Cutroom Studio',16)
