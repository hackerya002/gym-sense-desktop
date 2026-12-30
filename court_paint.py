"""Generate dry concrete, aged paint and stucco textures. Scale is 200 pixels per metre."""
from pathlib import Path
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

root = Path(__file__).parent
out = root / 'assets'
rng = np.random.default_rng(2006)
scale = 200
width, height = 4160, 5120


def noise(w, h, size=(width, height)):
    image = Image.fromarray(rng.standard_normal((h, w), dtype='f'))
    return np.asarray(image.resize(size, Image.Resampling.BICUBIC))


def xy(x, y):
    return round((x + 9.3)*scale), round((7.8 - y)*scale)


def markings():
    paint = Image.new('L', (width, height))
    draw = ImageDraw.Draw(paint)
    pen = round(.05*scale)
    end, free, centre = 1.575, 1.575-5.8, 1.575-14
    draw.rectangle((xy(-7.55,end+.05), xy(7.55,centre-.05)), outline=255, width=pen)
    for sign in (-1,1):
        start, finish = xy(3*sign,end), xy(1.8*sign,free)
        draw.line((start,finish), fill=255, width=pen)
        for offset in (1.75,2.6,3.,3.85,4.70):
            x = 3 - 1.2*offset/5.8
            draw.line((xy(sign*x,end-offset),xy(sign*(x+.10),end-offset)),fill=255,width=pen)
        draw.line((xy(6.225*sign,0),xy(6.225*sign,end)),fill=255,width=pen)
    draw.line((xy(-1.80,free),xy(1.80,free)),fill=255,width=pen)
    for r, y in [(6.25,0), (1.8,free), (1.8,centre)]:
        box = (xy(-r,y+r),xy(r,y-r))
        draw.arc(box,0,360 if y==centre else 180,fill=255,width=pen)
        if y==free:
            for a in range(180,360,18):
                draw.arc(box,a+4,a+14,fill=255,width=pen)
    assert all(paint.getpixel(xy(x,y))==255 for x,y in [(0,free),(0,-6.225),(6.225,.8),(0,end+.02)])
    assert paint.getpixel(xy(0,0)) == 0
    return np.array(paint,dtype='f')/255


def pavement():
    albedo = Image.open(root/'source/concrete.jpg').convert('L').resize((1040,1024))
    flat = np.tile(np.array(albedo,'f'),(5,4))
    grain = (flat-flat.mean())*.79
    dust = noise(31,40)*5 + noise(89,98)*3 + noise(12,16)*6
    small = noise(853,945)
    wear = noise(140,155)*.55 + noise(375,445)*.71 + .64*small + grain*.065
    lines = markings()*np.clip(.96 + .33*wear + dust*.015, 0, 1)
    joints = Image.new('L', (width,height))
    draw = ImageDraw.Draw(joints)
    for x in (-7.2,-3.1,1,5.1,9.2):
        draw.line((xy(x,8),xy(x,-18)),fill=235,width=2)
    for y in (5.9,1.8,-2.3,-6.4,-10.5,-14.6):
        draw.line((xy(-10,y),xy(12,y)),fill=220,width=2)
    # Hairline fractures propagate from slab edges.
    for i in range(23):
        x,y = xy(rng.choice([-7.2,-3.1,1,5.1,9.2]),rng.uniform(-17,7))
        a = rng.uniform(0,2*math.pi)
        for k in range(rng.integers(10,58)):
            a += rng.uniform(-.49,.49)
            nxt = (x+math.cos(a)*10,y+math.sin(a)*10)
            draw.line(((x,y),nxt),fill=int(rng.uniform(100,210)),width=2 if k<7 else 1)
            x,y = nxt
    gaps = np.array(joints,'f')/255
    gaps += np.array(joints.filter(ImageFilter.GaussianBlur(3)),'f')/180
    edge_y = np.minimum(np.arange(height),np.arange(height)[::-1]).astype('f')
    edge_x = np.minimum(np.arange(width),np.arange(width)[::-1]).astype('f')
    dark = np.exp(-np.minimum(edge_y[:,None],edge_x)/42)*39
    value = grain + dust*1.32 + 3*small - dark - gaps*(54+15*small)
    channels=[]
    for base, white in zip((122,121,117),(222,219,206)):
        level = base + value + lines*(white-base - dust*.65)
        channels.append(Image.fromarray(level.clip(0,255).astype('uint8')))
    Image.merge('RGB',channels).save(out/'court.jpg',quality=90)
    # Fine aggregate shares the same UVs as the painted surface.
    source = np.array(Image.open(out/'concrete-normal.jpg').resize((1040,1024)),dtype='f')
    pixels = np.tile(source, (5,4,1))
    h = 15*lines - gaps*48
    for axis in range(2):
        pixels[:,:,axis] = 128+(pixels[:,:,axis]-128)*.48 + (np.roll(h,1,1-axis)-np.roll(h,-1,1-axis))*(1-2*axis)
    pixels[:,:,2] = 252
    Image.fromarray(pixels.clip(0,255).astype('uint8')).resize((2080,2560)).save(out/'court-normal.jpg',quality=91,subsampling=0)


def wall():
    size = (4096,1024)
    base = Image.open(root/'source/plaster.jpg').convert('L').resize((1024,1024))
    a = np.tile(np.array(base,dtype='f'),(1,4))
    z = np.linspace(1,0,1024,dtype='f')[:,None]
    rain = np.maximum(0,noise(120,5,size) + noise(950,6,size)*.5)
    stains = noise(50,20,size) + noise(550,350,size)*.4
    a += 5 + stains*5 + noise(26,6,size)*10
    a -= np.exp(-z*9)*(69 + 14*stains)
    a -= np.exp(-abs(1-z)*10)*(15 + 16*rain)
    a -= np.clip((.047+.009*stains-z)*100,0,1)*22
    a -= np.clip((.015+rain*.014 +.008*stains-(1-z))*100,0,1)*35
    Image.fromarray((a[:,:,None]+np.array([3,0,-6],'f')).clip(0,255).astype('uint8')).save(out/'wall.jpg',quality=89)


if __name__ == '__main__':
    pavement()
    wall()
