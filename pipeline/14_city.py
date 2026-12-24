"""Улицы, кварталы и районы Ташкента: линии на карте и подписи на четырёх языках.
Запуск: 14_city.py <raw/tas> <work> <public/data>. Узбекскую кириллицу добавляет scripts/city-cyrl.mjs."""
import sys,re,json,struct,collections,numpy as np,duckdb,shapely,shapely.wkb as wkb
sys.path.insert(0,__file__.rsplit('/',1)[0]); from world import *
from pyproj import Transformer
from shapely.ops import linemerge,unary_union,polylabel
from shapely.geometry import Point,LineString
raw,work,pub=sys.argv[1:4]; out=pub+'/city'; import os; os.makedirs(out,exist_ok=True)
T=Transformer.from_crs(4326,32642,always_xy=True); CX,CY=547920.,4580920.
loc=lambda g: shapely.transform(g,lambda p:np.c_[np.array(T.transform(p[:,0],p[:,1])).T-[CX,CY]]*[1,-1])   # местные метры сцены: x — восток, z — юг
q=lambda s: duckdb.connect().execute(s).fetchall()

# --- районы: официальные названия, границы из OpenStreetMap
DIST={'Bektemir Tumani':('Бектемирский район','Bektemir District','Bektemir tumani'),'Chilonzor Tumani':('Чиланзарский район','Chilanzar District','Chilonzor tumani'),'Mirobod Tumani':('Мирабадский район','Mirabad District','Mirobod tumani'),
'Mirzo Ulug‘bek Tumani':('Мирзо-Улугбекский район','Mirzo Ulugbek District','Mirzo Ulug‘bek tumani'),'Olmazor Tumani':('Алмазарский район','Almazar District','Olmazor tumani'),'Sergeli tumani':('Сергелийский район','Sergeli District','Sergeli tumani'),
'Shayhontohur Tumani':('Шайхантахурский район','Shaykhantakhur District','Shayxontohur tumani'),'Uchtepa Tumani':('Учтепинский район','Uchtepa District','Uchtepa tumani'),'Yakkasaroy Tumani':('Яккасарайский район','Yakkasaray District','Yakkasaroy tumani'),
'Yangi hayot Tumani':('Янгихаётский район','Yangihayot District','Yangihayot tumani'),'Yashnobod Tumani':('Яшнабадский район','Yashnabad District','Yashnobod tumani'),'Yangi Toshkent Tumani':('Янгиташкентский район','Yangi Tashkent District','Yangi Toshkent tumani'),'Yunusobod Tumani':('Юнусабадский район','Yunusabad District','Yunusobod tumani')}
D={}
for n,g in q(f"select names.primary,geometry from '{raw}/area.parquet' where subtype='county'"):
    if n in DIST: D[n]=loc(wkb.loads(bytes(g))).buffer(0)
assert len(D)==13,set(DIST)-set(D)
city=unary_union([g.buffer(1) for g in D.values()]); wide=city.buffer(150); shapely.prepare(wide); print('город, км2',round(city.area/1e6),'границы',[round(v) for v in city.bounds])

# --- названия. В OpenStreetMap у улицы бывает не каждый язык, порядок слов и сокращения разные. Разбираем на «вид, номер, имя» и собираем заново
AP=str.maketrans({c:"'" for c in "ʻʼ’‘`´ʹ′ʿ"}); A_,B_='аеорсухкАЕОРСХКМНТВгп','aeopcyxkAEOPCXKMHTBgn'; TOL=str.maketrans(A_[:-2],B_[:-2]); TOC=str.maketrans('aeopcyxkAEOPCXKMHTBmu','аеорсухкАЕОРСХКМНТВми')
CYR=re.compile('[а-яёА-ЯЁқғҳўҚҒҲЎ]'); LAT=re.compile('[A-Za-z]')
def tidy(s):
    s=re.sub('[\u200b-\u200f\ufeff\u00ad]','',s).replace('--','-'); s=re.sub(r'\s+',' ',s).strip(' ,')
    f=lambda w: w if not(LAT.search(w) and CYR.search(w)) else w.translate(TOC) if len(re.findall('[б-джзий-нпртф-ъьэюя]',w,flags=re.I))>=len(re.findall('[bdfghijlnqrstvwz]',w,flags=re.I)) else w.translate(TOL)   # «Injаbаd» с русскими «а» и «Cepгeли» с латинскими «е»
    return ' '.join(w.capitalize() if len(w)>4 and w.isupper() else w for w in map(f,s.split(' ')))
def uz(s):
    s=re.sub(r"([OoGg])'",r"\1‘",tidy(s).translate(AP)); s=re.sub(r"(?<=\w)'(?=\w)","’",s).replace("'","").strip()
    return re.sub(r"\bko‘?ch?a?si\b|\bkochasi\b","ko‘chasi",re.sub(r"\bko‘?cha\b","ko‘cha",s,flags=re.I),flags=re.I)
NUM=r"(?:(?P<n>\d+)\s*-?\s*(?:chi|inchi|nchi)?\s*-?\s*)?"; KO=r"ko‘cha(?:si)?"
UZ=[('berk',NUM+rf"\bberk(?:\s+{KO})?(?!\w)"),('tor',NUM+rf"\btor(?:\s+{KO})?(?!\w)"),('otish',NUM+rf"\bo‘tish(?:\s+(?:{KO}|yo‘li))?(?!\w)"),('ave',rf"\bshoh\s+{KO}(?!\w)"),('st',NUM+rf"\b{KO}(?!\w)"),('mah',r"\bmahal+a(?:si)?(?!\w)"),('dah',r"\b(?:dahasi|daxasi|mavzesi|massivi)(?!\w)")]
RU=[('berk',r"(?:(?P<n>\d+)(?:-?й)?\s+)?\bтупик\b(?:\s*-?(?P<m>\d+)(?:-?й)?)?"),('otish',r"(?:(?P<n>\d+)(?:-?й)?[\s-]+)?\b(?:проезд|переулок)\b(?:\s*-?(?P<m>\d+)(?:-?й)?)?"),('ave',r"\bпроспект\b"),('st',r"(?:(?P<n>\d+)-?я\s+)?\bулица+\b(?:\s+(?P<m>\d+)(?:-?я)?)?"),('mah',r"\bмахал+ь?я\b")]
EN=[('berk',r"(?:(?P<n>\d+)(?:st|nd|rd|th)?[\s-]+)?\bdead[\s-]*end\b(?:[\s-]*(?P<m>\d+))?"),('otish',r"(?:(?P<n>\d+)(?:st|nd|rd|th)?[\s-]+)?\b(?:passage|lane|proezd)\b(?:[\s-]*(?P<m>\d+))?"),('ave',r"\bavenue\b"),('st',r"(?:(?P<n>\d+)(?:st|nd|rd|th)?[\s-]+)?\bstreet\b(?:[\s-]*(?P<m>\d+))?"),('mah',r"\bmahal+a\b|\bneighbou?rhood\b")]
def parse(s,*sets):
    for kind,rx in [r for t in sets for r in t]:
        m=re.search(rx,s,flags=re.I)
        if not m: continue
        d=m.groupdict(); base=re.sub(r'\s+',' ',s[:m.start()]+' '+s[m.end():]).strip(' ,-'); n=d.get('n') or d.get('m')
        if not base or any(re.search(r,base,flags=re.I) for _,r in sets[0]): return None,None,s                                    # «1-й тупик 13-го проезда» оставляем как есть
        if not n and kind in('st','otish','tor','berk') and (k:=re.fullmatch(r"(\d+)(?:-?(?:й|я|st|nd|rd|th|chi))?\s+(.+)|(.+?)\s+(\d+)(?:-?(?:й|я|st|nd|rd|th|chi))",base)): n,base=(k[1],k[2]) if k[1] else (k[4],k[3])
        return kind,n,base
    return None,None,s
C2U={'дж':'j','ж':'j','ш':'sh','ч':'ch','щ':'sh','ё':'yo','ю':'yu','я':'ya','х':'x','ы':'i','й':'y','ц':'ts','э':'e','ъ':'','ь':'','қ':'q','ғ':'g‘','ҳ':'h','ў':'o‘',**dict(zip('абвгдезиклмнопрстуф','abvgdeziklmnoprstuf'))}
C2E={**C2U,'х':'kh','ы':'y','қ':'k','ғ':'g','ў':'u'}
U2R=[("yo‘",'йу'),("o‘",'у'),("g‘",'г'),('sh','ш'),('ch','ч'),('yo','ё'),('yu','ю'),('ya','я'),('ye','е'),*zip('abdefghijklmnopqrstuvxyzcw','абдефгхижклмнопкрстувхйзкв'),('’','ъ')]
def conv(s,t):
    t=t.items() if isinstance(t,dict) else t; t=sorted(t,key=lambda e:-len(e[0])); o='';i=0;l=s.lower()
    while i<len(s):
        for a_,b_ in t:
            if l.startswith(a_,i): o+=b_[:1].upper()+b_[1:] if s[i]!=l[i] else b_; i+=len(a_); break
        else: o+=s[i]; i+=1
    return o
to_ru=lambda s: re.sub(r'(^|[ (-])[Ее](?=[а-я])',lambda m:m[0].replace('Е','Э').replace('е','э'),conv(re.sub(r'\b[Yy]e',lambda m:'Є' if m[0][0]=='Y' else 'є',s),U2R)).replace('Є','Е').replace('є','е')
u2e=lambda s: re.sub('x','kh',re.sub('X','Kh',re.sub('q','k',re.sub('Q','K',s)))).replace('‘','').replace('’','')
nth=lambda n: f"{n}{'th' if int(n)%100 in(11,12,13) else {'1':'st','2':'nd','3':'rd'}.get(n[-1],'th')}"
def ru(k,n,b_):
    b_=b_.replace('жилмассив','массив').replace(' масив',' массив').strip()
    if k=='st': return f'{n}-я ул. {b_}' if n else f'{b_} ул.' if re.search(r'(ск|цк|н|в)ая$',b_) else f'ул. {b_}'
    if k=='ave': return f'{b_} просп.' if re.search(r'(ск|н|в)ий$',b_) else f'просп. {b_}'
    if k in('otish','tor','berk'): w='тупик' if k=='berk' else 'проезд'; return f'{n}-й {w} {b_}' if n else f'{w} {b_}'
    return f'махалля {b_}' if k=='mah' else re.sub(r'\bшоссе\b','ш.',b_)
def en(k,n,b_): t={'st':'Street','ave':'Avenue','otish':'Passage','tor':'Passage','berk':'Dead End','mah':'mahalla'}.get(k); return b_ if not t else f'{b_} {nth(n)} {t}' if n else f'{b_} {t}'
def uzb(k,n,b_): t={'st':'ko‘chasi','ave':'shoh ko‘chasi','otish':'o‘tish ko‘chasi','tor':'tor ko‘chasi','berk':'berk ko‘chasi','mah':'mahallasi','dah':'dahasi'}.get(k); return b_ if not t else f'{b_} {n}-{t}' if n else f'{b_} {t}'
def names(p,c):
    c={k:tidy(v) for k,v in dict(c or {}).items()}; p=tidy(p); PC=bool(CYR.search(p))
    u=next((v for v in (c.get('uz'),c.get('uz-Latn'),p) if v and not CYR.search(v)),None); r=c.get('ru') if CYR.search(c.get('ru','')) else p if PC else None; e=c.get('en') if c.get('en') and not CYR.search(c['en']) else None
    U=parse(uz(u),UZ,EN) if u else None; R_=parse(r,RU) if r else None; E=parse(uz(e),EN,UZ) if e else None; M=U or R_ or E; side=('otish','tor','berk')
    def fix(X):                                                                                                                  # проезд и тупик должны совпадать на всех языках
        if not X: return None
        return (M[0],M[1],X[2]) if M[0] in side or (X[0] in side and M[0]) or (not X[0] and M[0] in('mah',)) else X
    ANY=UZ+RU+EN; dup=lambda X: X and X[0]!=None and any(re.search(q_,X[2],flags=re.I) for _,q_ in ANY)
    if dup(R_ and fix(R_)): R_=None
    if dup(E and fix(E)): E=None
    base=lambda X,f: (M[0],M[1],f(M[2])) if not X else fix(X); fu=U is not None
    Rr=base(R_,to_ru if fu or not R_ else str); Ee=base(E,u2e if fu else lambda b_:conv(b_,C2E)); Uu=U or (M[0],M[1],conv(M[2],C2U) if CYR.search(M[2]) else M[2])
    return ru(*Rr),re.sub(r'\bTs-?(?=\d)','C-',en(*Ee)),re.sub(r'\bTs-?(?=\d)','C-',uzb(*Uu)).replace(' strato',' ko‘chasi'),bool(U),bool(E)

# --- улицы: куски с одним названием и классом сшиваем
CLS={'motorway':0,'trunk':0,'primary':1,'secondary':2,'tertiary':3}
G=collections.defaultdict(list); NM=collections.defaultdict(collections.Counter)
for p,c,k,g in q(f"select names.primary,names.common,class,geometry from '{raw}/seg.parquet' where class not in('footway','path','steps','track','unknown')"):
    g=loc(wkb.loads(bytes(g)))
    if not wide.intersects(g) or len(p)>44: continue
    g=g.intersection(wide); key=uz(p) if not CYR.search(p) else tidy(p)
    G[key,CLS.get(k,4)]+= [h for h in getattr(g,'geoms',[g]) if h.geom_type=='LineString' and h.length>8]; NM[key][names(p,c)]+=1
best={}                                                                                                                              # одно русское название — один перевод: берём там, где он есть в OpenStreetMap
for C in NM.values():
    for t,n in C.items():
        for i,ok in ((1,t[4]),(2,t[3])):
            if ok: best.setdefault((t[0],i),collections.Counter())[t[i]]+=n
full=lambda t: (t[0],)+tuple(t[i] if t[5-i] or (t[0],i) not in best else best[t[0],i].most_common(1)[0][0] for i in(1,2))
N=[]; I={}
def nid(t):
    t=tuple(full(t) if len(t)==5 else t)
    if t not in I: I[t]=len(N); N.append(t)
    return I[t]
gr=np.load(work+'/ground20.npy',mmap_mode='r'); print('рельеф',gr.shape,gr.dtype)
def height(p):
    u,v=(p[:,0]+81920)/20-.5,(p[:,1]+81920)/20-.5; i,j=u.astype(int),v.astype(int); a,b=u-i,v-j; return (gr[j,i]*(1-a)+gr[j,i+1]*a)*(1-b)+(gr[j+1,i]*(1-a)+gr[j+1,i+1]*a)*b
def drape(g):
    '''Точки линии, по которым и план (3 м), и профиль земли (0,7 м) восстанавливаются без заметной ошибки'''
    c=np.array(g.coords); L=np.r_[0,np.cumsum(np.hypot(*np.diff(c,axis=0).T))]; t=np.unique(np.r_[L,np.arange(0,L[-1],25.)]); P=np.c_[np.interp(t,L,c[:,0]),np.interp(t,L,c[:,1])]; P=np.c_[P,height(P)*4.]
    keep=np.zeros(len(P),bool); keep[[0,-1]]=1; st=[(0,len(P)-1)]
    while st:
        a,b=st.pop()
        if b-a<2: continue
        A,B=P[a],P[b]; d=B-A; n=d[:2]@d[:2]; w=np.clip(((P[a+1:b,:2]-A[:2])@d[:2])/max(n,1e-9),0,1)[:,None]; e=np.linalg.norm(P[a+1:b]-A-w*d,axis=1); i=int(e.argmax())
        if e[i]>2.7: keep[a+1+i]=1; st+=[(a,a+1+i),(a+1+i,b)]
    return P[keep,:2]
LN=[]; total=0
for (key,k),L in sorted(G.items(),key=lambda e:(e[0][1],e[0][0])):
    if not L: continue
    m=linemerge(L) if len(L)>1 else L[0]; n=nid(NM[key].most_common(1)[0][0])
    for g in getattr(m,'geoms',[m]):
        p=np.round(drape(g)).astype(int); p=p[np.r_[True,(np.abs(np.diff(p,axis=0)).sum(1)>0)]]
        if len(p)<2: continue
        total+=g.length
        for s in range(0,len(p)-1,250): LN.append((n,k,p[s:s+251]))
print('улиц',len(N),'линий',len(LN),'точек',sum(len(l[2]) for l in LN),'км',round(total/1e3),collections.Counter(l[1] for l in LN))

# --- кварталы и махалли
SKIP=re.compile(r'Kuksaray|Residence|Площадь|Do.stligi$|Хорезми',re.I); have={'Куйлюк','Бектемир','Сергели','Ташкент'}; A=[]; seen=set()
for sub,p,c,g in q(f"select subtype,names.primary,names.common,geometry from '{raw}/div.parquet' where subtype in('macrohood','neighborhood','microhood','locality')"):
    g=loc(wkb.loads(bytes(g)))
    if SKIP.search(p) or not city.contains(g): continue
    t=names(p,c)
    if t[0] in have or t[0] in seen or len(t[0])>34: continue
    seen.add(t[0]); A.append((nid(t),0 if sub=='macrohood' else 1,round(g.x),round(g.y)))
print('кварталов',len(A))

# --- доля затопленных домов по районам: затопленные — из шага 09, а всего домов — из полного слоя зданий
b=np.load(work+'/bld_stat.npz'); h=(b['a'][:,2]>=0)&(b['a'][:,0]>.3); A3=b['a'][h]; W=shapely.points(b['x'][h]-CX,CY-b['y'][h]); R=[]
c=q(f"select geometry from '{raw}/../ovt/bld.parquet'")
c=shapely.get_coordinates(shapely.centroid(shapely.from_wkb([bytes(r[0]) for r in c]))); ALL=shapely.points(*(lambda e:(np.array(e[0])-CX,CY-np.array(e[1])))(T.transform(c[:,0],c[:,1])))
for n,g in D.items():
    shapely.prepare(g); tot=int(shapely.contains(g,ALL).sum()); z=A3[shapely.contains(g,W)]; k=len(z); o=polylabel(max(getattr(g,'geoms',[g]),key=lambda o:o.area),60)
    r=dict(n=nid(DIST[n]),x=round(o.x),z=round(o.y),pct=round(100*k/tot,1),arr=int(np.percentile(z[:,2],3)) if k>20 else None,depth=round(float(np.percentile(z[:,0],90)),1) if k>20 else None,houses=tot)
    e=g.simplify(12); r['ring']=[np.round(np.array(o.exterior.coords)).astype(int) for o in getattr(e,'geoms',[e]) if o.area>2e5]; R.append(r); print(DIST[n][0],{k:v for k,v in r.items() if k!='ring'},'затоплено домов',k,'точек',sum(map(len,r['ring'])))

# границы районов: общая граница двух соседей — одна линия, класс 9
m=linemerge(unary_union([g.boundary for g in D.values()]))
for g in getattr(m,'geoms',[m]):
    p=np.round(drape(g.simplify(5))).astype(int); p=p[np.r_[True,np.abs(np.diff(p,axis=0)).sum(1)>0]]
    if len(p)>1: LN.append((0,9,p))
json.dump([dict(name=list(DIST[n]),pct=r['pct'],arr=r['arr'],depth=r['depth'],houses=r['houses']) for n,r in zip(D,R)],open(out+'/districts.json','w'),ensure_ascii=False,indent=1)

# --- запись: заголовок JSON, затем int16 по плоскостям (dx, dz, dh в дециметрах)
seq=[l[2] for l in LN]+[o for r in R for o in r['ring']]; dx,dz,dh=[],[],[]
for p in seq:
    h=np.round(height(p.astype('f8'))*5).astype(int)
    for a,v in ((dx,p[:,0]),(dz,p[:,1]),(dh,h)): a.append(np.r_[v[0],np.diff(v)])
head=dict(lines=[[l[0] for l in LN],[l[1] for l in LN],[len(l[2]) for l in LN]],areas=[list(v) for v in zip(*A)],dist=[{**{k:v for k,v in r.items() if k!='ring'},'ring':[len(o) for o in r['ring']]} for r in R],n=sum(map(len,seq)))
def i32(a): v=np.concatenate(a).astype('<i4'); v=(v<<1)^(v>>31); return b''.join(((v>>s)&255).astype('u1').tobytes() for s in (0,8,16))
H=json.dumps(head,separators=(',',':')).encode(); open(out+'/geo.bin','wb').write(struct.pack('<I',len(H))+H+i32(dx)+i32(dz)+i32(dh)); print('geo.bin',round(pack(out+'/geo.bin')/1e3),'КБ, точек',head['n'])
# «c-4», «Ц2», «Chrchiq» и потерянные скобки в исходных названиях
def neat(s,i): s=re.sub(r'(?i)\b[cц]-?(?=\d)','Ц-' if i==0 else 'C-',s); s=re.sub(r'(?<=\w)\(',' (',s); s=s.replace('Chrchiq','Chirchiq'); return s+')'*(s.count('(')-s.count(')'))
for i,l in enumerate(('ru','en','uz')): open(f'{out}/{l}.bin','w').write('\n'.join(neat(t[i],i) for t in N)); print(l,round(pack(f'{out}/{l}.bin')/1e3),'КБ')
json.dump(N,open(work+'/city_names.json','w'),ensure_ascii=False,indent=0)
