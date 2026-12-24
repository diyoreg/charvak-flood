"""Текстура дна: на снимке там вода, поэтому после спуска показываем ил, террасы прежних уровней и русло."""
import sys,numpy as np
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from scipy import ndimage as nd; from PIL import Image
work=sys.argv[1]; L=np.load(work+'/lake.npz'); i0,j0=int(L['i0']),int(L['j0']); n=2600
a=np.load(work+'/img10.npy',mmap_mode='r')[2*i0:2*i0+n,2*j0:2*j0+n].astype('f4'); g=np.load(work+'/ground20.npy',mmap_mode='r')[i0:i0+1300,j0:j0+1300]
z=nd.zoom(np.array(g),2,order=1); up=lambda m:nd.zoom(m.astype('f4'),2,order=1)>.5
wat=(a[...,0]<75)&(a[...,2]>a[...,0]*1.05); wat=nd.binary_opening(wat,iterations=2)&nd.binary_dilation(up(L['level_mask']),iterations=8)
lab,k=nd.label(wat); big=np.bincount(lab.ravel()); keep=np.isin(lab,np.nonzero(big>4000)[0][1:]); w=nd.binary_dilation(up(L['lake'])|keep,iterations=3)
al=np.clip(nd.gaussian_filter(w.astype('f4'),1.6)*1.5-.2,0,1)[...,None]
rng=np.random.default_rng(5); ns=lambda s:(lambda q:q/q.std())(nd.gaussian_filter(rng.standard_normal((n,n)).astype('f4'),s))
n1,n2,n3=ns(1),ns(4),ns(18); zz=z+n2*.5+n3*1.6
d=np.clip((885-zz)/130,0,1)[...,None]
top=np.array([196,176,144.]);mid=np.array([150,133,108.]);low=np.array([98,88,72.])
c=np.where(d<.35,top+(mid-top)*d/.35,mid+(low-mid)*(d-.35)/.65)
band=np.sin(zz*2*np.pi/6.5)*.5+np.sin(zz*2*np.pi/2.3)*.25; sl=np.hypot(*np.gradient(nd.gaussian_filter(z,1),10))
c=c*(1+.05*(band*np.clip(sl*8,0,1)+.7*n1*.6+.6*n2+.5*n3)[...,None])
gy,gx=np.gradient(nd.gaussian_filter(z+n2*.35+n1*.12,.7),10); az=np.radians(125); lx,ly=np.sin(az)*.55,np.cos(az)*.55
sh=(1-(gx*lx-gy*ly)*1.0)/np.sqrt(1+gx*gx+gy*gy); c*=np.clip(sh,.45,1.35)[...,None]
o=np.clip(a*(1-al)+c*al,0,255).astype('u1'); np.save(work+'/lakebed.npy',o); Image.fromarray(o[::2,::2]).save(work+'/lakebed.png'); print('ok')
