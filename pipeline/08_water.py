"""Динамика воды для веба: уровень на сетке 90 м по кадрам + карта времени прихода 60 м + поле течения."""
import sys,os,json,time,subprocess,numpy as np
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from scipy import ndimage as nd
from concurrent.futures import ThreadPoolExecutor
work,pub=sys.argv[1:3]; run=work+'/f30'; t0=time.time(); D=30; B=3
m=json.load(open(work+'/g30.json')); ns,nc=m['ns'],m['nc']; M=json.load(open(run+'/meta.json')); times=np.array(M['times']); F=len(times)
NS,NC=ns//B,nc//B; cut=(slice(0,NC*B),slice(0,NS*B)); rd=lambda n,t='<f4',s=(nc,ns):np.fromfile(n,t).reshape(s)
bed=rd(f'{work}/g30_bed.bin'); body=rd(f'{work}/g30_body.bin'); ds=rd(f'{work}/g30_dams.bin'); mx=rd(run+'/max.bin',s=(nc,ns,4)); dr=rd(run+'/dir.bin',s=(nc,ns,2))
isdam=body>bed
def bedt(t):
    p=.5*(1-np.cos(np.pi*min(1,t/M['tf']))); zb=M['zStart']+(M['zEnd']-M['zStart'])*p; wb=M['wStart']+(M['wEnd']-M['wStart'])*p
    b=bed.copy(); b[isdam]=np.maximum(bed[isdam],np.minimum(body[isdam],zb+np.maximum(0,np.abs(ds[isdam]-M['s0'])-wb/2)/.7)); return b
blk=lambda a:a[cut].reshape(NC,B,NS,B).sum((1,3))
def frame(f):
    h=rd(f'{run}/h_{f:04d}.bin','<f2').astype('f4'); h[h<.05]=0; sh=blk(h); return np.where(sh>0,blk(h*(h+bedt(times[f])))/np.maximum(sh,1e-6),np.nan).astype('f4'),blk((h>.15).astype('f4')).sum()*0+float((h>.15).sum())*D*D/1e6
with ThreadPoolExecutor(6) as ex: R=list(ex.map(frame,range(F)))
W=np.stack([r[0] for r in R]); area=[round(float(r[1]),1) for r in R]; print('кадры',W.shape,round(time.time()-t0),'s')
# мелкие отрезанные лужи на дне водохранилища — артефакт рельефа, убираем
dj=int(m['res_i'])//B
def clean(f):
    a=np.isfinite(W[f,:,dj:]); l,k=nd.label(a,np.ones((3,3))); c=np.bincount(l.ravel()); W[f,:,dj:][a&(c[l]<160)]=np.nan
[clean(f) for f in range(F)]
wet=np.isfinite(W); core=wet.sum(0)>=1; dmax=mx[cut][...,0].reshape(NC,B,NS,B).max((1,3)); core&=dmax>.15
lab,k=nd.label(core,np.ones((3,3))); big=np.bincount(lab.ravel()); core&=big[lab]>12
Mk=nd.binary_dilation(core,np.ones((3,3)),iterations=2); n=int(Mk.sum()); print('ячеек',n,'из',NS*NC)
ker=nd.gaussian_filter(np.pad([[1.]],2),1.1).astype('f4')
def ext(f):
    w=wet[f]&core; a=np.where(w,W[f],0); u=nd.convolve(a,ker,mode='constant'); v=nd.convolve(w.astype('f4'),ker,mode='constant')
    return np.where(w,W[f],np.where(v>1e-6,u/np.maximum(v,1e-6),np.nan))[Mk]
with ThreadPoolExecutor(6) as ex: V=np.stack(list(ex.map(ext,range(F))))
# до прихода воды держим будущее значение, после ухода — последнее, чуть ниже
fin=np.isfinite(V); pk=np.nanmax(V,0); tp=np.nanargmax(np.where(fin,V,-1),0)
low=bed[cut].reshape(NC,B,NS,B).min((1,3))[Mk]-.6   # высохшая ячейка: уровень уходит под рельеф
nxt=np.full(n,np.nan,'f4'); seen=np.cumsum(fin,0)>0
for f in range(F-1,-1,-1):
    nxt=np.where(fin[f],V[f],nxt); V[f]=np.where(fin[f],V[f],np.where(seen[f],V[f],nxt))
for f in range(F): bad=~np.isfinite(V[f]); V[f][bad]=np.minimum(low,pk)[bad]
V=np.nan_to_num(V,nan=0); dm=nd.maximum_filter(dmax,5)[Mk]; stp=np.where(dm<4,.04,np.where(dm<12,.08,np.where(dm<35,.16,.32))).astype('f4')
q=np.round(V/stp).astype('i4'); print('кодирование',round(time.time()-t0),'s')
out=pub+'/water'; os.makedirs(out,exist_ok=True); CH=16
zig=lambda r:np.where(r>=0,r*2,-r*2-1).astype('<u2')
def dump(name,z): open(f'{out}/{name}','wb').write((z&255).astype('u1').tobytes()+(z>>8).astype('u1').tobytes()); return pack(f'{out}/{name}')
def chunk(c):
    a=q[c*CH:min(F,(c+1)*CH)]; r=np.empty_like(a); r[0]=np.diff(a[0],prepend=0); r[1:]=np.diff(a,axis=0); 
    e=r.copy(); e[1:,1:]-=r[1:,:-1]
    k=np.abs(e[1:]).sum()<np.abs(r[1:]).sum(); return dump(f'w{c}.bin',zig(e if k else r)),bool(k)
with ThreadPoolExecutor(6) as ex: S=list(ex.map(chunk,range((F+CH-1)//CH)))
print('вода, МБ',round(sum(s[0] for s in S)/1e6,2),[round(s[0]/1e3) for s in S])
def raw(name,a): a.tofile(f'{out}/{name}'); print(name,round(pack(f'{out}/{name}')/1e3),'КБ')
pq=np.round(np.maximum(pk,0)/.05).astype('i4'); pq=np.diff(pq,prepend=0); dump('peak.bin',zig(pq)); raw('tpeak.bin',np.round(times[tp]/600).astype('u1'))
raw('mask.bin',np.packbits(Mk.ravel(),bitorder='little')); raw('step.bin',(np.round(np.log2(stp/.04))).astype('u1'))
# время прихода, 60 м, минуты*10 -> u16
b2=lambda a:a[:nc//2*2,:ns//2*2].reshape(nc//2,2,ns//2,2); ar=mx[...,2].copy(); ok=(ar>=0)&(mx[...,0]>.15); c=b2(ok.astype('f4')).sum((1,3)); A=np.where(c>0,b2(np.where(ok,ar,0)).sum((1,3))/np.maximum(c,1),np.nan)
ix=nd.distance_transform_edt(~np.isfinite(A),return_distances=False,return_indices=True); A=A[ix[0],ix[1]]; A=nd.median_filter(A,3); A=nd.gaussian_filter(A,.7)
cc,ss=np.mgrid[0:nc//2,0:ns//2]; inside=Mk[np.minimum(cc*2//3,NC-1),np.minimum(ss*2//3,NS-1)]
a16=np.where(inside,np.clip(np.round(A/6),0,20000),65535).astype('<u2'); r=a16.astype('i4'); r=np.diff(r,axis=1,prepend=0)&0xffff; raw('arr.bin',np.concatenate([(r&255).astype('u1').ravel(),(r>>8).astype('u1').ravel()]))
# течение: направление, пропускная способность k=v/h^(2/3), вода до прорыва
dx,dy=blk(dr[...,0]),blk(dr[...,1]); dx,dy=nd.gaussian_filter(dx,1.2),nd.gaussian_filter(dy,1.2); l=np.hypot(dx,dy)+1e-9
hm=blk(mx[...,0]*(mx[...,0]>.1)); kk=blk(np.where(mx[...,0]>.1,mx[...,1]*mx[...,0]**(1/3.),0))/np.maximum(hm,1e-3); kk=nd.gaussian_filter(kk,1)
h0=rd(f'{run}/h_0000.bin','<f2'); lake=rd(f'{work}/g30_h0.bin')>0; iw=np.clip(blk((h0>.08).astype('f4'))/9*1.6,0,1); lk=nd.binary_dilation(blk(lake.astype('f4'))>0,np.ones((3,3)),iterations=2); iw=np.where(lk,1,nd.gaussian_filter(iw,.5))
rgba=np.stack([dx/l*.5+.5,dy/l*.5+.5,np.clip(kk/4,0,1),iw],0); raw('flow.bin',np.round(rgba*255).astype('u1'))
H=np.array(M['hydro']); Q=np.r_[0,np.maximum(0,-np.diff(H[:,2])*1e9/np.diff(H[:,0]))]
json.dump(dict(ns=NS,nc=NC,cell=D*B,ans=ns//2,anc=nc//2,acell=60,cells=n,chunk=CH,pred=[s[1] for s in S],bytes=[s[0] for s in S],times=[int(t) for t in times],Q=[int(v) for v in Q],V=[round(v,4) for v in H[:,2]],area=area,
 S0=S0,C0=C0,O=O.tolist(),ang=float(ang),breach={k:M[k] for k in('tf','zEnd','zStart','wEnd','wStart','s0')},dam=dict(a=DAM_A.tolist(),b=DAM_B.tolist(),crest=CREST,len=DAM_L),world=[X0,Y0,SIZE]),open(out+'.json','w'),separators=(',',':'))
np.savez_compressed(work+'/w90.npz',V=V.astype('f4')[::4],Mk=Mk); print(round(time.time()-t0),'s')
