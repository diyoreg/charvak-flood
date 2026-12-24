"""Расчётная сетка: повёрнутый прямоугольник, шаг D м. Пишет bed/manning/init в бинарники."""
import sys,json,time,numpy as np,rasterio
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from scipy import ndimage as nd
from rasterio.vrt import WarpedVRT
from pyproj import Transformer
out,raw,D=sys.argv[1],sys.argv[2],float(sys.argv[3]); t=time.time()
ns,nc=int(round((S1-S0)/D/32))*32,int(round((C1-C0)/D/32))*32
s,c=np.meshgrid(S0+(np.arange(ns)+.5)*D,C0+(np.arange(nc)+.5)*D); x,y=sc2xy(s,c)
g=ground(out,True); wet=river(out,len(g))
flt=lambda a:a if D<=25 else nd.uniform_filter(a,max(1,int(round(D/20)))) if D>50 else nd.gaussian_filter(a,0.55)
g=flt(g)
def samp(a,x,y,o=1,cv=np.nan): return nd.map_coordinates(a,[(Y1-y)/20-.5,(x-XW)/20-.5],order=o,mode='constant',cval=cv,output=np.float32)
b=samp(g,x,y); out_of=np.isnan(b); b[out_of]=9999
# шероховатость Маннинга по ESA WorldCover
n=np.full(b.shape,0.045,np.float32); lon,lat=Transformer.from_crs(32642,4326,always_xy=True).transform(x,y)
tab={10:.09,20:.06,30:.04,40:.045,50:.085,60:.032,70:.03,80:.03,90:.06,100:.04}
lut=np.full(256,.045,np.float32)
for k,v in tab.items(): lut[k]=v
for nm,lo0,la0 in(('N39E066',66,39),('N39E069',69,39),('N42E066',66,42),('N42E069',69,42)):
    m=(lon>=lo0)&(lon<lo0+3)&(lat>=la0)&(lat<la0+3)
    if not m.any(): continue
    with rasterio.open(f'{raw}/lc/{nm}.tif') as r:
        c0=max(0,int((lon[m].min()-lo0)*12000)-2); c1=min(36000,int((lon[m].max()-lo0)*12000)+3); r0=max(0,int((la0+3-lat[m].max())*12000)-2); r1=min(36000,int((la0+3-lat[m].min())*12000)+3)
        a=r.read(1,window=((r0,r1),(c0,c1)))
    n[m]=lut[a[np.clip(((la0+3-lat[m])*12000).astype(int)-r0,0,a.shape[0]-1),np.clip(((lon[m]-lo0)*12000).astype(int)-c0,0,a.shape[1]-1)]]
n=nd.uniform_filter(n,3)
# начальный уровень водохранилища
L=np.load(out+'/lake.npz'); full=np.zeros((DEM_N+SOUTH_N,WEST_N+DEM_N),np.uint8); lm=nd.binary_dilation(L['level_mask'],iterations=2); full[L['i0']:L['i0']+1300,WEST_N+L['j0']:WEST_N+L['j0']+1300]=lm
inl=samp(full.astype('f4'),x,y,0,0)>.5; ds,du=dam_uv(x,y)
body=np.where((ds>-40)&(ds<DAM_L+40)&(np.abs(du)<340),dam_body(du),-1e3).astype('f4')
bd=np.maximum(b,body); h=np.where(inl&(du<6)&(bd<NPU),NPU-bd,0).astype('f4')
full[:]=0; full[:DEM_N,:WEST_N]=nd.binary_dilation(np.load(out+'/lake2.npy'),iterations=2); in2=(samp(full.astype('f4'),x,y,0,0)>.5)&(b<LAKE2); h1=np.where(in2,LAKE2-b,samp(flt(wet),x,y,1,0)).astype('f4'); h1[h1<.02]=0
print('grid',ns,nc,'V0 km3',round(h.sum()*D*D/1e9,3),'Чардара',round(h1.sum()*D*D/1e9,3),'n mean',round(float(n.mean()),3))
for k,a in(('bed',b),('body',body),('dams',ds.astype('f4')),('mann',n),('h0',h),('h1',h1)): a.astype('<f4').tofile(f'{out}/g{int(D)}_{k}.bin')
def cell(x,y): S,C=xy2sc(x,y); return int((S-S0)/D),int((C-C0)/D)
json.dump(dict(ns=ns,nc=nc,D=D,ang=float(ang)),open(f'{out}/g{int(D)}.json','w')); print(round(time.time()-t,1),'s')
