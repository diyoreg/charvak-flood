"""Русло Сырдарьи: в GLO-30 вместо дна — поверхность воды, поэтому врезаем русло и заполняем его рекой.
Заодно рельеф ещё на 41 км южнее карты: он нужен только расчёту, чтобы подпор вверх по реке не упирался в край."""
import sys,glob,time,numpy as np,rasterio
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from rasterio.warp import reproject,Resampling; from rasterio.transform import from_origin,Affine
from scipy import ndimage as nd; from skimage.graph import route_through_array
raw,out=sys.argv[1:3]; t=time.time(); NX=WEST_N+DEM_N; NY=DEM_N+SOUTH_N
def warp(src,y,n,how,tp):
    o=np.zeros((n,NX),tp)
    for f in src:
        with rasterio.open(f) as r: a=r.read(1); q=r.transform; b=np.zeros_like(o); reproject(a,b,src_transform=Affine(q.a,0,q.c+q.a/2,0,q.e,q.f-q.e/2),src_crs='EPSG:4326',dst_transform=from_origin(XW,y,DEM_D,DEM_D),dst_crs='EPSG:32642',resampling=how); o=np.maximum(o,b)
    return o
PAD=100; z=warp(sorted(glob.glob(raw+'/dem/*N40*.tif')),Y0+PAD*DEM_D,SOUTH_N+PAD,Resampling.cubic,'f4')
sm=nd.uniform_filter(z[::2,::2],15); gy,gx=np.gradient(sm,40); w=nd.zoom(np.clip((0.07-np.hypot(gx,gy))/0.035,0,1),2,order=1)
op=nd.gaussian_filter(nd.maximum_filter(nd.minimum_filter(z,7),7),1.6); g=z*(1-w)+np.minimum(op,z+.5)*w; g[z<=0]=9999; np.save(out+'/south20.npy',g[PAD:].astype('f4'))
# водная маска Copernicus WBM: 2 — озёра, 3 — реки. Главное русло — кратчайший путь по воде от юга до Чардары
m=warp(sorted(glob.glob(raw+'/wbm/*.tif')),Y1,NY,Resampling.nearest,'u1'); river=nd.binary_closing(m==3,np.ones((3,3)),iterations=2); river[:int((Y1-4552500)/20)]=False
dist=nd.distance_transform_edt(river); jj,ii=np.nonzero(river[-60:-20,int((508000-XW)/20):int((516000-XW)/20)]); b=np.argmax(dist[NY-60:NY-20,int((508000-XW)/20):int((516000-XW)/20)][jj,ii]); a=(NY-60+jj[b],int((508000-XW)/20)+ii[b])
top=np.argwhere(river&(np.arange(NX)<int((455000-XW)/20))); e=tuple(top[np.argmax(dist[top[:,0],top[:,1]])])
i0,i1,j0,j1=e[0]-60,NY,int((448000-XW)/20),int((520000-XW)/20); cost=np.where(river,1/(.3+dist)**1.5,400.)[i0:i1,j0:j1]
p,_=route_through_array(cost,(a[0]-i0,a[1]-j0),(e[0]-i0,e[1]-j0),fully_connected=True,geometric=True); p=np.array(p); L=np.hypot(*np.diff(p,axis=0).T).sum()*.02
line=np.zeros((i1-i0,j1-j0),bool); line[p[:,0],p[:,1]]=True; wide=np.median(dist[i0:i1,j0:j1][p[:,0],p[:,1]])*40; r=dist[i0:i1,j0:j1]; keep=river[i0:i1,j0:j1]&(nd.distance_transform_edt(~line)<14)
d=np.where(keep,RIVER*(1-np.exp(-r/1.5)),0); d=nd.gaussian_filter(d,.7); print('русло км',round(L),'ширина м',round(wide),'площадь км2',round(keep.sum()*4e-4,1),'глубина ср.',round(float(d[keep].mean()),2),'начало',XW+a[1]*20,Y1-a[0]*20,'устье',XW+e[1]*20,Y1-e[0]*20)
np.savez_compressed(out+'/river.npz',d=d.astype('f4'),i0=i0,j0=j0,p=p); print(round(time.time()-t),'с')
