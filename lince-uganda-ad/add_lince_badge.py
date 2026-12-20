from PIL import Image, ImageDraw, ImageFont
import sys
FB="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
# (file, centre x, centre y, width)  coordinates in the 576x704 image
B = [("favU_11",452,426,66),("favU_fold_11",433,398,58),("favU_measure_23",312,296,54),
     ("favU_tags_11",352,362,56),("favU_show_11",388,350,56),("favU_story2_11",290,275,52)]
def badge(im, cx, cy, w):
    h=int(w*0.42); d=ImageDraw.Draw(im)
    d.rounded_rectangle([cx-w/2,cy-h/2,cx+w/2,cy+h/2],radius=h//4,fill=(27,42,74),outline=(255,255,255),width=max(1,w//30))
    f=ImageFont.truetype(FB,int(h*0.62)); d.text((cx,cy),"LINCE",font=f,fill=(255,120,140),anchor="mm")
for f,cx,cy,w in B:
    im=Image.open(f"img/{f}.png").convert("RGB"); badge(im,cx,cy,w); im.save(f"img/{f}_b.png")
s=Image.new("RGB",(6*288,352)); 
for i,(f,*_ ) in enumerate(B): s.paste(Image.open(f"img/{f}_b.png").resize((288,352)),(i*288,0))
s.save("badges.png")
