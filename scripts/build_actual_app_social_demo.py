"""Build the social demo from screenshots captured through the actual Jouft UI."""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'artifacts/social-demo'
SRC=OUT/'actual-app'
W,H,FPS=540,960,30
IVORY='#f7f4ee'; BURG='#58161f'; INK='#241e1c'; GOLD='#b0915c'; MUTED='#786c65'
BODY='/System/Library/Fonts/Avenir Next.ttc'
DISPLAY='/System/Library/Fonts/Supplemental/Didot.ttc'
def f(n,serif=False): return ImageFont.truetype(DISPLAY if serif else BODY,n)
def text(d,x,y,s,n=18,c=INK,serif=False,anchor='lt'): d.text((x,y),s,font=f(n,serif),fill=c,anchor=anchor)
def center(d,y,s,n=18,c=INK,serif=False): text(d,270,y,s,n,c,serif,'mt')
logo=Image.open(ROOT/'apps/web/src/assets/jouft-logo.png').convert('RGBA'); logo.thumbnail((155,50))
shots={p.stem:Image.open(p).convert('RGB') for p in SRC.glob('*.png')}
SCENES=[
 (4,None,'Luxury deserves','a second story.'),
 (4,'create-listing','01  ADD YOUR PHOTOS','Start with clear item photos.'),
 (5,'item-photo','02  REVIEW YOUR ITEM','See the original photos up close.'),
 (5,'review-publish','03  MAKE IT MARKETPLACE READY','Review the details. Then publish.'),
 (5,'matches','04  FIND YOUR NEXT FAVORITE','Discover eligible closet matches.'),
 (5,'request-trade','05  START THE EXCHANGE','Choose a piece. Request a trade.'),
 (4,None,'List. Match. Trade.','Start your second story.'),
]
def screen(im,d,key,box=(85,159,455,830)):
 x,y,x2,y2=box
 d.rounded_rectangle((x-7,y-7,x2+7,y2+7),radius=18,fill='#e1d8cb')
 src=shots[key]
 # Contain the entire captured viewport; never redraw app controls or item photos.
 fitted=ImageOps.contain(src,(x2-x,y2-y),Image.Resampling.LANCZOS)
 im.paste(fitted,(x+(x2-x-fitted.width)//2,y+(y2-y-fitted.height)//2))
def scene(i,t):
 duration,key,title,caption=SCENES[i]
 im=Image.new('RGB',(W,H),IVORY);d=ImageDraw.Draw(im)
 im.paste(logo,(39,51),logo)
 text(d,500,67,'TRADE · ELEVATE · BELONG.',10,BURG,anchor='rt')
 if i==0:
  center(d,132,title,36,INK,True);center(d,180,caption,36,INK,True)
  screen(im,d,'marketplace',(124,266,416,796))
  center(d,849,'Your next story starts in your closet.',17,BURG)
 elif i==len(SCENES)-1:
  d.rectangle((0,118,540,851),fill=BURG)
  center(d,160,'Your closet is full',36,IVORY,True)
  center(d,209,'of possibilities.',36,IVORY,True)
  screen(im,d,'matches',(157,292,383,702))
  center(d,739,title,30,IVORY,True)
  center(d,797,caption,19,'#e9d9bb')
 else:
  center(d,119,title,14,BURG)
  screen(im,d,key)
  center(d,859,caption,16,INK)
  center(d,891,'ACTUAL JOUFT APP',9,MUTED)
 center(d,921,'jouft.com',16,BURG)
 for j in range(5):
  d.rounded_rectangle((40+j*94,99,118+j*94,102),radius=1,fill=GOLD if j<i else '#ded5c9')
 return im

def main():
 path=OUT/'jouft-social-demo-actual-app.mp4'
 writer=cv2.VideoWriter(str(path),cv2.VideoWriter_fourcc(*'avc1'),FPS,(1080,1920))
 assert writer.isOpened()
 last=None; thumbs=[]
 for i,(duration,*_) in enumerate(SCENES):
  still=scene(i,1)
  for k in range(duration*FPS):
   frame=Image.blend(last,still,k/9) if last is not None and k<9 else still
   writer.write(cv2.cvtColor(np.array(frame.resize((1080,1920),Image.Resampling.LANCZOS)),cv2.COLOR_RGB2BGR))
  still.save(OUT/f'actual-preview-{i+1}.jpg',quality=94)
  thumbs.append(still.resize((270,480)))
  last=still
  print(f'Rendered scene {i+1}',flush=True)
 writer.release()
 board=Image.new('RGB',(1080,960),IVORY)
 for j,p in enumerate(thumbs): board.paste(p,((j%4)*270,(j//4)*480))
 board.save(OUT/'actual-app-storyboard.jpg',quality=94)
 scene(0,1).resize((1080,1920),Image.Resampling.LANCZOS).save(OUT/'jouft-actual-app-cover.jpg',quality=95)
 cap=cv2.VideoCapture(str(path)); n=0
 while True:
  ok,frame=cap.read()
  if not ok: break
  assert frame.shape==(1920,1080,3)
  n+=1
 assert n==sum(s[0] for s in SCENES)*FPS,n
 print(f'Validated {n} frames; {n/FPS:g} seconds; 1080x1920; H.264; 30 fps.',flush=True)
 print(path,flush=True)
if __name__=='__main__': main()
