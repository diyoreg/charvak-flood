"""Населённые пункты: приход волны, глубина, скорость в радиусе застройки."""
import sys,json,numpy as np,duckdb,shapely
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from pyproj import Transformer
raw,work=sys.argv[1:3]; T=Transformer.from_crs(4326,32642,always_xy=True)
m=json.load(open(work+'/g30.json')); ns,nc=m['ns'],m['nc']; mx=np.fromfile(work+'/f30/max.bin','<f4').reshape(nc,ns,4)
b=np.load(work+'/bld_stat.npz')
R=duckdb.connect().execute(f"select name,map_extract(common,'ru')[1],class,subtype,population,geometry from '{raw}/ovt/div.parquet' where subtype in('locality','neighborhood','macrohood')").fetchall()
out=[]
for n,ru,cl,st,pop,g in R:
    p=shapely.from_wkb(bytes(g)); x,y=T.transform(p.x,p.y); s,c=xy2sc(x,y); i,j=int((s-S0)/30),int((c-C0)/30); rad=2200 if cl in('city','town') else 1000; r=rad//30
    if not(r<i<ns-r and r<j<nc-r): continue
    d=np.hypot(b['x']-x,b['y']-y)<rad; a=b['a'][d]; h=(a[:,2]>=0)&(a[:,0]>.3)
    if d.sum()<30 or h.sum()<15: continue
    q=a[h]; out.append((np.percentile(q[:,2],3)/3600,ru or n,cl or st,pop,round(x),round(y),int(d.sum()),round(h.mean()*100),round(float(np.percentile(q[:,0],90)),1),round(float(np.percentile(q[:,1],90)),1)))
out.sort()
for o in out:
    if o[2] in('city','town') or (o[3] or 0)>4000 or o[6]>1500: print('%.2f'%o[0],*o[1:])
# путь фронта: по каждому поперечнику долины — ячейка с самым ранним приходом
ar=mx[...,2]; ok=(ar>0)&(mx[...,0]>1.0); s0,_=xy2sc(580500,4608985); path=[]; step=17
from scipy import ndimage as nd
prev=None
for i in range(int((s0-S0)/30),int((1500-S0)/30),-step):
    col=np.where(ok[:,i-8:i+9],ar[:,i-8:i+9],1e9); 
    if col.min()>1e8: continue
    t=np.percentile(col[col<1e8],1); j=np.nonzero((col<=t+240).any(1))[0]; cj=np.median(j)
    path.append((S0+i*30,C0+cj*30,t))
A=np.array(path); A[:,1]=nd.gaussian_filter1d(nd.median_filter(A[:,1],9,mode='nearest'),3,mode='nearest'); A[:,2]=np.maximum.accumulate(nd.gaussian_filter1d(A[:,2],1.5,mode='nearest'))
X,Y=sc2xy(A[:,0],A[:,1]); 
json.dump([[round(float(x)),round(float(y)),int(t)] for x,y,t in zip(X,Y,A[:,2])],open(sys.argv[3]+'/front.json','w'),separators=(',',':'))
print('фронт',len(A),[(round(float(t)/3600,2),round((s0-s)/1000)) for s,c,t in A[::24]])
