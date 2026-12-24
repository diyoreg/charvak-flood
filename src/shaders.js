// Общие куски GLSL. Земля и вода — одна поверхность: глубина считается в каждом пикселе как «уровень воды минус рельеф».
export const COMMON = /* glsl */`
precision highp float; precision highp sampler2D;
uniform vec3 uCam, uSun; uniform float uHaze;
vec3 skyColor(vec3 d){
  float y=max(d.y,0.); float s=max(dot(d,uSun),0.);
  vec3 c=mix(vec3(.60,.70,.80),vec3(.115,.25,.50),1.-exp(-y*3.4));
  c=mix(c,vec3(.80,.78,.72),exp(-y*9.)*(.18+.45*pow(s,3.)));
  return c+vec3(1.,.86,.62)*(pow(s,18.)*.16+pow(s,220.)*.5);
}
vec3 haze(vec3 col,vec3 w){
  vec3 v=w-uCam; float d=length(v); vec3 r=v/d; float b=1./2600.;
  float h0=max(uCam.y-300.,0.),k=r.y*b,e0=exp(-h0*b); float a=abs(k*d)>1e-3?(e0-exp(-h0*b-k*d))/k:e0*d; // разность экспонент, а не их произведение: с высоты 200 км оно переполняется
  float f=1.-exp(-a*uHaze); vec3 hc=mix(skyColor(normalize(vec3(r.x,.03,r.z))),vec3(.50,.63,.80),.35);
  return mix(col,hc,f*.94);
}
// Земля вокруг карты: грубый рельеф и цвет двух масштабов, по краю карты к ним плавно переходит подробная земля
uniform sampler2D uFHe,uFCe; uniform float uFarK,uFarS;
float edgeOf(vec2 p){ return max(max(smoothstep(74420.,81320.,max(p.x,-p.y)),smoothstep(78920.,81320.,p.y)),smoothstep(140300.,146600.,-p.x)); }
float edgeSoft(vec2 p){ return max(edgeOf(p),max(smoothstep(68000.,81320.,max(p.x,abs(p.y))),smoothstep(130000.,146600.,-p.x))); } // цвет уходит мягче рельефа и воды
vec3 horizon(vec3 r){ return mix(skyColor(normalize(vec3(r.x,.03,r.z))),vec3(.50,.63,.80),.35); }
vec3 light(vec3 N){ float nl=max(dot(N,uSun),0.); return vec3(1.10,1.04,.94)*mix(1.,nl/uSun.y,.62)*.86+vec3(.10,.13,.17)*(.6+.4*N.y); }
vec3 lin(vec3 c){ return c*c*(c*.305+.695); }
vec3 finish(vec3 c){ c=max(c*1.02,0.); c=c*(1.+c*.20)/(1.+c*.30); c=pow(clamp(c,0.,1.),vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),.42); float l=dot(c,vec3(.3,.59,.11)); return clamp(mix(vec3(l),c,1.14),0.,1.); }
`;
export const WATER = /* glsl */`
uniform sampler2D uWA,uWB,uArr,uFlow,uPeak; uniform float uMix,uT,uRamp; uniform vec4 uGridW,uGridB,uLimA,uLimB; uniform float uSplit; uniform vec4 uAxis; // axis: cos,sin,ox,oz
uniform vec2 uDamA,uDamT,uDamN; uniform float uDamL,uCrest,uZb,uWb,uS0; uniform float uLakeFlow;
vec2 sc(vec2 p){ vec2 d=vec2(p.x-uAxis.z,uAxis.w-p.y); return vec2(d.x*uAxis.x+d.y*uAxis.y,-d.x*uAxis.y+d.y*uAxis.x); }
vec2 damSU(vec2 p){ vec2 d=p-uDamA; return vec2(dot(d,uDamT),dot(d,uDamN)); }
// тело плотины и растущая брешь задаются формулой, поэтому проран открывается плавно
float damGround(float g,vec2 su,out float cut){
  cut=0.; if(su.x<-60.||su.x>uDamL+60.||abs(su.y)>340.) return g;
  float body=uCrest-max(0.,abs(su.y)-6.)*.5; float sn=su.x-uS0+5.*sin(su.y*.052+1.3)+3.5*sin(su.y*.131+su.x*.043)+2.*sin(su.y*.31-su.x*.11); float notch=uZb+max(0.,abs(sn)-.5*uWb)/.7;
  float z=max(g,min(body,notch)); cut=smoothstep(.4,3.,body-z)*step(g+.5,body); return z;
}
// сетка воды — буква Г: долина Чирчика и, повёрнутая набок, долина Сырдарьи. В текстуре блоки лежат друг под другом
vec2 wuv(vec2 q){ bool b=q.x<uSplit; vec2 a=b?q.yx-uGridB.xy:q-uGridW.xy; vec4 l=b?uLimB:uLimA; return any(lessThan(a,l.xy))||any(greaterThan(a,l.zw))?vec2(0.):a*uGridW.zw; }
float level(vec2 u){ vec2 a=texture(uWA,u).rg,b=texture(uWB,u).rg; return mix(a.x+a.y,b.x+b.y,uMix); }
// видимая глубина: приход фронта берётся из карты времени, поэтому граница движется непрерывно между кадрами
float waterDepth(vec2 p,vec2 q,float g,vec2 su,out float wl,out float age,out vec4 fl){
  vec2 u=wuv(q); wl=0.;age=-1.;fl=vec4(.5,.5,0.,0.);
  if(u.y<=0.) return -1.;
  fl=texture(uFlow,u); float arr=texture(uArr,u).r; age=uT-arr;
  float iw=smoothstep(.22,.5,fl.a); if(su.x>-60.&&su.x<uDamL+60.&&su.y>9.&&su.y<330.) iw=0.;
  float k=max(iw,clamp(age/uRamp,0.,1.)); if(k<=0.) return -1.;
  wl=level(u); float d=wl-g; return d>0.?d*(iw>.5?1.:sqrt(k)):d;
}
`;
export const TERRAIN_VS = /* glsl */`
${COMMON}${WATER}
uniform mat4 viewMatrix,projectionMatrix,modelMatrix; in vec3 position;
uniform sampler2D uH,uH2,uWaves; uniform vec4 uTile,uTile2; uniform float uBase,uBase2,uFade,uAnim; uniform vec2 uCurv;
out vec3 vW; out float vSk;
void main(){
  vec3 w=(modelMatrix*vec4(position.x,0.,position.z,1.)).xyz; vec2 uv=(w.xz-uTile.xy)*uTile.z;
  float g=uBase+texture(uH,(uv*256.+.5)/257.).r;
  if(uFade<1.) g=mix(uBase2+texture(uH2,((w.xz-uTile2.xy)*uTile2.z*256.+.5)/257.).r,g,uFade);
  float ed=edgeOf(w.xz)*uFarK; if(ed>0.) g=mix(g,texture(uFHe,w.xz/uFarS+.5).x,ed);
  vec2 su=damSU(w.xz); float cut; g=damGround(g,su,cut);
  float wl,age; vec4 fl; float d=waterDepth(w.xz,sc(w.xz),g,su,wl,age,fl);
  float near=1.-smoothstep(5000.,11000.,distance(w.xz,uCam.xz));
  if(d>1.&&near>0.){ float sp=fl.b*4.*pow(d,.667); if(su.y<25.&&sc(w.xz).x>sc(uDamA).x-1800.) sp*=uLakeFlow; vec2 dl=fl.rg*2.-1.; vec2 dir=vec2(dl.x*uAxis.x-dl.y*uAxis.y,-(dl.x*uAxis.y+dl.y*uAxis.x));
    float a=fract(uAnim),b=fract(uAnim+.5); vec2 u=w.xz/310.; float wv=mix(textureLod(uWaves,u-dir*.6*(a-.5),2.).b,textureLod(uWaves,u+vec2(.37,.71)-dir*.6*(b-.5),2.).b,abs(a*2.-1.));
    d=max(.4,d+(wv-.34)*clamp((sp-3.)*.75,0.,9.)*near*smoothstep(1.,8.,d)); }
  w.y=g+max(d,0.)*(1.-edgeOf(w.xz)); vW=w; float r=distance(w.xz,uCam.xz); w.y-=r*r*uCurv.x+position.y*modelMatrix[0][0]*.06; vSk=position.y;
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`;
export const TERRAIN_FS = (q) => /* glsl */`
${COMMON}${WATER}
in vec3 vW; in float vSk; out vec4 o;
uniform sampler2D uH,uN,uI,uN2,uI2,uWaves,uGrain; uniform vec4 uTile,uTile2,uITile; uniform float uBase,uFade,uAnim,uFlowT; uniform vec4 uProbe;
vec4 flowTex(vec2 p,vec2 v,float tile){
  vec2 u=p/tile; float a=fract(uAnim),b=fract(uAnim+.5); vec2 off=v;
  vec4 x=texture(uWaves,u-off*(a-.5)),y=texture(uWaves,u+vec2(.37,.71)-off*(b-.5)); return mix(x,y,abs(a*2.-1.));
}
float streak(vec2 q,float k){ return mix(texture(uWaves,vec2(q.x/1500.+uFlowT*3.,q.y/170.)).b,texture(uWaves,vec2(q.x/7600.+uFlowT,q.y/820.)).b,k); }
void main(){
  vec2 p=vW.xz,uv=(p-uTile.xy)*uTile.z,hu=(uv*256.+.5)/257.; float g=uBase+texture(uH,hu).r; vec2 su=damSU(p); float cut; float g0=g; g=damGround(g,su,cut);
  vec3 V=uCam-vW; float dist=length(V); V/=dist;
  vec3 im=texture(uI,(p-uITile.xy)*uITile.z).rgb; vec2 nn=texture(uN,hu).rg*2.-1.;
  // новый тайл проступает поверх прежнего, а не выскакивает
  if(uFade<1.){ vec2 u2=(p-uTile2.xy)*uTile2.z; im=mix(textureLod(uI2,u2,0.).rgb,im,uFade); nn=mix(textureLod(uN2,(u2*256.+.5)/257.,0.).rg*2.-1.,nn,uFade); }
  float ed=edgeOf(p),ek=ed*uFarK; if(ek>0.){ vec2 u=p/uFarS+.5; vec4 fh=textureLod(uFHe,u,0.); g=mix(g,fh.x,ek); nn=mix(nn,fh.yz,ek); }
  float es=edgeSoft(p)*uFarK; if(es>0.) im=mix(im,textureLod(uFCe,p/uFarS+.5,0.).rgb,es);
  vec3 alb=lin(im); vec3 N=vec3(nn.x,sqrt(max(0.,1.-dot(nn,nn))),nn.y);
  float dam=step(.05,g-g0);
  ${q > 0 ? `float gr=texture(uGrain,p/61.).r*.55+texture(uGrain,p/13.).r*.45; float gf=exp(-dist/2600.); float grn=smoothstep(.0,.05,alb.g-max(alb.r,alb.b)*1.02); float can=texture(uGrain,p/27.+vec2(.3,.1)).r; alb*=1.+((gr-.5)*1.3+grn*(can-.52)*2.6)*gf;` : 'float gr=.5,gf=0.;'}
  if(dam>.5||cut>.01){ vec3 gn=normalize(cross(dFdx(vW),dFdy(vW))); if(gn.y<0.) gn=-gn; N=normalize(mix(N,gn,.9)); }
  alb=mix(alb,vec3(.215,.150,.092)*(.75+gr*.5),cut);
  float wl,age; vec4 fl; float d=waterDepth(p,sc(p),g,su,wl,age,fl);
  float wf=1.-ed; bool lake=su.y<25.&&sc(p).x>sc(uDamA).x-1800.;
  // мокрый ил там, где вода уже прошла
  vec4 pk=texture(uPeak,wuv(sc(p))); float over=pk.x+pk.y-g;
  if(!lake&&dam<.5&&age>0.&&over>0.&&uT>pk.z-60.){ float m=smoothstep(-.05,.55,over+(gr-.5)*.55)*.80; float l=dot(alb,vec3(.3,.6,.1)); alb=mix(alb,vec3(.185,.135,.085)*(.50+2.1*l)*(.8+gr*.4),m*wf); }
  if(lake&&fl.a>.5&&wl>0.&&d<0.) alb*=mix(.62,1.,smoothstep(0.,14.,-d));
  vec3 col=alb*light(N);
  if(d>0.005){
    float sp=fl.b*4.*pow(d,.667); if(lake) sp*=uLakeFlow; else if(age<=0.) sp*=.35; // до волны река течёт спокойно
    float still=lake?0.:smoothstep(.86,.97,fl.a); // Чардара: муть расходится по озеру постепенно
    vec2 dl=fl.rg*2.-1.; vec2 dir=vec2(dl.x*uAxis.x-dl.y*uAxis.y,-(dl.x*uAxis.y+dl.y*uAxis.x)); dir/=max(length(dir),.05);
    float turb=lake?smoothstep(.25,4.6,sp)*smoothstep(0.,300.,uT):max(age>0.?smoothstep(0.,mix(10.,2600.,still),age+still*(texture(uWaves,p/23000.).b-.4)*1500.):0.,1.-smoothstep(.2,.45,fl.a));
    float lv=log2(max(dist,60.)*.11),lf=floor(lv),t1=exp2(lf),fr=lv-lf; vec2 vv=dir*clamp(.05+sp*.085,0.,.8);
    vec4 w1=flowTex(p,vv,t1*1.7);${q > 1 ? ' w1=mix(w1,flowTex(p,vv,t1*3.4),fr);' : ''}
    float big=${q > 0 ? 'flowTex(p,dir*.35,max(t1*11.,900.)).b' : '.4'}; float str=w1.b;${q > 1 ? ' { vec2 e=dir*t1*.8; str=w1.b*.42+flowTex(p+e,vv,t1*5.3).b*.40+flowTex(p-e,vv,t1*5.3).b*.40; }' : ''}
    // струи вдоль долины: вытянутый шум, снесённый течением
    vec2 q0=sc(p),nj=(w1.rg-.5)*30.; float fk=smoothstep(3500.,16000.,dist); float stk=${q > 0 ? 'streak(q0+nj,fk)' : '.38'};${q > 0 ? ' float sy=1.-smoothstep(-10000.,-3000.,q0.x); if(sy>0.) stk=mix(stk,streak(vec2(dot(q0,vec2(.311,-.950)),dot(q0,vec2(.950,.311)))+nj,fk),sy);' : ''} // ниже Чиназа течёт уже Сырдарья, поперёк долины Чирчика
     if(lake) stk=mix(.38,stk,uLakeFlow);
    vec2 wn=(w1.rg*2.-1.); float rough=clamp(.05+sp*.05,0.05,.5)*(lake?1.:mix(1.,.28,smoothstep(2500.,14000.,dist)));
    vec3 WN=normalize(vec3(wn.x*rough,1.,wn.y*rough));
    float fz=sp/sqrt(9.81*d+.4); float front=lake?0.:(1.-still)*exp(-max(age,0.)/max(uRamp*.6,16.))*step(0.,age);
    float jet=exp(-max(abs(su.y-60.)-160.,0.)/420.)*step(-60.,su.y+200.)*smoothstep(-260.,0.,su.x)*(1.-smoothstep(uDamL,uDamL+260.,su.x))*uLakeFlow;
    float fo=clamp((sp-2.8)/13.,0.,.66)+smoothstep(.7,1.4,fz)*.2+front*.85+jet*.22+(stk-.40)*1.05*smoothstep(2.,7.,sp)+(big-.35)*.3*smoothstep(2.,6.,sp); fo*=smoothstep(.05,.8,d);
    float foam=smoothstep(.98-fo*1.04,1.40-fo*.78,str*1.08+.06*fr)*step(.01,fo);
    vec3 clear=mix(vec3(.070,.150,.135),vec3(.006,.044,.062),1.-exp(-d*.11));
    vec3 mud=mix(vec3(.300,.216,.122),vec3(.158,.108,.058),1.-exp(-d*.16)); mud*=.60+.28*str+.28*big+.52*stk+.16*wn.x; mud=mix(mud,vec3(.40,.31,.205),clamp(sp/22.,0.,.5)*(.4+.8*str));
    vec3 body=mix(clear,mud,turb); float al=1.-exp(-d*mix(.42,1.75,turb));
    float NV=max(dot(WN,V),0.),F=.02+.98*pow(1.-NV,5.); F*=mix(.80,mix(.30,.14,smoothstep(3000.,16000.,dist)),turb);
    vec3 R=reflect(-V,WN); R.y=abs(R.y)+.02; vec3 H=normalize(V+uSun); float NH=max(dot(WN,H),0.);
    float gl=mix(420.,60.,clamp(rough*2.2,0.,1.)); float dif=1.+dot(WN.xz,uSun.xz)*mix(.6,1.5,turb); vec3 wc=mix(col*mix(vec3(.55,.74,.74),vec3(.80,.66,.50),turb),body*dif,al);
    vec3 sk=skyColor(normalize(R)); sk=mix(sk,dot(sk,vec3(.3,.6,.1))*vec3(1.08,.90,.70),turb*.85); wc=mix(wc,sk,F)+vec3(1.,.90,.74)*pow(NH,gl)*mix(1.2,.13,turb);
    wc=mix(wc,mix(vec3(.70,.74,.73),vec3(.66,.575,.455),max(turb,.5))*(.82+.3*dif*.6),foam*.9);
    col=mix(col,wc,smoothstep(.005,.12,d)*wf);
  }
  if(uProbe.w>0.){ float r=length(p-uProbe.xy)/uProbe.z; col=mix(col,vec3(1.,.70,.07),smoothstep(.12,.0,abs(r-.9))+smoothstep(.28,.2,r)); }
  col=mix(haze(col,vW),horizon(-V),ed*(1.-uFarK));
  o=vec4(finish(col),1.);
}`;
// Дальняя земля
const FAR = /* glsl */`
uniform sampler2D uFHa,uFHb,uFCa,uFCb; uniform float uFarA;
float farMix(vec2 p){ return mix(1.,smoothstep(.43,.485,max(abs(p.x),abs(p.y))/655360.),uFarA); }
vec4 farH(vec2 p){ float k=farMix(p); vec4 b=textureLod(uFHb,p/3276800.+.5,0.); return k<1.?mix(textureLod(uFHa,p/655360.+.5,0.),b,k):b; }
vec3 farC(vec2 p){ float k=farMix(p); vec3 b=textureLod(uFCb,p/3276800.+.5,0.).rgb; return k<1.?mix(textureLod(uFCa,p/655360.+.5,0.).rgb,b,k):b; }`;
export const FAR_VS = /* glsl */`
${COMMON}${FAR}
uniform mat4 viewMatrix,projectionMatrix; uniform vec2 uCurv; in vec3 position; out vec3 vW;
void main(){ vec3 w=vec3(position.x,farH(position.xz).x-position.y*260.,position.z); vW=w; float r=distance(w.xz,uCam.xz); w.y-=r*r*uCurv.x; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
export const FAR_FS = /* glsl */`
${COMMON}${FAR}
in vec3 vW; out vec4 o;
void main(){ vec2 p=vW.xz; vec4 h=farH(p); vec3 N=vec3(h.y,sqrt(max(0.,1.-dot(h.yz,h.yz))),h.z); vec3 col=haze(lin(farC(p))*light(N),vW); o=vec4(finish(mix(horizon(normalize(vW-uCam)),col,uFarK)),1.); }`;
export const SKY_VS = /* glsl */`${COMMON} uniform mat4 uInv; out vec3 vD; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.-1.; vec4 a=uInv*vec4(p,1.,1.); vD=a.xyz/a.w-uCam; gl_Position=vec4(p,1.,1.); }`;
export const SKY_FS = /* glsl */`${COMMON} in vec3 vD; out vec4 o; void main(){ vec3 d=normalize(vD); float dip=sqrt(2.*max(uCam.y-400.,0.)/6371000.); vec3 c=skyColor(vec3(d.x,d.y+dip*.8,d.z)); c=mix(horizon(d),c,smoothstep(-.02,.16,d.y+dip)); o=vec4(finish(c),1.); }`;
export const BLD_VS = /* glsl */`
${COMMON}${WATER}
uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uOrg; uniform vec2 uCurv; uniform float uNear,uBorn; in vec3 position; in vec4 aAtt; in float aCol; out vec3 vW; out vec4 vA;
void main(){ vec3 w=position+uOrg; float dead=smoothstep(0.,24.,uT-aCol); float far=1.-smoothstep(uNear*.78,uNear,distance(w.xz,uCam.xz));
  w.y+=aAtt.x*.5*255.*(1.-dead*.88)*far*uBorn*(1.-edgeOf(w.xz)); w.y-=edgeOf(w.xz)*40.; w.xz+=dead*aAtt.z*vec2(fract(aAtt.y*37.)-.5,fract(aAtt.y*91.)-.5)*3.; vW=w; vA=vec4(aAtt.x*.5*255.,aAtt.y,aAtt.z,dead); float r=distance(w.xz,uCam.xz); w.y-=r*r*uCurv.x+(1.-far)*2.; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
export const BLD_FS = /* glsl */`
${COMMON} uniform sampler2D uI; uniform vec4 uITile; in vec3 vW; in vec4 vA; out vec4 o;
void main(){ vec3 N=normalize(cross(dFdx(vW),dFdy(vW))); if(dot(N,uCam-vW)<0.) N=-N; vec3 im=texture(uI,(vW.xz-uITile.xy)*uITile.z).rgb; im*=im;
  float h=vA.y; vec3 plaster=mix(vec3(.50,.45,.38),mix(vec3(.60,.58,.54),vec3(.42,.33,.25),fract(h*7.)),fract(h*13.)); float roof=smoothstep(.6,.8,N.y);
  vec3 tin=mix(vec3(.36,.35,.34),mix(vec3(.40,.23,.17),vec3(.27,.33,.38),step(.6,fract(h*29.))),step(.45,fract(h*17.)));
  float win=1.-.42*step(.42,fract(vA.x/3.1))*step(.35,fract((vW.x*N.z-vW.z*N.x)/3.4))*step(1.2,vA.x)*exp(-distance(vW,uCam)/900.);
  vec3 a=mix(plaster*.84*win*(.62+.38*smoothstep(0.,4.,vA.x)),mix(im*1.12,tin,.38),roof); a=mix(a,vec3(.17,.13,.09),vA.w*.85);
  float nl=max(dot(N,uSun),0.); vec3 c=a*(vec3(1.10,1.04,.94)*nl*1.05+vec3(.26,.30,.36)*(.6+.4*N.y)); o=vec4(finish(haze(c,vW)),1.); }`;
// Улицы: отрезок раздвигается до нужной толщины уже на экране. Линия лежит на воде или на земле, цвет показывает, что будет с этим местом
export const ROAD_VS = /* glsl */`
${COMMON}${WATER}
uniform mat4 viewMatrix,projectionMatrix; uniform vec2 uCurv,uRes; uniform float uW[10]; in vec2 position; in vec4 aA,aB; out vec3 vP; out float vS,vL; flat out int vK;
vec4 at(vec3 q){ float wl,age; vec4 fl; float d=waterDepth(q.xz,sc(q.xz),q.y,vec2(1e6),wl,age,fl); vec3 w=vec3(q.x,q.y+max(d,0.)+1.,q.z),v=uCam-w; float l=length(v),r=length(v.xz); w+=v/l*(l*.012+1.5); w.y-=r*r*uCurv.x; return projectionMatrix*viewMatrix*vec4(w,1.); }
void main(){
  int k=int(aA.w+.5); vec4 a=at(aA.xyz),b=at(aB.xyz); float n=1.,ta=0.,tb=1.; gl_Position=vec4(2.,2.,2.,1.); if(a.w<n&&b.w<n) return;
  if(a.w<n){ ta=(n-a.w)/(b.w-a.w); a=mix(a,b,ta); } else if(b.w<n){ tb=(n-a.w)/(b.w-a.w); b=mix(a,b,tb); }
  vec2 d=(b.xy/b.w-a.xy/a.w)*uRes; float L=length(d); d=L>1e-4?d/L:vec2(1.,0.); float hw=uW[k]+2.; vec4 c=position.x<.5?a:b; float t=position.x<.5?ta:tb;
  c.xy+=vec2(-d.y,d.x)*position.y*hw*2./uRes*c.w; gl_Position=c; vS=position.y*hw; vP=mix(aA.xyz,aB.xyz,t); vL=aB.w+t*distance(aA.xz,aB.xz); vK=k;
}`;
export const ROAD_FS = /* glsl */`
${COMMON}${WATER}
uniform float uW[10],uA[10],uDash,uPx; in vec3 vP; in float vS,vL; flat in int vK; out vec4 o;
void main(){
  float a=uA[vK],hw=uW[vK],x=abs(vS); if(a<.01) discard; float core=1.-smoothstep(hw-.6,hw+.5,x),rim=1.-smoothstep(hw,hw+1.7,x); vec3 c=vec3(.97);
  if(vK==9){ c=vec3(.62,.86,1.); a*=smoothstep(.0,.06,fract(vL/uDash))*(1.-smoothstep(.56,.62,fract(vL/uDash))); }
  else if(vK==7) c=vec3(.62,.86,1.);
  else { vec2 u=wuv(sc(vP.xz)); if(u.y>0.){ float ar=texelFetch(uArr,ivec2(u*vec2(textureSize(uArr,0))),0).r; vec4 pk=texelFetch(uPeak,ivec2(u*vec2(textureSize(uPeak,0))),0); if(ar<29000.&&pk.x+pk.y-vP.y>.05) c=uT>=ar&&level(u)-vP.y>.05?vec3(1.,.33,.24):vec3(1.,.82,.22); } }
  a*=1.-smoothstep(1.,1.5,distance(vP,uCam)/uPx); o=vec4(mix(vec3(.04),c,core),max(core*.95,rim*.5)*a);
}`;
