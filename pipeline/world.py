"""Общая система координат сцены: UTM 42N, квадрат 163,84 км и полоса 81,92 км к западу от него."""
import numpy as np
X0,Y0,SIZE=466000.0,4499000.0,163840.0      # юго-западный угол и сторона, м
X1,Y1=X0+SIZE,Y0+SIZE
DEM_N=8192; DEM_D=SIZE/DEM_N                # 20 м
IMG_N=16384                                  # 10 м
WEST_N=4096; XW=X0-WEST_N*DEM_D              # запад: Сырдарья и Чардара
LAKE2,VOL2,DAM2=249.0,3.1,(410500.0,4567000.0)  # уровень Чардары на GLO-30, объём при нём, км3, плотина
SOUTH_N=2048; RIVER=4.0                       # строки южнее карты только для расчёта; наибольшая глубина русла Сырдарьи, м
def river(work,n):
    r=np.load(work+'/river.npz'); o=np.zeros((n,WEST_N+DEM_N),'f4'); i,j,d=int(r['i0']),int(r['j0']),r['d']; k=min(n,i+d.shape[0])-i; o[i:i+k,j:j+d.shape[1]]=d[:k]; return o
def ground(work,south=False):  # левый верхний угол XW,Y1
    g=np.concatenate([np.load(work+'/west20.npy'),np.load(work+'/ground20.npy')],1)
    if south: g=np.concatenate([g,np.load(work+'/south20.npy')])
    return g-river(work,len(g))
# Расчётная сетка повёрнута вдоль долины Чирчика: s — вверх по течению, c — поперёк (на северо-запад)
O=np.array([479800.0,4532100.0]); ang=np.arctan2(76400.0,101100.0)
E1=np.array([np.cos(ang),np.sin(ang)]); E2=np.array([-np.sin(ang),np.cos(ang)])
S0,S1,C0,C1=-49320.0,152000.0,-78720.0,72960.0   # края кратны 960 м (плитка решателя)
def sc2xy(s,c): return O[0]+s*E1[0]+c*E2[0], O[1]+s*E1[1]+c*E2[1]
def xy2sc(x,y): return (x-O[0])*E1[0]+(y-O[1])*E1[1], (x-O[0])*E2[0]+(y-O[1])*E2[1]
# Плотина (по снимку Sentinel-2 и GLO-30): ось гребня, отметка, заложение откосов 1:2
DAM_A=np.array([580850.0,4609190.0]); DAM_B=np.array([580700.0,4608425.0])
CREST,NPU=896.0,890.0
_d=DAM_B-DAM_A; DAM_L=float(np.hypot(*_d)); DAM_T=_d/DAM_L; DAM_NRM=np.array([DAM_T[1],-DAM_T[0]])  # нормаль вниз по течению
def dam_uv(x,y):
    dx,dy=x-DAM_A[0],y-DAM_A[1]
    return dx*DAM_T[0]+dy*DAM_T[1], dx*DAM_NRM[0]+dy*DAM_NRM[1]
def dam_body(u): return CREST-np.maximum(0,np.abs(u)-6)/2

def pack(fn):
    """gzip под тем же именем: хостинг .bin не сжимает, распаковывает воркер в браузере"""
    import subprocess
    b=subprocess.run(['gzip','-9nc',fn],capture_output=True,check=True).stdout; open(fn,'wb').write(b); return len(b)
