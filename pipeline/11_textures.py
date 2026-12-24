"""Бесшовная карта нормалей волн + пена (RGB: nx, ny, пена), 512 px."""
import sys,numpy as np; from PIL import Image
n=512; r=np.random.default_rng(11); fy=np.fft.fftfreq(n)*n; fx=np.fft.fftfreq(n)*n; kx,ky=np.meshgrid(fx,fy); k=np.hypot(kx,ky)+1e-6
def field(lo,hi,p,an=0): 
    s=np.exp(-(k/hi)**2)*(1-np.exp(-(k/lo)**2))/k**p*(1+an*(np.abs(kx)/k)); f=np.fft.ifft2(np.fft.fft2(r.standard_normal((n,n)))*s).real; return f/f.std()
h=field(5,70,1.55,1.0)+.35*field(20,120,1.1); gx=np.roll(h,-1,1)-np.roll(h,1,1); gy=np.roll(h,-1,0)-np.roll(h,1,0); s=np.std(np.hypot(gx,gy))*3.4
a,b=field(4,40,1.4),field(9,90,1.2); ridge=np.clip(1-np.abs(a*.8+b*.45)*1.25,0,1)**1.8; foam=np.clip(ridge*.8+.25*np.clip(field(12,140,.9),0,2)*ridge+.12*field(30,200,.6),0,1)
im=np.stack([gx/s*.5+.5,gy/s*.5+.5,foam],-1); Image.fromarray((np.clip(im,0,1)*255).astype('u1')).save(sys.argv[1]+'/waves.webp',quality=88,method=6)
# мелкая фактура грунта, серый
g=.5+.16*(field(6,60,1.2)+.8*field(20,200,.7)); Image.fromarray((np.clip(g,0,1)*255).astype('u1')).save(sys.argv[1]+'/grain.webp',quality=80,method=6)
