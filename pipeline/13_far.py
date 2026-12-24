"""Земля вокруг карты до самого горизонта: рельеф ETOPO 2022 (NOAA) и плавные цвета Blue Marble (NASA), подогнанные по тону к Sentinel-2.
Скачать в raw/far: ETOPO_2022_v1_60s, широты 24..59, долготы 44..96, кусками e0..e5.dods; bm.png — тот же прямоугольник, 3120x2100.
В raw/far15, подробнее для ближних гор: ETOPO_2022_v1_15s_N45E060, строки 1992..3479, столбцы 1272..3335, кусками n0..n5.dods; bmn.png — 65.3..73.9, 38.3..44.5, 1720x1240."""
import sys,gzip,numpy as np
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
import scipy.ndimage as nd; from PIL import Image; from rasterio.warp import reproject,Resampling; from rasterio.transform import from_origin; from concurrent.futures import ThreadPoolExecutor
raw,work,pub=sys.argv[1:4]; Image.MAX_IMAGE_PIXELS=None
def part(f,h,w): b=open(f'{raw}/{f}.dods','rb').read(); k=b.index(b'Data:\n')+14; return np.frombuffer(b,'>f4',h*w,k).reshape(h,w).astype('f4')
z=np.concatenate([part(f'far/e{i}',350,3120) for i in range(6)])[::-1].copy(); zn=np.concatenate([part(f'far15/n{i}',248,2064) for i in range(6)])[::-1].copy(); bn=np.array(Image.open(raw+'/far15/bmn.png').convert('RGB')).astype('f4'); bm=np.array(Image.open(raw+'/far/bm.png').convert('RGB')).astype('f4'); print('рельеф',z.min(),z.max(),'цвет',bm.mean((0,1)).round())
CX,CY=X0+SIZE/2,Y0+SIZE/2; src=from_origin(44,59,1/60,1/60); NA,NB=1024,512; sz=from_origin(65.3,44.5,1/240,1/240); sc=from_origin(65.3,44.5,1/200,1/200)
def warp(a,size,N,src): o=np.full((N,N),np.nan,'f4'); reproject(a,o,src_transform=src,src_crs='EPSG:4326',dst_transform=from_origin(CX-size/2,CY+size/2,size/N,size/N),dst_crs='EPSG:32642',resampling=Resampling.average if size/N>2500 else Resampling.cubic,dst_nodata=np.nan); m=np.isnan(o); return o[tuple(nd.distance_transform_edt(m,return_distances=False,return_indices=True))] if m.any() else o
SZ=(655360,3276800)
with ThreadPoolExecutor(8) as ex: R=list(ex.map(lambda a:warp(*a),[(zn,SZ[0],NA,sz)]+[(bn[...,c].copy(),SZ[0],NA,sc) for c in range(3)]+[(z,SZ[1],NB,src)]+[(bm[...,c].copy(),SZ[1],NB,src) for c in range(3)]))
# Каким участок 640 м выглядит на экране: снимок и рельеф по 80 м проходят то же освещение и ту же тональную кривую, что в shaders.js, и только потом усредняются.
# Иначе гладкая земля за краем ярче подробной: у неё нет мелких теней.
SUN=np.array([.5587,.7314,.3912]); lin=lambda c:c*c*(c*.305+.695)
def normal(h,cell): gy,gx=np.gradient(h,cell); m=1/np.sqrt(1+gx*gx+gy*gy); return np.stack([-gx*m,m,-gy*m],-1)
def light(n): nl=np.maximum(n@SUN,0)[...,None]; return np.array([1.10,1.04,.94])*(.38+.62*nl/SUN[1])*.86+np.array([.10,.13,.17])*(.6+.4*n[...,1:2])
def finish(c): c=np.maximum(c*1.02,0); c=c*(1+c*.2)/(1+c*.3); c=np.clip(c,0,1)**(1/2.2); c=c+(c*c*(3-2*c)-c)*.42; l=(c@np.array([.3,.59,.11]))[...,None]; return np.clip(l+(c-l)*1.14,0,1)
w=IMG_N//64; W0=w//2; cl=26 # запад: первые 26 столбцов по 640 м — без снимка
f8=np.concatenate([np.stack([np.asarray(im[i*8:(i+1)*8]).reshape(8,-1,8,3).astype('f4').mean((0,2)) for i in range(w*8)]) for im in(np.load(work+'/imgw.npy',mmap_mode='r'),np.load(work+'/img10.npy',mmap_mode='r'))],1)[:,cl*8:]/255; wx=w+W0-cl; f8=np.clip(.02+.93*f8+.16*f8*(1-f8)-.17*f8**3,0,1) # та же тональная кривая, что у тайлов в 07_tiles.py
g8=np.concatenate([np.load(work+'/west_raw.npy'),np.load(work+'/dem20_raw.npy')],1).reshape(w*8,4,-1,4).mean((1,3))[:,cl*8:]; see=finish(lin(f8)*light(normal(g8,80.))).reshape(w,8,wx,8,3).mean((1,3)); i0=(NA-w)//2; BX=(slice(i0,i0+w),slice(i0-W0+cl,i0+w)); lc=light(normal(R[0],640.))[BX]
s2=f8.reshape(w,8,wx,8,3).mean((1,3)); raw2=s2*255
for _ in range(14): s2=np.clip(s2*(np.maximum(see,.01)/np.maximum(finish(lin(s2)*lc),.01))**.6,.03,1)
print('снимок → с учётом теней',raw2.mean((0,1)).round(),(s2*255).mean((0,1)).round(),'невязка',np.abs(finish(lin(s2)*lc)-see).mean().round(4)); s2=(s2*255).astype('f4')
ca=np.stack(R[1:4],-1); cb=np.stack(R[5:8],-1); 
# Цвет учим на снимке внутри карты: он зависит от Blue Marble, высоты, крутизны и стороны склона. Поэтому и за краем северные склоны зелёные, а южные бурые
def feat(c,h,cell):
    h=nd.gaussian_filter(h,.7); gy,gx=np.gradient(h,cell); sl=np.hypot(gx,gy); L=lambda s:np.clip((h-nd.gaussian_filter(h,s))/400,-1.5,1.5); hh=np.clip(h,200,3900)/2000
    f=[c[...,0]/255,c[...,1]/255,c[...,2]/255,hh,np.clip(sl*3,0,1.4),np.clip(gx*3,-1,1),np.clip(gy*3,-1,1),L(3),L(12)]; f=np.stack([np.ones_like(h)]+f+[f[a]*f[b] for a in range(9) for b in range(a,9)]+[hh**3],-1); return f
FA=feat(ca,R[0],640.); F=FA[BX].reshape(-1,FA.shape[-1]); K=np.linalg.solve(F.T@F+np.eye(F.shape[1])*8,F.T@s2.reshape(-1,3)); lo,hi=np.percentile(s2,.5,(0,1)),np.percentile(s2,99.5,(0,1))
def fit(f,c): o=np.clip(f@K,lo,hi); sn=np.clip((c.min(-1)-120)/70,0,1)[...,None]; wt=np.clip((40-c.sum(-1)/3)/14,0,1)[...,None]*np.clip((c[...,2]-c[...,0]+6)/10,0,1)[...,None]; o=o*(1-sn)+(205+c*.12)*sn; return o*(1-wt)+np.array([38,66,82])*wt # снег и вода берутся прямо из Blue Marble
A=fit(FA,ca); B=fit(feat(cb,R[4],6400.),cb); d0=np.abs(A[BX]-s2).mean((0,1)); print('ошибка подгонки',d0.round(1))
res=np.zeros_like(A); m=np.zeros((NA,NA),'f4'); res[BX]=s2-A[BX]; m[BX]=1; near=np.zeros_like(A); wt=np.zeros((NA,NA,1),'f4')
for sg,g in((8,1.),(28,.35),(80,.08)): q=nd.gaussian_filter(m,sg)[...,None]*g; near+=nd.gaussian_filter(res,(sg,sg,0))*g; wt+=q # остаток плавно растекается наружу
d=nd.distance_transform_edt(m==0); A=A+near/np.maximum(wt,1e-6)*np.exp(-d/110)[...,None]; A[BX]=s2
A=nd.gaussian_filter(A,(.7,.7,0)); B=nd.gaussian_filter(B,(.8,.8,0))
N=NB; k=int(N*(1-SZ[0]/SZ[1])/2); n=N-2*k; a=np.array(Image.fromarray(A.clip(0,255).astype('u1')).resize((n,n),4)).astype('f4'); mm=np.zeros((N,N)); mm[k:N-k,k:N-k]=1; mm=nd.gaussian_filter(nd.binary_erosion(mm,iterations=4).astype('f4'),2)[...,None]; t=B.copy(); t[k:N-k,k:N-k]=a; B=B*(1-mm)+t*mm
import os; os.makedirs(pub+'/far',exist_ok=True); tot=0
for name,c,h,q in(('a',A,R[0],4),('b',B,R[4],8)):
    Image.fromarray(c.clip(0,255).astype('u1')).save(f'{pub}/far/{name}.webp',quality=82,method=6); h=np.round(nd.gaussian_filter(h,.6)/q).astype('i4'); p=h.copy(); p[1:,1:]=h[1:,1:]-h[:-1,1:]-h[1:,:-1]+h[:-1,:-1]; p[0,1:]=h[0,1:]-h[0,:-1]; p[1:,0]=h[1:,0]-h[:-1,0]
    u=np.where(p>=0,p*2,-p*2-1).astype('u2'); fn=f'{pub}/far/{name}.bin'; open(fn,'wb').write((u&255).astype('u1').tobytes()+(u>>8).astype('u1').tobytes()); x=pack(fn); y=os.path.getsize(f'{pub}/far/{name}.webp'); tot+=x+y; print(name,'рельеф',x//1000,'КБ, цвет',y//1000,'КБ',h.min()*q,h.max()*q)
Image.fromarray(np.concatenate([A[::2,::2],B],1).clip(0,255).astype('u1')).save(work+'/far.png'); print('всего',tot//1000,'КБ')
