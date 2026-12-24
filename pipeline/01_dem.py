"""Copernicus GLO-30 -> 20 м в UTM, 8192x8192 (строка 0 = север)."""
import sys,glob,numpy as np,rasterio,time
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from concurrent.futures import ThreadPoolExecutor
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_origin
from rasterio.merge import merge
raw,out=sys.argv[1:3]; t=time.time()
fs=[rasterio.open(f) for f in sorted(glob.glob(raw+'/*.tif'))]
m,tr=merge(fs,bounds=(68.5,40.55,70.7,42.25))
def strip(k):
    n=DEM_N//8; o=np.zeros((n,DEM_N),np.float32)
    reproject(m[0],o,src_transform=tr,src_crs='EPSG:4326',dst_transform=from_origin(X0,Y1-k*n*DEM_D,DEM_D,DEM_D),dst_crs='EPSG:32642',resampling=Resampling.cubic)
    return o
with ThreadPoolExecutor(6) as ex: d=np.concatenate(list(ex.map(strip,range(8))))
np.save(out+'/dem20_raw.npy',d); print(d.shape,d.min(),d.max(),round(time.time()-t,1),'s')
