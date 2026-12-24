"""Рельеф без плотины и воды: чистка застройки на равнине, восстановленное дно водохранилища."""
import sys,time,numpy as np
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from scipy import ndimage as nd
from skimage.graph import route_through_array
out=sys.argv[1]; t=time.time()
z=np.load(out+'/dem20_raw.npy')
# 1. DSM -> рельеф: морфологическое открытие снимает дома и деревья, только на пологих местах
sm=nd.uniform_filter(z[::2,::2],15); gy,gx=np.gradient(sm,40); sl=np.hypot(gx,gy)
w=np.clip((0.07-sl)/0.035,0,1); w=nd.zoom(w,2,order=1)
op=nd.gaussian_filter(nd.minimum_filter(z,7),0.0); op=nd.maximum_filter(op,7); op=nd.gaussian_filter(op,1.6)
g=z*(1-w)+np.minimum(op,z+0.5)*w
# 2. окно водохранилища
wx0,wy1,n=577000.0,4625000.0,1300
j0,i0=int((wx0-X0)/20),int((Y1-wy1)/20); Z=z[i0:i0+n,j0:j0+n].copy(); G=g[i0:i0+n,j0:j0+n]
xx,yy=np.meshgrid(wx0+(np.arange(n)+.5)*20,wy1-(np.arange(n)+.5)*20)
lab,_=nd.label(np.abs(Z-875)<0.35); ids=np.bincount(lab.ravel())[1:]; lake=lab==(1+ids.argmax())
lake=nd.binary_closing(lake,iterations=2)|lake
s,u=dam_uv(xx,yy)
dam=(s>-20)&(s<DAM_L+20)&(np.abs(u)<330)&(np.abs(Z-dam_body(u))<9)&(u>-40)
dam=nd.binary_opening(nd.binary_closing(dam,iterations=2),iterations=1)
gap=(s>0)&(s<DAM_L)&(u<=30)&(u>-60)&(Z<900)
mask=lake|dam|gap
print('lake km2',lake.sum()*4e-4,'dam cells',dam.sum())
dist,ind=nd.distance_transform_edt(~mask==0,return_indices=True)
rim=Z.copy(); zs=rim[ind[0],ind[1]]
zs=np.where(mask,zs,Z)
rc=lambda x,y:(int((wy1-y)/20),int((x-wx0)/20))
toe=rc(580420,4608985); start=rc(580900,4608950)
cost=np.where(mask,1/(0.4+dist)**1.3,50.)
lakey=np.argwhere(lake); 
north=tuple(lakey[np.argmin(lakey[:,0])]); south=tuple(lakey[np.argmax(lakey[:,0])]); east_i=lakey[(lakey[:,0]>rc(0,4609500)[0])]; east=tuple(east_i[np.argmax(east_i[:,1])])
tz=np.full((n,n),np.nan); zdam=747.0
for end in (north,south,east):
    p,_=route_through_array(cost,toe,end,fully_connected=True,geometric=True); p=np.array(p)
    L=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]*20
    f=L/L[-1]; prof=zdam-3+(875-zdam+3)*(0.86*f+0.14*f**3)
    for (i,j),v in zip(p,prof):
        if np.isnan(tz[i,j]) or v<tz[i,j]: tz[i,j]=v
    print('thalweg km',round(L[-1]/1000,1),end)
th=~np.isnan(tz); dt,it=nd.distance_transform_edt(~th,return_indices=True); zt=nd.gaussian_filter(tz[it[0],it[1]],3)
r=dist/(dist+np.maximum(dt-3.0,0)+1e-6)      # 0 у берега, 1 на русле (пойма ~120 м)
rng=np.random.default_rng(3); noise=sum(nd.gaussian_filter(rng.standard_normal((n,n)),q)*q*a for q,a in((3,2.2),(8,3.4),(20,5)))
def bed(p):
    b=zs-(zs-np.minimum(zt,zs))*r**p
    return np.where(mask,b,Z)
def vol(b,l): return np.clip(l-b,0,None)[lakeZ].sum()*400/1e9
flood=nd.binary_dilation(lake,iterations=60)&(u<0)&(Z<896); lab,_=nd.label(flood|lake); lakeZ=lab==lab[start]
lo,hi=0.3,4.0
for _ in range(30):
    p=(lo+hi)/2
    if vol(bed(p),NPU)>2.006: lo=p
    else: hi=p
b=bed(p); print('shape exponent',round(p,3),'V(890)',round(vol(b,890),3),'V(875)',round(vol(b,875),3),'V(840)',round(vol(b,840),3),'area890',round((lakeZ&(b<890)).sum()*4e-4,1))
amp=np.clip((zs-b)/40,0,1)*np.clip(dist/6,0,1); b2=np.where(mask,b+noise*amp*1.0,b); b2=np.where(mask,nd.gaussian_filter(b2,1.2),b2)
print('V after detail',round(vol(b2,890),3),'min bed',round(float(b2[mask].min()),1))
G2=np.where(nd.binary_dilation(mask,iterations=2),b2,G); g[i0:i0+n,j0:j0+n]=G2
np.save(out+'/ground20.npy',g.astype('f4')); np.savez_compressed(out+'/lake.npz',mask=mask,lake=lake,i0=i0,j0=j0,level_mask=lakeZ&(b2<NPU))
from PIL import Image
gy,gx=np.gradient(G2,20); sh=np.clip(.6+.7*(-gx+gy),0,1); col=np.clip((G2-740)/260,0,1)
Image.fromarray(np.clip(np.stack([sh*(90+165*col),sh*(110+100*col),sh*(160-60*col)],-1),0,255).astype('u1')).save(out+'/bed.png')
print(round(time.time()-t,1),'s')
