# Isolated offline analysis process, Python 3.12
from pathlib import Path
import sys,os,json,math
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root/'speech'))
os.environ.update(HF_HUB_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1')
gpu=root/'speech'/'cuda'
if gpu.is_dir():
 os.environ['PATH']=str(gpu)+os.pathsep+os.environ['PATH']
 if hasattr(os,'add_dll_directory'):dll=os.add_dll_directory(str(gpu))
import cv2,numpy as np
from faster_whisper import WhisperModel
source,dest=sys.argv[1:3]
def progress(n,status):print(json.dumps([n,status]),flush=True)
cap=cv2.VideoCapture(source)
if not cap.isOpened():raise ValueError('Cannot decode video for analysis')
fps=cap.get(cv2.CAP_PROP_FPS);count=int(cap.get(cv2.CAP_PROP_FRAME_COUNT));duration=count/fps
det=cv2.CascadeClassifier(cv2.data.haarcascades+'haarcascade_frontalface_default.xml')
step=max(1,round(fps/4))
prev=None;points=[];marks=[];i=0
while cap.grab():
 if i%step==0:
  ok,img=cap.retrieve()
  if ok:
   h,w=img.shape[:2];g=cv2.resize(cv2.cvtColor(img,cv2.COLOR_BGR2GRAY),(420,round(h/w*420)))
   small=cv2.resize(g,(96,54))
   if prev is not None and cv2.absdiff(small,prev).mean()>35:marks.append(round(i/fps,3))
   prev=small
   faces=det.detectMultiScale(g,1.14,5,minSize=(26,26))
   box=max(faces,key=lambda r:r[2]*r[3],default=None)
   if box is not None:
    x,y,width,height=map(float,box);points.append([round(i/fps,3),round(w*(x+width/2)/420),round(w*(y+height*.58)/420)])
   if i%(step*8)==0:progress(.31*i/count,'Scanning faces and cuts')
 i+=1
cap.release();words=[];device="silent"
if len(sys.argv)<4 or sys.argv[3]!='silent':
 progress(.32,'Loading local speech model')
 models=list((Path.home()/'.cache/huggingface/hub/models--Systran--faster-whisper-small/snapshots').glob('*/model.bin'))
 modelpath=str(models[0].parent if models else root/'model')
 import subprocess
 samples=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',source,'-vn','-ac','1','-ar','16000','-f','f32le','-']),'<f4').copy()
 def transcribe(device):
  progress(.32,'Loading Whisper · '+device.upper())
  model=WhisperModel(modelpath,device=device,compute_type='int8_float16' if device=='cuda' else 'int8',cpu_threads=4,local_files_only=True)
  segments,info=model.transcribe(samples,word_timestamps=True,beam_size=3,condition_on_previous_text=False,vad_filter=True)
  result=[]
  for seg in segments:
   for item in seg.words or []:
    txt=item.word.strip().replace('|','').replace(':','')
    if txt:result.append([round(item.start,3),round(item.end,3),txt,round(item.probability,2)])
   progress(.32+.66*seg.end/max(.01,duration),'Transcribing speech · '+device.upper())
  return result
 device='cpu'
 if os.getenv('CUTROOM_DEVICE','auto')!='cpu':
  try:
   import ctranslate2
   if ctranslate2.get_cuda_device_count():device='cuda'
  except Exception:pass
 try:words=transcribe(device)
 except Exception:
  if device!='cuda':raise
  progress(.32,'GPU unavailable · Switching to CPU')
  device='cpu';words=transcribe(device)
Path(dest).write_text(json.dumps(dict(device=device,faces=points,cuts=marks,words=words)),encoding='utf8')
