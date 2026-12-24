"""Мозаика Sentinel-2 (04.07.2025, 10 м) -> пирамида WebP-тайлов 512 px, уровни 0..5."""
import sys,os,numpy as np,rasterio,time
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from rasterio.windows import from_bounds
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
raw,work=sys.argv[1:3]; t=time.time(); N=IMG_N; NW=N//2; img=np.zeros((N,NW+N,3),np.uint8); filled=np.zeros((N,NW+N),bool)
gain={}
def put(nm):
    with rasterio.open(f'{raw}/{nm}.tif') as r:
        b=r.bounds; x0,x1,y0,y1=max(b.left,XW),min(b.right,X1),max(b.bottom,Y0),min(b.top,Y1)
        return nm,x0,y1,r.read(window=from_bounds(x0,y0,x1,y1,r.transform)).transpose(1,2,0)
with ThreadPoolExecutor(6) as ex: parts=list(ex.map(put,['WL','WM','XL','XM','VL','VM']))
ref=None
for nm,x0,y1,a in parts:
    j,i=int(round((x0-XW)/10)),int(round((Y1-y1)/10)); s=(slice(i,i+a.shape[0]),slice(j,j+a.shape[1])); ok=a.max(-1)>0
    both=ok&filled[s]; both[:,:max(0,NW-j)]=False  # цвет сверяем в пределах восточного квадрата
    if both.sum()>5e4 and nm[0]=='V':  # соседний спутник: выравниваем цвет по перекрытию
        g=img[s][both][::50].mean(0)/a[both][::50].mean(0); print(nm,'цвет',g.round(3)); a=np.clip(a*g,0,255).astype('u1')
    new=ok&~filled[s]; img[s][new]=a[new]; filled[s]|=ok
k=int(round((399960-XW)/10)); img[:,:k]=img[:,k:k+1]  # западнее снимков нет, там уже грубая земля
print('покрытие',filled[:,k:].mean(),round(time.time()-t),'s'); np.save(work+'/img10.npy',img[:,NW:]); np.save(work+'/imgw.npy',img[:,:NW])
