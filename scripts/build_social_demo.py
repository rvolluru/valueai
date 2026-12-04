"""Render a captioned social demo using existing Jouft artwork; no live user data."""
from pathlib import Path
import math
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts/social-demo'
OUT.mkdir(parents=True, exist_ok=True)
MEDIA = ROOT / 'apps/web/public/media/how-it-works'
W,H,FPS = 540,960,30
IVORY='#f7f4ee'; BURG='#58161f'; INK='#241e1c'; MUTED='#786c65'; GOLD='#b0915c'
BODY='/System/Library/Fonts/Avenir Next.ttc'
DISPLAY='/System/Library/Fonts/Supplemental/Didot.ttc'
def font(n,serif=False): return ImageFont.truetype(DISPLAY if serif else BODY,n)
def text(d,xy,s,n=18,c=INK,serif=False,anchor=None): d.text(xy,s,font=font(n,serif),fill=c,anchor=anchor)
def center(d,y,s,n=18,c=INK,serif=False): text(d,(270,y),s,n,c,serif,'mt')
def roundbox(d,box,fill,r=18,outline=None,width=1): d.rounded_rectangle(box,r,fill=fill,outline=outline,width=width)
logo=Image.open(ROOT/'apps/web/src/assets/jouft-logo.png').convert('RGBA')
logo.thumbnail((158,60))
art=Image.open(MEDIA/'03-match.png').convert('RGB')
bag=art.crop((95,185,660,750)); boots=art.crop((955,40,1295,460)); dress=art.crop((1300,5,1670,900))
bag_back=Image.open(OUT/'assets/handbag-back.png').convert('RGB')
bag_detail=art.crop((328,474,475,622))
listing_views=[bag,bag_back,bag_detail]
photo=Image.open(MEDIA/'01-upload.png').convert('RGB')
def paste(im,src,box):
    x,y,x2,y2=map(int,box); im.paste(ImageOps.fit(src,(x2-x,y2-y),method=Image.Resampling.LANCZOS),(x,y))
def button(d,y,label,active=True):
    roundbox(d,(82,y,458,y+48),BURG if active else '#e9e2d9',12)
    center(d,y+13,label,16,'white' if active else MUTED)
def shell(im,d,title):
    roundbox(d,(55,282,485,778),'#e8e0d6',35)
    roundbox(d,(61,276,479,768),'white',30)
    roundbox(d,(225,287,315,295),INK,4)
    text(d,(84,315),'JOUFT',17,BURG)
    text(d,(455,317),'•••',15,MUTED,anchor='rt')
    d.line((82,350,458,350),fill='#e9e2d9')
    text(d,(83,366),title,24,INK,True)
    d.line((82,721,458,721),fill='#e9e2d9')
    for x,s in [(115,'Marketplace'),(270,'Closet'),(421,'Inbox')]: text(d,(x,738),s,11,BURG,anchor='mt')
def tap(d,x,y,t):
    if 0<t<0.85:
        r=10+25*t; d.ellipse((x-r,y-r,x+r,y+r),outline=GOLD,width=3)
        d.ellipse((x-5,y-5,x+5,y+5),fill=GOLD)
def base(step=None):
    im=Image.new('RGB',(W,H),IVORY); d=ImageDraw.Draw(im)
    im.paste(logo,(46,62),logo)
    text(d,(490,77),'TRADE · ELEVATE · BELONG.',10,BURG,anchor='rt')
    if step:
        text(d,(47,144),step,12,BURG)
        for j in range(4): roundbox(d,(47+j*114,820,145+j*114,823),GOLD if j<int(step[:2]) else '#ded5c9',1)
    center(d,869,'jouft.com',16,BURG)
    return im,d

def scene(idx,t):
    if idx in [0,5]:
        im,d=base()
        if idx==0:
            center(d,161,'Luxury deserves',38,INK,True)
            center(d,209,'a second story.',38,INK,True)
            paste(im,photo,(38,297,502,682))
            roundbox(d,(67,638,473,712),BURG,18)
            center(d,661,'Turn your closet into possibilities.',18,'white')
            center(d,760,'List. Match. Trade.',25,BURG,True)
        else:
            d.rectangle((0,125,540,834),fill=BURG)
            center(d,194,'Your closet is full',37,IVORY,True)
            center(d,244,'of possibilities.',37,IVORY,True)
            paste(im,bag,(60,337,257,564)); paste(im,boots,(283,337,480,564))
            center(d,602,'List. Match. Trade.',30,IVORY,True)
            roundbox(d,(94,687,446,747),IVORY,10)
            center(d,705,'Start your second story',19,BURG)
            center(d,788,'TRADE · ELEVATE · BELONG.',13,'#e9d9bb')
        return im
    steps=['01  CREATE YOUR LISTING','02  REVIEW & PUBLISH','03  EXPLORE THE MARKETPLACE','04  REQUEST A TRADE']
    im,d=base(steps[idx-1])
    headings=[('Add photos.','Jouft guides the details.'),('Review it. Publish it.','AI helps prepare your listing.'),('Find your next favorite.','Explore pieces you love.'),('Make your move.','Start the exchange with a request.')]
    a,b=headings[idx-1]
    center(d,180,a,31,INK,True); center(d,226,b,17,MUTED)
    shell(im,d,['Create listing','Review listing','Marketplace','Trade request'][idx-1])
    if idx==1:
        text(d,(84,410),'Add clear photos of your item',16)
        for j in range(3):
            x=83+j*127
            if t>0.4+j*0.35:
                paste(im,listing_views[j],(x,448,x+117,563))
                roundbox(d,(x+6,535,x+111,557),IVORY,6)
                text(d,(x+59,540),['Front','Back','Details'][j],11,BURG,anchor='mt')
            else: roundbox(d,(x,448,x+117,563),'#eee8df',10); text(d,(x+58,480),'+',32,MUTED,anchor='mt')
        text(d,(85,582),'Condition',12,MUTED)
        roundbox(d,(84,606,214,641),'#eee8df',10)
        text(d,(149,614),'Like new',14,BURG,anchor='mt')
        button(d,660,'Continue'); tap(d,270,684,t-4.4)
    elif idx==2:
        paste(im,bag,(84,410,265,595))
        text(d,(283,425),'Leather handbag',17,INK,True)
        text(d,(283,458),'Burgundy',13,MUTED)
        text(d,(283,488),'Like new',13,MUTED)
        text(d,(283,519),'AI-assisted draft',12,BURG)
        text(d,(84,611),'Review details and estimated trade value.',13,MUTED)
        button(d,660,'Published' if t>4.4 else 'Publish')
        tap(d,270,684,t-4.0)
        if t>4.4:
            roundbox(d,(104,551,437,591),BURG,10); center(d,561,'Your listing is on the marketplace',13,'white')
    elif idx==3:
        for j,(src,title) in enumerate([(boots,'Ankle boots'),(dress,'Evening dress')]):
            x=83+j*193
            paste(im,src,(x,411,x+181,614))
            text(d,(x,627),title,18,INK,True)
            text(d,(x,655),'View listing  →',13,BURG)
        tap(d,174,518,t-3.5)
    elif idx==4:
        paste(im,boots,(84,410,247,579))
        text(d,(267,429),'Ankle boots',21,INK,True)
        text(d,(267,467),'Your next favorite?',13,MUTED)
        text(d,(84,600),'They choose an eligible item from your closet.',12,MUTED)
        button(d,655,'Request Sent' if t>2 else 'Request Trade')
        tap(d,270,680,t-1.6)
        if t>2:
            roundbox(d,(100,539,440,586),BURG,12)
            center(d,553,'Trade request sent',18,'white')
        center(d,789,'Agree on the trade, then arrange shipping.',13,MUTED)
    text(d,(270,848),'ILLUSTRATIVE DEMO · SAMPLE ITEMS',9,MUTED,anchor='mt')
    return im

DURATIONS=[4,6,6,5,6,5]
def main():
    path=OUT/'jouft-social-demo-vertical.mp4'
    writer=cv2.VideoWriter(str(path),cv2.VideoWriter_fourcc(*'avc1'),FPS,(1080,1920))
    if not writer.isOpened(): raise RuntimeError('H.264 encoder unavailable')
    thumbs=[]; last=None
    for idx,duration in enumerate(DURATIONS):
        for k in range(duration*FPS):
            frame=scene(idx,k/FPS)
            if last is not None and k<9: frame=Image.blend(last,frame,k/9)
            if k==int(duration*FPS/2):
                frame.save(OUT/f'preview-{idx+1}.jpg',quality=92)
                thumbs.append(frame.resize((270,480)))
            rgb=np.array(frame.resize((1080,1920),Image.Resampling.LANCZOS))
            writer.write(cv2.cvtColor(rgb,cv2.COLOR_RGB2BGR))
        last=frame
        print(f'Rendered scene {idx+1}',flush=True)
    writer.release()
    sheet=Image.new('RGB',(810,960),IVORY)
    for j,thumb in enumerate(thumbs): sheet.paste(thumb,((j%3)*270,(j//3)*480))
    sheet.save(OUT/'storyboard.jpg',quality=93)
    scene(0,2).resize((1080,1920),Image.Resampling.LANCZOS).save(OUT/'jouft-social-cover.jpg',quality=95)
    c=cv2.VideoCapture(str(path))
    assert int(c.get(cv2.CAP_PROP_FRAME_COUNT))==sum(DURATIONS)*FPS
    assert int(c.get(cv2.CAP_PROP_FRAME_WIDTH))==1080
    assert int(c.get(cv2.CAP_PROP_FRAME_HEIGHT))==1920
    print(path, path.stat().st_size,flush=True)
if __name__=='__main__': main()
