"""Динамика воды для веба: уровень на сетке 90 м по кадрам + карта времени прихода 60 м + поле течения.
Залитая область похожа на букву Г, поэтому в текстуру она ложится двумя блоками: А — долина Чирчика, Б — Сырдарья и Чардара (повёрнут на 90°)."""
import sys,os,json,time,subprocess,numpy as np
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from scipy import ndimage as nd
from concurrent.futures import ThreadPoolExecutor
work,pub=sys.argv[1:3]; run=work+'/f30'; t0=time.time(); D=30; B=3
m=json.load(open(work+'/g30.json')); ns,nc=m['ns'],m['nc']; M=json.load(open(run+'/meta.json')); times=np.array(M['times']); F=len(times)
J0=1308; C0=C0+J0*D; nc1=(nc-J0)//6*6; NS,NC=ns//B,nc1//B  # строки южнее карты вебу не нужны
rd=lambda n,t='<f4',s=(nc,ns):np.memmap(n,t,'r',shape=s)[J0:J0+nc1]; cut=(slice(None),slice(0,NS*B))
cc,ss=np.mgrid[0:NC,0:NS]; onmap=(sc2xy(S0+(ss+.5)*D*B,C0+(cc+.5)*D*B)[1]>Y0); rep=lambda a,k:np.repeat(np.repeat(a,k,0),k,1)
bed=rd(f'{work}/g30_bed.bin'); body=rd(f'{work}/g30_body.bin'); ds=rd(f'{work}/g30_dams.bin'); mx=np.array(rd(run+'/max.bin',s=(nc,ns,4))); dr=rd(run+'/dir.bin',s=(nc,ns,2)); bed,body,ds=map(np.array,(bed,body,ds)); mx[~rep(onmap,B)]=[0,0,-1,0]
isdam=body>bed
def bedt(t):
    p=.5*(1-np.cos(np.pi*min(1,t/M['tf']))); zb=M['zStart']+(M['zEnd']-M['zStart'])*p; wb=M['wStart']+(M['wEnd']-M['wStart'])*p
    b=bed.copy(); b[isdam]=np.maximum(bed[isdam],np.minimum(body[isdam],zb+np.maximum(0,np.abs(ds[isdam]-M['s0'])-wb/2)/.7)); return b
off=~rep(onmap,B); blk=lambda a:a[cut].reshape(NC,B,NS,B).sum((1,3))
def frame(f):
    h=rd(f'{run}/h_{f:04d}.bin','<f2').astype('f4'); h[(h<.05)|off]=0; sh=blk(h); return np.where(sh>0,blk(h*(h+bedt(times[f])))/np.maximum(sh,1e-6),np.nan).astype('f4'),blk((h>.15).astype('f4')).sum()*0+float((h>.15).sum())*D*D/1e6
with ThreadPoolExecutor(6) as ex: R=list(ex.map(frame,range(F)))
W=np.stack([r[0] for r in R]); area=[round(float(r[1]),1) for r in R]; print('кадры',W.shape,round(time.time()-t0),'s')
# мелкие отрезанные лужи на дне водохранилища — артефакт рельефа, убираем
dj=int(m['res_i'])//B
def clean(f):
    a=np.isfinite(W[f,:,dj:]); l,k=nd.label(a,np.ones((3,3))); c=np.bincount(l.ravel()); W[f,:,dj:][a&(c[l]<160)]=np.nan
[clean(f) for f in range(F)]
# Сырдарья и Чардара есть и до прорыва: у берега, пока он сухой, держим уровень соседней воды этого же кадра
h1=np.array(rd(f'{work}/g30_h1.bin')); old=blk((h1>.1).astype('f4'))>4; lk2=nd.binary_opening(old,np.ones((9,9))); lk2=nd.binary_dilation(lk2,iterations=6)&old
near2=nd.binary_dilation(old,iterations=2)|nd.binary_dilation(lk2,iterations=8); w0=np.isfinite(W[0])&nd.binary_dilation(old); hold=near2&~w0; ij=nd.distance_transform_edt(~w0,return_distances=False,return_indices=True)[:,hold]
seen=np.zeros(hold.sum(),bool)
for f in range(F): v=W[f][hold]; seen|=np.isfinite(v); v=np.where(seen,v,W[f][ij[0],ij[1]]); W[f][hold]=v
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
# раскладка по текстуре
def box(M): j=np.nonzero(M.any(1))[0]; i=np.nonzero(M.any(0))[0]; e=lambda a,b,n:(int(max(0,(a-4)//2*2)),int(min(n,(b+6)//2*2))); return e(j[0],j[-1],M.shape[0])+e(i[0],i[-1],M.shape[1])
best=None
for sp in range(200,900,10):
    a=box(Mk&(np.arange(NS)>=sp)); b=box(Mk&(np.arange(NS)<sp)); a=(a[0],a[1],sp-2,a[3]); b=(b[0],b[1],b[2],sp+2); w,h=max(a[3]-a[2],b[1]-b[0]),a[1]-a[0]+4+b[3]-b[2]
    if best is None or w*h<best[0]: best=(w*h,sp,a,b,w,h)
_,sp,bA,bB,AW,AH=best; row=bA[1]-bA[0]+4; print('текстура',AW,AH,'стык s=',S0+sp*90,'блоки',bA,bB)
def atlas(M,fill,k=1.):
    q=lambda v:int(round(v*k)); o=np.full((q(AH),q(AW)),fill,M.dtype); a=M[q(bA[0]):q(bA[1]),q(bA[2]):q(bA[3])]; o[:a.shape[0],:a.shape[1]]=a; b=M[q(bB[0]):q(bB[1]),q(bB[2]):q(bB[3])].T; o[q(row):q(row)+b.shape[0],:b.shape[1]]=b; return o
ix=np.full((NC,NS),-1,'i4'); ix[Mk]=np.arange(n); ix=atlas(ix,-1); Ma=ix>=0; order=ix[Ma]; q=q[:,order]; pk,tp,stp=pk[order],tp[order],stp[order]; n=len(order); print('ячеек в текстуре',n)
def dump(name,z): open(f'{out}/{name}','wb').write((z&255).astype('u1').tobytes()+(z>>8).astype('u1').tobytes()); return pack(f'{out}/{name}')
def chunk(c):
    a=q[c*CH:min(F,(c+1)*CH)]; r=np.empty_like(a); r[0]=np.diff(a[0],prepend=0); r[1:]=np.diff(a,axis=0); 
    e=r.copy(); e[1:,1:]-=r[1:,:-1]
    k=np.abs(e[1:]).sum()<np.abs(r[1:]).sum(); return dump(f'w{c}.bin',zig(e if k else r)),bool(k)
with ThreadPoolExecutor(6) as ex: S=list(ex.map(chunk,range((F+CH-1)//CH)))
print('вода, МБ',round(sum(s[0] for s in S)/1e6,2),[round(s[0]/1e3) for s in S])
def raw(name,a): a.tofile(f'{out}/{name}'); print(name,round(pack(f'{out}/{name}')/1e3),'КБ')
pq=np.round(np.maximum(pk,0)/.05).astype('i4'); pq=np.diff(pq,prepend=0); dump('peak.bin',zig(pq)); raw('tpeak.bin',np.round(times[tp]/600).astype('u1'))
raw('mask.bin',np.packbits(Ma.ravel(),bitorder='little')); raw('step.bin',(np.round(np.log2(stp/.04))).astype('u1'))
# время прихода, 60 м, минуты*10 -> u16
b2=lambda a:a[:nc1//2*2,:ns//2*2].reshape(nc1//2,2,ns//2,2); ar=mx[...,2].copy(); ok=(ar>=0)&(mx[...,0]>.15)
# клетки у дамб в устье Сырдарьи намокают от самой реки задолго до волны: им достаётся время соседей
q=ar[::4,::4].copy(); w=ok[::4,::4]&(h1[::4,::4]<=.02); jj,ii=np.mgrid[0:q.shape[0],0:q.shape[1]]; w&=sc2xy(S0+ii*120,C0+jj*120)[0]<466000; q[~w]=np.nan; loc=np.full(q.shape,np.nan,'f4'); lo=np.nonzero(w.any(1))[0]; la=np.nonzero(w.any(0))[0]
for j in range(lo[0],lo[-1]+1,6):
    for i in range(la[0],la[-1]+1,6):
        z=q[max(0,j-14):j+20,max(0,i-14):i+20]; z=z[np.isfinite(z)]
        if z.size>40: loc[j:j+6,i:i+6]=np.median(z)
loc=rep(loc,4)[:nc1,:ns]; early=ok&(h1<=.02)&(ar<loc-3*3600); print('намокли до волны, км2',round(float(early.sum()*9e-4),2)); ar=np.where(early,loc,ar)
# в прежней воде «приход» — это когда до неё дошёл мутный поток: от залитых берегов он расползается примерно на 0,45 м/с
src=ok&~early&(h1<=.02)&(mx[...,1]>.35)&(mx[...,0]>.4); src=nd.binary_opening(src[::4,::4],np.ones((3,3))); dd,ji=nd.distance_transform_edt(~src,return_indices=True); mud=ar[::4,::4][ji[0],ji[1]]+dd*120/.45
mud=nd.gaussian_filter(mud,2); np.save(work+'/mud.npy',mud.astype('f4')); mud=rep(mud,4)[:nc1,:ns]; calm=(h1>.02)|rep(nd.binary_dilation(lk2,iterations=8),B)&(mx[...,1]<.35); ar=np.where(calm,np.where(mud<86400,mud,-1),ar); ok=(ar>=0)&(mx[...,0]>.15); c=b2(ok.astype('f4')).sum((1,3)); A=np.where(c>0,b2(np.where(ok,ar,0)).sum((1,3))/np.maximum(c,1),np.nan)
ix=nd.distance_transform_edt(~np.isfinite(A),return_distances=False,return_indices=True); A=A[ix[0],ix[1]]; A=nd.median_filter(A,3); A=nd.gaussian_filter(A,.7)
cc,ss=np.mgrid[0:nc1//2,0:ns//2]; inside=Mk[np.minimum(cc*2//3,NC-1),np.minimum(ss*2//3,NS-1)]
never=nd.binary_erosion(b2((calm&~ok).astype('f4')).mean((1,3))>.5); a16=np.where(inside&~never,np.clip(np.round(A/6),0,20000),65535).astype('<u2'); a16=atlas(a16,65535,1.5); r=a16.astype('i4'); r=np.diff(r,axis=1,prepend=0)&0xffff; raw('arr.bin',np.concatenate([(r&255).astype('u1').ravel(),(r>>8).astype('u1').ravel()]))
# течение: направление, пропускная способность k=v/h^(2/3), вода до прорыва
dx,dy=blk(dr[...,0]),blk(dr[...,1]); dx,dy=nd.gaussian_filter(dx,1.2),nd.gaussian_filter(dy,1.2); l=np.hypot(dx,dy)+1e-9
hm=blk(mx[...,0]*(mx[...,0]>.1)); kk=blk(np.where(mx[...,0]>.1,mx[...,1]*mx[...,0]**(1/3.),0))/np.maximum(hm,1e-3); kk=nd.gaussian_filter(kk,1)
h0=rd(f'{run}/h_0000.bin','<f2'); lake=np.array(rd(f'{work}/g30_h0.bin'))>0; h0=np.where(off,0,h0); iw=np.clip(blk((h0>.08).astype('f4'))/9*1.6,0,1); lk=nd.binary_dilation(blk(lake.astype('f4'))>0,np.ones((3,3)),iterations=2); iw=np.where(lk,1,nd.gaussian_filter(iw,.5)); iw=np.where(nd.binary_dilation(lk2,iterations=8),1,np.where(nd.binary_dilation(old,iterations=2),np.minimum(iw,.78),iw))  # 1 — озеро, меньше — река
rgba=np.stack([atlas(v.astype('f4'),f) for v,f in((dx/l*.5+.5,.5),(dy/l*.5+.5,.5),(np.clip(kk/4,0,1),0),(iw,0))],0); raw('flow.bin',np.round(rgba*255).astype('u1'))
H=np.array(M['hydro']); Q=np.r_[0,np.maximum(0,-np.diff(H[:,2])*1e9/np.diff(H[:,0]))]
at=lambda b,**k:dict(s=S0+b[2]*90,c=C0+b[0]*90,ns=b[3]-b[2],nc=b[1]-b[0],**k)
json.dump(dict(ns=AW,nc=AH,cell=D*B,ans=AW*3//2,anc=AH*3//2,acell=60,split=S0+sp*90,a=at(bA),b=at(bB,row=row),cells=n,chunk=CH,pred=[s[1] for s in S],bytes=[s[0] for s in S],times=[int(t) for t in times],Q=[int(v) for v in Q],V=[round(v,4) for v in H[:,2]],area=area,
 O=O.tolist(),ang=float(ang),breach={k:M[k] for k in('tf','zEnd','zStart','wEnd','wStart','s0')},dam=dict(a=DAM_A.tolist(),b=DAM_B.tolist(),crest=CREST,len=DAM_L),world=[XW,Y0,SIZE]),open(out+'.json','w'),separators=(',',':'))
np.savez_compressed(work+'/w90.npz',V=V.astype('f4')[::4],Mk=Mk); print(round(time.time()-t0),'s')
