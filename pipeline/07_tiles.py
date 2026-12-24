"""Тайлы для веба. Снимок: WebP 512 px. Рельеф: 257x257, i16-остатки двумерного предсказания, gzip.
Уровень 5 (10 м/пикс) — только вокруг зоны затопления и водохранилища, дальше достаточно уровня 4."""
import sys,os,json,subprocess,time,numpy as np
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from scipy import ndimage as nd
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
work,pub,part=sys.argv[1:4]; t0=time.time(); L5=5
# зона интереса: максимум затопления + 7 км
m=json.load(open(work+'/g30.json')); mx=np.fromfile(work+'/f30/max.bin','<f4').reshape(m['nc'],m['ns'],4)[::8,::8,0]>.2
jj,ii=np.nonzero(mx); x,y=sc2xy(S0+(ii*8+4)*30.,C0+(jj*8+4)*30.); T=SIZE/32; near=np.zeros((32,48),bool); far=near.copy()  # столбцы от XW: первые 16 — запад
for r,a in((6500,near),(0,far)):
    for dx in(-r,0,r):
        for dy in(-r,0,r):
            tx=np.clip(((x+dx-XW)/T).astype(int),0,47); ty=np.clip(((Y1-y-dy)/T).astype(int),0,31); a[ty,tx]=True
# по 4 потомка целиком, чтобы дерево было полным
near=near.reshape(16,2,24,2).any((1,3)); near[:,:2]=False  # там снимка уже нет
west=lambda l:(1<<l)//2
tiles=[(l,x,y) for l in range(5) for y in range(1<<l) for x in range(-west(l),1<<l)]+[(5,x,y) for y in range(32) for x in range(-16,32) if near[y//2,(x+16)//2]]
if part=='img':
    a=np.load(work+'/img10.npy'); w=np.load(work+'/imgw.npy'); L=np.load(work+'/lake.npz')
    bedrgb=work+'/lakebed.npy'
    if os.path.exists(bedrgb):
        B=np.load(bedrgb); a[2*L['i0']:2*L['i0']+2600,2*L['j0']:2*L['j0']+2600]=B
    a=np.concatenate([w,a],1); del w
    # мягкая тональная кривая: снимаем пересвет степи, чуть поднимаем тени
    xs=np.arange(256)/255.; lut=(255*np.clip(0.02+0.93*xs-0.0*xs+0.16*xs*(1-xs)-0.17*xs**3,0,1)).astype('u1')
    for i in range(0,16384,1024): a[i:i+1024]=lut[a[i:i+1024]]
    # лёгкая нерезкая маска: компенсирует мыло при приближении
    def sharp(k): 
        y=k*1024; y0,y1=max(0,y-16),min(16384,y+1040); b=a[y0:y1].astype('f4'); f=np.stack([nd.gaussian_filter(b[...,c],1.3) for c in range(3)],-1); return np.clip(b+(b-f)*.75,0,255).astype('u1')[y-y0:y-y0+1024]
    with ThreadPoolExecutor(5) as ex: a=np.concatenate(list(ex.map(sharp,range(16))))
    pyr={5:a}
    for l in range(4,-1,-1):
        p=pyr[l+1].reshape(pyr[l+1].shape[0]//2,2,-1,2,3).astype('u2').sum((1,3)); pyr[l]=((p+2)//4).astype('u1')
    def one(k):
        l,x,y=k; c=x*512+(256<<l); im=Image.fromarray(pyr[l][y*512:y*512+512,c:c+512]); d=f'{pub}/img/{l}'; os.makedirs(d,exist_ok=True)
        im.save(f'{d}/{x}_{y}.webp',quality=78 if l==5 else 74,method=4); return os.path.getsize(f'{d}/{x}_{y}.webp')
else:
    g=ground(work)
    # узлы сетки = углы тайлов: значение в углу — среднее четырёх соседних ячеек
    q=np.pad(g,1,'edge'); node=.25*(q[:-1,:-1]+q[1:,:-1]+q[:-1,1:]+q[1:,1:]); lev={5:node}
    for l in range(4,-1,-1):
        s=nd.gaussian_filter(lev[l+1],.8); lev[l]=s[::2,::2]
    def one(k):
        l,x,y=k; c=x*256+(128<<l); h=lev[l][y*256:y*256+257,c:c+257]; gy,gx=np.gradient(h,SIZE/(256<<l)); sl=np.percentile(np.hypot(gx,gy),60)
        step=float(np.clip(sl*SIZE/(256<<l)*.05,.05 if l==5 else .1*2**(5-l)*.5,1.0*2**max(0,4-l))); b=float(h.min()); v=np.round((h-b)/step).astype('i4')
        r=v.copy(); r[1:,1:]=v[1:,1:]-(v[1:,:-1]+v[:-1,1:]-v[:-1,:-1]); r[0,1:]=v[0,1:]-v[0,:-1]; r[1:,0]=v[1:,0]-v[:-1,0]
        z=np.where(r>=0,r*2,-r*2-1).astype('<u2'); raw=np.array([b,step,float(h.max())],'<f4').tobytes()+(z&255).astype('u1').tobytes()+(z>>8).astype('u1').tobytes()
        d=f'{pub}/dem/{l}'; os.makedirs(d,exist_ok=True); fn=f'{d}/{x}_{y}.bin'; open(fn,'wb').write(raw)
        return pack(fn)
with ThreadPoolExecutor(6) as ex: sz=list(ex.map(one,tiles))
json.dump(dict(near=[int(x+24*y) for y in range(16) for x in range(24) if near[y,x]]),open(pub+'/tiles.json','w'))
print(part,len(tiles),'тайлов',round(sum(sz)/1e6,1),'МБ, L5 ср.',round(np.mean(sz[-200:])/1e3,1),'КБ',round(time.time()-t0),'s')
