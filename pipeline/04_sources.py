"""Притоки: Пскем, Чаткал, Коксу — в водохранилище; сброс ГЭС и Угам — в Чирчик; Сырдарья — с юга."""
import sys,json,numpy as np
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
out,D=sys.argv[1],int(sys.argv[2]); m=json.load(open(f'{out}/g{D}.json')); ns,nc=m['ns'],m['nc']
bed=np.fromfile(f'{out}/g{D}_bed.bin','<f4').reshape(nc,ns); h0=np.fromfile(f'{out}/g{D}_h0.bin','<f4').reshape(nc,ns)
res=[]
def add(x,y,Q,lake,name,R=260):
    s,c=xy2sc(x,y); i,j=int((s-S0)/D),int((c-C0)/D); r=int(R/D)+1; w=bed[j-r:j+r+1,i-r:i+r+1]
    k=np.argsort(w.ravel())[:max(3,int(9*(30/D)))]; jj,ii=np.unravel_index(k,w.shape)
    print(name,'дно',round(float(w.min()),1)); [res.append([int(i-r+a),int(j-r+b),Q/len(k),1 if lake else 0]) for a,b in zip(ii,jj)]
add(595400,4621300,110,1,'Пскем'); add(592300,4601700,130,1,'Чаткал'); add(592300,4607300,20,1,'Коксу')
add(580350,4609050,230,0,'ГЭС'); q=np.load(out+'/river.npz'); a=q['p'][60]; add(XW+(q['j0']+a[1]+.5)*20,Y1-(q['i0']+a[0]+.5)*20,500,0,'Сырдарья',150); add(579100,4612000,25,0,'Угам',500)
json.dump(res,open(f'{out}/g{D}_src.json','w'))
s,_=xy2sc(580950,4608900); m['res_i']=(float(s)-S0)/D; json.dump(m,open(f'{out}/g{D}.json','w'))
