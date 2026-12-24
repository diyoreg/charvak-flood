"""ESA WorldCover 2021 -> класс поверхности на сетке снимка 10 м."""
import sys,numpy as np,rasterio
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from rasterio.warp import reproject,Resampling; from rasterio.transform import from_origin; from concurrent.futures import ThreadPoolExecutor
raw,work=sys.argv[1:3]; NX=IMG_N*3//2; o=np.zeros((IMG_N,NX),np.uint8)
def strip(k):
    n=IMG_N//8; a=np.zeros((n,NX),np.uint8)
    for t in('N39E066','N39E069','N42E066','N42E069'):
        with rasterio.open(f'{raw}/lc/{t}.tif') as r: b=np.zeros_like(a); reproject(rasterio.band(r,1),b,dst_transform=from_origin(XW,Y1-k*n*10,10,10),dst_crs='EPSG:32642',resampling=Resampling.nearest); a=np.maximum(a,b)
    o[k*n:(k+1)*n]=a
with ThreadPoolExecutor(6) as ex: list(ex.map(strip,range(8)))
np.save(work+'/lc10.npy',o[:,IMG_N//2:]); np.save(work+'/lcw.npy',o[:,:IMG_N//2]); print({int(k):int(c) for k,c in zip(*np.unique(o,return_counts=True))})
