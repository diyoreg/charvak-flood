# В Golos Text 2.004 из Google Fonts у Ğ и ğ нет галочки. Ставим её туда, где у Ġ и ġ стоит точка, на всех насыщенностях, и оставляем только Ğ ğ Ş ş.
import sys,copy,numpy as np
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import GlyphComponent
from fontTools.varLib import instancer
src,out=sys.argv[1:3]; f=TTFont(src); g=f['glyf']; gv=f['gvar'].variations; P=[.2,.4,.6,1.]; assert 'avar' not in f or not any(v for v in f['avar'].segments['wght'].items() if abs(v[0]-v[1])>1e-4)
def mid(w,n):
    i=instancer.instantiateVariableFont(TTFont(src),{'wght':400+500*w}); q=i['glyf'][n]; return (q.xMin+q.xMax)/2
def tent(t,w): a,p,b=t.axes['wght']; return 0 if w<=a or (w>b) else (w-a)/(p-a) if w<p else 1 if w==p else (b-w)/(b-p) if b>p else 1
for l,dot,m in (('g','gdotaccent','uni0306'),('G','Gdotaccent','uni0306.case')):
    n=l+'breve'; D=g[dot].components[1]; dn=D.glyphName; X0=D.x+mid(0,dn)-mid(0,m); T=gv[dot]
    X=[D.x+sum(t.coordinates[1][0]*tent(t,w) for t in T)+mid(w,dn)-mid(w,m) for w in P]; K=gv[n]; A=np.array([[tent(t,w) for t in K] for w in P]); d=np.linalg.solve(A,np.array(X)-X0)
    c=GlyphComponent(); c.glyphName=m; c.x,c.y=round(X0),0; c.flags=g[dot].components[1].flags; g[n].components.append(c); g[n].components[0].flags=g[dot].components[0].flags
    for t,v in zip(K,d): t.coordinates.insert(1,(round(float(v)),0))
    g[n].recalcBounds(g); print(n,m,'сдвиг',c.x,[round(x) for x in X],'дельты',[round(float(v)) for v in d],'высота',g[n].yMax)
if 'uni0306.case' in g.glyphs: print('верх галочки над G',g['uni0306.case'].yMax)
o=subset.Options(); o.flavor='woff2'; o.layout_features=['*']; s=subset.Subsetter(o); s.populate(unicodes=[0x11E,0x11F,0x15E,0x15F]); s.subset(f); subset.save_font(f,out,o)
