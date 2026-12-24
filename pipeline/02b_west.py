"""Запад карты: Сырдарья ниже Чиназа и Чардаринское водохранилище. Рельеф 20 м, дно водохранилища восстановлено."""
import sys,glob,time,numpy as np,rasterio
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from rasterio.warp import reproject,Resampling; from rasterio.transform import from_origin
from scipy import ndimage as nd
raw,out=sys.argv[1:3]; t=time.time(); PAD=200; nx=WEST_N+PAD
S=[rasterio.open(f) for f in sorted(glob.glob(raw+'/*.tif')) if 'E067' in f or 'E068' in f]
px=S[0].transform.a; o=max(S,key=lambda r:r.bounds.top).transform; c0=min(r.transform.c for r in S); a=np.zeros((3*3600,2*3600),'f4')
for r in S: i,j=round((o.f-r.transform.f)/px),round((r.transform.c-c0)/px); a[i:i+r.height,j:j+r.width]=r.read(1)
tr=rasterio.Affine(px,0,c0+px/2,0,-px,o.f+px/2)  # та же привязка, что получилась у восточного квадрата в 01_dem
z=np.zeros((DEM_N,nx),'f4'); reproject(a,z,src_transform=tr,src_crs='EPSG:4326',dst_transform=from_origin(XW,Y1,DEM_D,DEM_D),dst_crs='EPSG:32642',resampling=Resampling.cubic)
old=np.load(out+'/dem20_raw.npy',mmap_mode='r')[:,:PAD]; d=np.abs(z[:,WEST_N:]-old); print('стык: p50 %.3f p99 %.3f макс %.2f м'%(np.median(d),np.percentile(d,99),d.max())); z[:,WEST_N:]=old
yy,xx=np.mgrid[0:DEM_N,0:nx]; X=XW+(xx+.5)*DEM_D; Y=Y1-(yy+.5)*DEM_D
# как в 02_terrain: на пологих местах снимаем дома и деревья; плотины водохранилища не трогаем
sm=nd.uniform_filter(z[::2,::2],15); gy,gx=np.gradient(sm,40); w=np.clip((0.07-np.hypot(gx,gy))/0.035,0,1); w=nd.zoom(w,2,order=1)
op=nd.gaussian_filter(nd.maximum_filter(nd.minimum_filter(z,7),7),1.6); g=z*(1-w)+np.minimum(op,z+.5)*w
flat=np.abs(z-LAKE2)<.3; flat[(X>470000)|(Y<4535000)|(Y>4570000)]=False; l,_=nd.label(flat); c=np.bincount(l.ravel()); c[0]=0; lake=nd.binary_fill_holes(l==c.argmax()); print('Чардара, км2',round(lake.sum()*4e-4,1))
near=nd.binary_dilation(lake,iterations=75)&(z>LAKE2+1.5)&~nd.binary_opening(z>LAKE2+1.5,np.ones((9,9))); near=nd.binary_dilation(near,iterations=2); g=np.where(near,z,g)
# дно: глубже к плотине и к середине, объём подобран по опубликованной кривой
dist=nd.distance_transform_edt(lake)*DEM_D/1000; far=np.hypot(X-DAM2[0],Y-DAM2[1])/1000
def bed(k): return np.where(lake,LAKE2-np.minimum(k*(1-np.exp(-dist/1.6))*np.clip(1.25-far/52,.18,1),21),g)
lo,hi=1.,40.
for _ in range(24):
    k=(lo+hi)/2; v=np.clip(LAKE2-bed(k),0,None)[lake].sum()*DEM_D**2/1e9
    lo,hi=(k,hi) if v<VOL2 else (lo,k)
b=nd.gaussian_filter(bed(k),1.2); g=np.where(lake,np.minimum(b,LAKE2-.3),g); print('объём, км3',round(v,3),'макс глубина',round(float(LAKE2-g[lake].min()),1))
np.save(out+'/west20.npy',g[:,:WEST_N].astype('f4')); np.save(out+'/west_raw.npy',z[:,:WEST_N]); np.save(out+'/lake2.npy',lake[:,:WEST_N]); print(round(time.time()-t),'с')
