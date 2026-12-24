"""Список населённых пунктов для интерфейса + миниатюры из снимка."""
import sys,json,os,numpy as np
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from PIL import Image
work,pub=sys.argv[1:3]; b=np.load(work+'/bld_stat.npz'); img=np.load(work+'/img10.npy',mmap_mode='r'); imw=np.load(work+'/imgw.npy',mmap_mode='r'); os.makedirs(pub+'/thumb',exist_ok=True)
L=[('Чарвак','посёлок у плотины',578700,4608950,1500,'charvak'),('Ходжикент','село',577300,4607900,1500,'khodjikent'),('Газалкент','город, 22 тыс. жителей',564249,4601400,2200,'gazalkent'),('Искандар','посёлок',559404,4601428,2200,'iskandar'),
('Чирчик','город, 144 тыс. жителей',549300,4592300,3000,'chirchik'),('Янгибазар','посёлок',543776,4573861,2200,'yangibazar'),('Кибрай','посёлок, 28 тыс. жителей',538832,4581862,2200,'kibray'),('Дустлик','посёлок',536592,4567148,2200,'dustlik'),
('Куйлюк','Ташкент',527815,4565520,1500,'kuylyuk'),('Бектемир','Ташкент',527904,4563611,1500,'bektemir'),('Сергели','Ташкент',518700,4562300,2200,'sergeli'),('Центр Ташкента','2,96 млн жителей в городе',523329,4573468,2200,'center'),('Зангиата','посёлок',513584,4561162,2200,'zangiata'),('Чиназ','город, 22 тыс. жителей',480300,4531700,2500,'chinaz'),('Сырдарья','город',471854,4520041,2200,'sirdaryo')]
out=[]
for n,sub,x,y,r,i in L:
    d=np.hypot(b['x']-x,b['y']-y)<r; a=b['a'][d]; h=(a[:,2]>=0)&(a[:,0]>.3); q=a[h]; pct=round(100*h.mean())
    j,k=int((x-X0)/10),int((Y1-y)/10); src=img if j>=110 else imw; j=j if j>=110 else min(j,-110)+imw.shape[1]; t=np.array(src[k-110:k+110,j-110:j+110]).astype('f4'); t=np.clip(t*1.08,0,255).astype('u1'); Image.fromarray(t).resize((112,112),3).save(f'{pub}/thumb/{i}.webp',quality=80)
    o=dict(id=i,name=n,sub=sub,x=x,y=y,arr=int(np.percentile(q[:,2],3)),depth=round(float(np.percentile(q[:,0],90)),1),speed=round(float(np.percentile(q[:,1],90)),1),pct=pct,houses=int(h.sum())); out.append(o); print(o)
out.sort(key=lambda o:o['arr']); json.dump(out,open(pub+'/places.json','w'),ensure_ascii=False,separators=(',',':'))
a=b['a']; print('домов задето',int(((a[:,2]>=0)&(a[:,0]>.3)).sum()),'из них в пределах 24 ч')
