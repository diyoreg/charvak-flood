"""Проверка расчёта: пик расхода, времена прихода, карта максимальных глубин."""
import sys,json,numpy as np
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from scipy import ndimage as nd; from pyproj import Transformer; from PIL import Image
work,D,run=sys.argv[1],int(sys.argv[2]),sys.argv[3]
m=json.load(open(f'{work}/g{D}.json')); ns,nc=m['ns'],m['nc']; M=json.load(open(run+'/meta.json'))
mx=np.fromfile(run+'/max.bin','<f4').reshape(nc,ns,4); bed=np.fromfile(f'{work}/g{D}_bed.bin','<f4').reshape(nc,ns)
H=np.array(M['hydro']); q=-np.diff(H[:,2])*1e9/np.diff(H[:,0]); k=q.argmax(); print('пик расхода из вдхр, м3/с',round(q[k]),'в t=%.2f ч'%(H[k,0]/3600))
T=Transformer.from_crs(4326,32642,always_xy=True)
P=dict(Ходжикент=(69.945,41.615),Газалкент=(69.771,41.558),Чирчик=(69.582,41.469),Кибрай=(69.465,41.39),Куйлюк=(69.335,41.243),Бектемир=(69.335,41.21),Сергели=(69.22,41.22),ЦентрТашкента=(69.28,41.311),Янгиюль=(69.047,41.112),Чиназ=(68.77,40.937))
new=(mx[...,2]>=0)&(mx[...,0]>.3)
for n,(lo,la) in P.items():
    s,c=xy2sc(*T.transform(lo,la)); i,j=int((s-S0)/D),int((c-C0)/D); r=int(2500/D)
    a=mx[max(0,j-r):j+r,max(0,i-r):i+r]; w=new[max(0,j-r):j+r,max(0,i-r):i+r]
    if w.sum()<8: print(f'{n:14s} сухо в радиусе 2,5 км'); continue
    print(f'{n:14s} приход {np.percentile(a[...,2][w],2)/3600:5.2f} ч  глубина p50 {np.median(a[...,0][w]):5.1f} p95 {np.percentile(a[...,0][w],95):5.1f} м  скорость p95 {np.percentile(a[...,1][w],95):4.1f} м/с  залито {100*w.mean():3.0f}%')
print('площадь затопления, км2 (h>0.3)',round(new.sum()*D*D/1e6))
f=max(1,int(80/D)); h=mx[::f,::f,0]; b=np.minimum(bed[::f,::f],4000); gy,gx=np.gradient(b,D*f); sh=np.clip(.55+1.2*(-gx-gy),0,1); im=np.stack([sh*200,sh*195,sh*180],-1)
w=h>.2; a=np.clip(h/20,0,1)[...,None]; col=np.array([150,205,235])*(1-a)+np.array([20,40,140])*a; im[w]=col[w]*.85+im[w]*.15
Image.fromarray(np.clip(im[::-1],0,255).astype('u1')).save(run+'/max.png')
