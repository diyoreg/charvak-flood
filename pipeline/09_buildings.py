"""Здания (Overture: OSM + ML-контуры) в тайлы 2,56 км. Для каждого — высота, отметка земли и время разрушения (h*v > порога)."""
import sys,os,json,time,subprocess,numpy as np,duckdb,shapely
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from pyproj import Transformer; from scipy import ndimage as nd; from concurrent.futures import ThreadPoolExecutor
raw,work,pub=sys.argv[1:4]; t0=time.time(); say=lambda *a:print(*a,round(time.time()-t0),'s')
m=json.load(open(work+'/g30.json')); ns,nc=m['ns'],m['nc']; mx=np.fromfile(work+'/f30/max.bin','<f4').reshape(nc,ns,4)
wet=nd.binary_dilation(mx[::4,::4,0]>.2,np.ones((3,3)),iterations=10)
T=Transformer.from_crs(4326,32642,always_xy=True); tb=duckdb.connect().execute(f"select geometry,height,num_floors,class from '{raw}/ovt/bld.parquet' union all select geometry,height,num_floors,class from '{raw}/ovt/bld_w.parquet' where id not in (select id from '{raw}/ovt/bld.parquet')").fetch_arrow_table()
g=shapely.from_wkb(tb['geometry'].to_numpy(zero_copy_only=False)); c=shapely.centroid(g); x,y=T.transform(shapely.get_x(c),shapely.get_y(c)); s,k=xy2sc(x,y); i,j=((s-S0)/120).astype(int),((k-C0)/120).astype(int)
ok=(i>=0)&(j>=0)&(i<wet.shape[1])&(j<wet.shape[0]); ok[ok]=wet[j[ok],i[ok]]; ok&=y>Y0; g=g[ok]; x,y,s,k=x[ok],y[ok],s[ok],k[ok]; say('в зоне',ok.sum())
hh=tb['height'].to_numpy(zero_copy_only=False)[ok].astype('f8'); fl=tb['num_floors'].to_numpy(zero_copy_only=False)[ok].astype('f8'); cl=np.array(tb['class'].to_pylist(),dtype=object)[ok]
g=shapely.get_parts(g[:]) if False else g
g=shapely.transform(g,lambda p:np.stack(T.transform(p[:,0],p[:,1]),1)); area=shapely.area(g); rect=shapely.minimum_rotated_rectangle(g) if hasattr(shapely,'minimum_rotated_rectangle') else shapely.oriented_envelope(g)
simp=shapely.simplify(g,1.6); big=(area>420)&(shapely.get_type_id(simp)==3); poly=np.where(big,simp,rect); poly=np.where(shapely.get_type_id(poly)==3,poly,shapely.envelope(g)); say('геометрия')
rng=np.random.default_rng(1); r=rng.random(len(g)); rc=shapely.get_coordinates(rect[shapely.get_type_id(rect)==3])
per=shapely.length(rect); w=(per/2-np.sqrt(np.maximum(0,per**2/4-4*shapely.area(rect))))/2; el=np.where(w>0,shapely.area(rect)/np.maximum(w,1)**2,1)
H=np.where(area<60,2.6+r*.8,np.where(area<260,3.6+r*2.8,np.where(area<700,5+r*4,7+r*4))); apt=(cl=='apartments')|((area>450)&(area<2600)&(el>3)&(w>9)&(w<17)); H=np.where(apt,np.where(r<.55,13.5,27.),H); H=np.where(cl=='greenhouse',4,H)
H=np.where(np.isfinite(fl)&(fl>0),fl*3.1+.6,H); H=np.where(np.isfinite(hh)&(hh>1.5),hh,H); H=np.clip(H,2.2,127)
# В посёлках контуров мало: достраиваем типовые дома по карте застройки (WorldCover, класс 50), направление улиц — из снимка
nreal=len(x); new=[]
for lx,fl_,fi in((X0,'lc10','img10'),(XW,'lcw','imgw')):
  lc=np.load(f'{work}/{fl_}.npy',mmap_mode='r'); im=np.load(f'{work}/{fi}.npy',mmap_mode='r'); NX=lc.shape[1]; occ=np.zeros((IMG_N,NX),bool); q=(x>=lx)&(x<lx+NX*10); occ[((Y1-y[q])/10).astype(int),((x[q]-lx)/10).astype(int)]=True
  jj,ii=np.nonzero(wet); X_,Y_=sc2xy(S0+(ii+.5)*120.,C0+(jj+.5)*120.); q=(X_>=lx)&(X_<lx+NX*10)&(Y_>Y0); X_,Y_=X_[q],Y_[q]; zone=np.zeros((IMG_N//16,NX//16),bool); zone[((Y1-Y_)/160).astype(int).clip(0,IMG_N//16-1),((X_-lx)/160).astype(int).clip(0,NX//16-1)]=True; zone=np.repeat(np.repeat(nd.binary_dilation(zone),16,0),16,1)
  free=(np.asarray(lc)==50)&zone&~nd.binary_dilation(occ,np.ones((3,3)),iterations=3)
  gray=np.asarray(im).astype('f4').mean(-1); gX=nd.gaussian_filter(gray,1,order=(0,1)); gY=nd.gaussian_filter(gray,1,order=(1,0)); m2=gX*gX+gY*gY; a4=np.arctan2(gY,gX)*4; an=np.arctan2(nd.uniform_filter(m2*np.sin(a4),31),nd.uniform_filter(m2*np.cos(a4),31))/4
  loc=nd.uniform_filter(gray,9); f2=free[::2,::2]; qy,qx=np.nonzero(f2); rr=np.random.default_rng(9); py=qy*2+rr.integers(0,2,len(qy)); px=qx*2+rr.integers(0,2,len(qx)); keep=(gray[py,px]>loc[py,px]-6)&(rr.random(len(px))<.62); py,px=py[keep],px[keep]; n2=len(px)
  x2=lx+(px+.2+.6*rr.random(n2))*10; y2=Y1-(py+.2+.6*rr.random(n2))*10; th=-an[py,px]+np.where(rr.random(n2)<.5,np.pi/2,0); wd,ln=3.6+rr.random(n2)*1.9,4.8+rr.random(n2)*3.4; c_,s_=np.cos(th),np.sin(th)
  new.append((x2,y2,c_,s_,wd,ln,rr.random(n2)))
x2,y2,c_,s_,wd,ln,r2=[np.concatenate(v) for v in zip(*new)]; n2=len(x2)
P2=np.stack([np.stack([x2+u*ln*c_-v*wd*s_,y2+u*ln*s_+v*wd*c_],-1) for u,v in((-1,-1),(1,-1),(1,1),(-1,1),(-1,-1))],1); poly2=shapely.polygons(P2)
poly,rect=np.r_[poly,poly2],np.r_[rect,poly2]; x,y=np.r_[x,x2],np.r_[y,y2]; s2,k2=xy2sc(x2,y2); s,k=np.r_[s,s2],np.r_[k,k2]; area=np.r_[area,4*wd*ln]; H=np.r_[H,3.3+r2*2.9]; say('достроено',n2)
Z=nd.map_coordinates(ground(work),[(Y1-y)/20-.5,(x-XW)/20-.5],order=1,mode='nearest')
a=mx[np.clip(((k-C0)/30).astype(int),0,nc-1),np.clip(((s-S0)/30).astype(int),0,ns-1)]; hv=a[:,0]*a[:,1]; lim=np.where(H>12,30.,np.where(area>400,14.,6.)); 
# разрушение — между приходом воды и пиком, чем сильнее поток, тем раньше
f=np.clip(lim/np.maximum(hv,1e-3),0,1); col=np.where((hv>lim)&(a[:,2]>=0),(a[:,2]+(a[:,3]-a[:,2])*f)/10,65535); say('разрушается',int((col<65535).sum()),'задето водой',int(((a[:,2]>=0)&(a[:,0]>.3)).sum()))
np.savez_compressed(work+'/bld_stat.npz',x=x[:nreal],y=y[:nreal],a=a[:nreal],col=col[:nreal],area=area[:nreal])
TS=2560.; tx,ty=((x-XW)/TS).astype(int),((Y1-y)/TS).astype(int); key=ty*128+tx; order=np.argsort(key,kind='stable'); uk,st=np.unique(key[order],return_index=True); st=np.r_[st,len(order)]
os.makedirs(pub+'/bld',exist_ok=True)
def one(q):
    ids=order[st[q]:st[q+1]]; ky=uk[q]; ox,oy=XW+(ky%128)*TS,Y1-(ky//128)*TS; cx,cy,zb,ht,nv,cs,vs=[],[],[],[],[],[],[]
    ids=ids[area[ids]>18]; z0=float(np.floor(Z[ids].min())) if len(ids) else 0
    for b in ids:
        p=shapely.get_coordinates(shapely.get_exterior_ring(poly[b]))[:-1]
        if len(p)<3: continue
        if len(p)>20: p=shapely.get_coordinates(shapely.get_exterior_ring(rect[b]))[:-1]
        if np.sum(p[:,0]*np.roll(p[:,1],-1)-np.roll(p[:,0],-1)*p[:,1])<0: p=p[::-1]
        d=np.round((p-[x[b],y[b]])*10); 
        if np.abs(d).max()>8000: continue
        cx.append((x[b]-ox)*20);cy.append((oy-y[b])*20);zb.append((Z[b]-z0)*10);ht.append(H[b]*2);nv.append(len(p));cs.append(col[b]);vs.append(d)
    n=len(cx)
    if not n: return 0,0
    u=lambda v,lo=0,hi=65535:np.clip(np.round(v),lo,hi).astype('<u2'); V=np.concatenate(vs).astype('<i2')
    fn=f'{pub}/bld/{ky%128-32}_{ky//128}.bin'; open(fn,'wb').write(np.array([n,len(V)],'<u4').tobytes()+np.array([z0],'<f4').tobytes()+u(cx).tobytes()+u(cy).tobytes()+u(zb).tobytes()+u(cs).tobytes()+V.T.tobytes()+u(ht,0,255).astype('u1').tobytes()+np.array(nv,'u1').tobytes())
    return n,pack(fn)
with ThreadPoolExecutor(6) as ex: R=list(ex.map(one,range(len(uk))))
json.dump([int(k) for k,r in zip(uk,R) if r[0]],open(pub+'/bld.json','w')); say('тайлов',len(uk),'зданий',sum(r[0] for r in R),'МБ',round(sum(r[1] for r in R)/1e6,1),'макс в тайле',max(r[0] for r in R))
