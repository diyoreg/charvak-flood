// Двумерные уравнения мелкой воды (Сен-Венан), метод конечных объёмов: HLLC + гидростатическая
// реконструкция Chen–Noelle, полунеявное трение по Маннингу. Считается на GPU через Metal.
import Metal
import Foundation
let src = """
#include <metal_stdlib>
using namespace metal;
constant float G=9.81; constant uint T=32;
struct P{uint ns,nc,tx; float D,dt,t,zb,wb,s0,q; uint nsrc;};
inline float2 vel(float4 a){ if(a.x<1e-3) return 0; float h=a.x; float2 v=a.yz/max(h,0.02f)*min(1.f,h/0.02f+0.0f); float m=length(v); return m>60?v*(60/m):v; }
// поток через грань вдоль нормали; возвращает (масса, импульс норм., импульс касат.) для левой ячейки и поправку для правой
inline void face(float4 L,float4 R,float2 vl,float2 vr,thread float3&F,thread float&srcL,thread float&srcR){
  F=0;srcL=0;srcR=0; if(L.x<1e-4&&R.x<1e-4) return;
  float el=L.x+L.w,er=R.x+R.w; float zf=min(max(L.w,R.w),min(el,er));
  float hl=max(0.f,min(el-zf,L.x)),hr=max(0.f,min(er-zf,R.x));
  float cl=sqrt(G*hl),cr=sqrt(G*hr); float ul=vl.x,ur=vr.x;
  if(hl>1e-5||hr>1e-5){
    float us=.5f*(ul+ur)+cl-cr, cs=.5f*(cl+cr)+.25f*(ul-ur); cs=max(cs,0.f);
    float sl=hl<=1e-5?ur-2*cr:min(ul-cl,us-cs), sr=hr<=1e-5?ul+2*cl:max(ur+cr,us+cs);
    float3 ql=float3(hl,hl*ul,hl*vl.y),qr=float3(hr,hr*ur,hr*vr.y);
    float3 fl=float3(ql.y,ql.y*ul+.5f*G*hl*hl,ql.y*vl.y),fr=float3(qr.y,qr.y*ur+.5f*G*hr*hr,qr.y*vr.y);
    if(sl>=0) F=fl; else if(sr<=0) F=fr; else {
      F=(sr*fl-sl*fr+sl*sr*(qr-ql))/(sr-sl);
      float den=hr*(ur-sr)-hl*(ul-sl); float sm=abs(den)>1e-8?(sl*hr*(ur-sr)-sr*hl*(ul-sl))/den:0.f;
      F.z=F.x*(sm>=0?vl.y:vr.y);
    }
  }
  srcL=.5f*G*(L.x+hl)*(zf-L.w); srcR=.5f*G*(R.x+hr)*(zf-R.w);
}
kernel void step(device const float4*A[[buffer(0)]],device float4*B[[buffer(1)]],device const float*mn[[buffer(2)]],device const float*body[[buffer(3)]],
 device const float*ds[[buffer(4)]],device const uint*list[[buffer(5)]],constant P&p[[buffer(6)]],device const float*bed[[buffer(7)]],uint id[[thread_position_in_grid]]){
  uint tl=list[id>>10],l=id&1023; uint i=(tl%p.tx)*T+(l&31),j=(tl/p.tx)*T+(l>>5); uint k=j*p.ns+i;
  float4 C=A[k]; float4 W=i>0?A[k-1]:C,E=i<p.ns-1?A[k+1]:C,S=j>0?A[k-p.ns]:C,N=j<p.nc-1?A[k+p.ns]:C;
  float nb=C.w; if(body[k]>bed[k]) nb=max(bed[k],min(body[k],p.zb+max(0.f,abs(ds[k]-p.s0)-.5f*p.wb)/.7f));
  if(C.x<1e-4&&W.x<1e-4&&E.x<1e-4&&S.x<1e-4&&N.x<1e-4){B[k]=float4(C.x,0,0,nb);return;}
  float2 vc=vel(C),vw=vel(W),ve=vel(E),vs=vel(S),vn=vel(N); float3 f; float a,b; float3 q=C.xyz; float r=p.dt/p.D;
  face(C,E,vc,ve,f,a,b); q-=r*float3(f.x,f.y+a,f.z);
  face(W,C,vw,vc,f,a,b); q+=r*float3(f.x,f.y+b,f.z);
  face(C,N,vc.yx,vn.yx,f,a,b); q-=r*float3(f.x,f.z,f.y+a);
  face(S,C,vs.yx,vc.yx,f,a,b); q+=r*float3(f.x,f.z,f.y+b);
  float h=max(q.x,0.f); if(h<1e-3) {B[k]=float4(h,0,0,nb);return;}
  float m=length(q.yz); float n=mn[k]; q.yz/=1+p.dt*G*n*n*m/pow(h,7.f/3.f);
  B[k]=float4(h,q.y,q.z,nb);
}
kernel void source(device float4*B[[buffer(0)]],device const uint*ci[[buffer(1)]],device const float*cq[[buffer(2)]],constant P&p[[buffer(6)]],uint id[[thread_position_in_grid]]){ B[ci[id]].x+=cq[id]*p.dt; }
kernel void stat(device const float4*A[[buffer(0)]],device float2*tm[[buffer(1)]],device float4*mx[[buffer(2)]],device float2*dir[[buffer(3)]],device const float*h0[[buffer(4)]],
 device const uint*list[[buffer(5)]],constant P&p[[buffer(6)]],uint id[[thread_position_in_grid]]){
  uint tl=list[id]; float hm=0,sm=0;
  for(uint l=0;l<1024;l++){ uint k=((tl/p.tx)*T+(l>>5))*p.ns+(tl%p.tx)*T+(l&31); float4 a=A[k]; if(a.x<1e-4) continue;
    float2 v=vel(a); float s=length(v); hm=max(hm,a.x); if(a.x>1e-3) sm=max(sm,s+sqrt(G*a.x));
    float4 m=mx[k]; if(m.z<0&&a.x>h0[k]+.15f) m.z=p.t; if(a.x>m.x){m.x=a.x;m.w=p.t;} if(a.x>.1f) m.y=max(m.y,s); mx[k]=m; dir[k]+=a.yz*p.q; }
  tm[tl]=float2(hm,sm);
}
"""
struct P{var ns:UInt32=0,nc:UInt32=0,tx:UInt32=0;var D:Float=0,dt:Float=0,t:Float=0,zb:Float=0,wb:Float=0,s0:Float=0,q:Float=0;var nsrc:UInt32=0}
setvbuf(stdout,nil,_IOLBF,0)
let a=CommandLine.arguments // work D mode(warm|flood) hours outdir
let work=a[1],Dn=Int(a[2])!,mode=a[3],hours=Double(a[4])!,outdir=a[5]
let js=try JSONSerialization.jsonObject(with:Data(contentsOf:URL(fileURLWithPath:"\(work)/g\(Dn).json"))) as! [String:Any]
let ns=js["ns"] as! Int,nc=js["nc"] as! Int,N=ns*nc,tx=ns/32,ty=nc/32
let dev=MTLCreateSystemDefaultDevice()!,lib=try dev.makeLibrary(source:src,options:nil),Q=dev.makeCommandQueue()!
func pipe(_ n:String)->MTLComputePipelineState{try! dev.makeComputePipelineState(function:lib.makeFunction(name:n)!)}
let pStep=pipe("step"),pSrc=pipe("source"),pStat=pipe("stat")
func buf(_ n:Int)->MTLBuffer{let b=dev.makeBuffer(length:n,options:.storageModeShared)!;memset(b.contents(),0,n);return b}
func load(_ n:String)->MTLBuffer{let d=try! Data(contentsOf:URL(fileURLWithPath:"\(work)/g\(Dn)_\(n).bin"));precondition(d.count==N*4,n);return d.withUnsafeBytes{dev.makeBuffer(bytes:$0.baseAddress!,length:d.count,options:.storageModeShared)!}}
let bed=load("bed"),body=load("body"),ds=load("dams"),mn=load("mann"),h0b=load("h0")
var A=buf(N*16),B=buf(N*16);let mx=buf(N*16),dir=buf(N*8),tm=buf(tx*ty*8),list=buf(tx*ty*4)
let fb=bed.contents().bindMemory(to:Float.self,capacity:N),fo=body.contents().bindMemory(to:Float.self,capacity:N),fh=h0b.contents().bindMemory(to:Float.self,capacity:N)
let warmFile="\(work)/g\(Dn)_warm.bin"
var warm=[Float](repeating:0,count:N*3)
if mode=="flood"{let d=try Data(contentsOf:URL(fileURLWithPath:warmFile));_=warm.withUnsafeMutableBytes{d.copyBytes(to:$0)}}
let mp=mx.contents().bindMemory(to:SIMD4<Float>.self,capacity:N)
for b in [A,B]{let p=b.contents().bindMemory(to:SIMD4<Float>.self,capacity:N)
 for k in 0..<N{let z=max(fb[k],fo[k]);var s=SIMD4<Float>(0,0,0,z)
  if mode=="flood"{s.x=warm[k*3];s.y=warm[k*3+1];s.z=warm[k*3+2];if fh[k]>0{s.x=fh[k];s.y=0;s.z=0}}; p[k]=s;mp[k]=SIMD4(0,0,-1,0)}}
if mode=="flood"{let p=A.contents().bindMemory(to:SIMD4<Float>.self,capacity:N);for k in 0..<N{fh[k]=p[k].x}} else {for k in 0..<N{fh[k]=0}}
// притоки: файл sources.json [[i,j,Q],...] уже в ячейках сетки
let sj=try JSONSerialization.jsonObject(with:Data(contentsOf:URL(fileURLWithPath:"\(work)/g\(Dn)_src.json"))) as! [[Double]]
var ci=[UInt32](),cq=[Float]();let Df=Float(Dn)
for s in sj where !(mode=="warm"&&s[3]>0){ci.append(UInt32(Int(s[1])*ns+Int(s[0])));cq.append(Float(s[2])/(Df*Df))}
let bci=dev.makeBuffer(bytes:ci,length:ci.count*4,options:.storageModeShared)!,bcq=dev.makeBuffer(bytes:cq,length:cq.count*4,options:.storageModeShared)!
// брешь: Froehlich (2008), внутренний размыв (Ko=1): средняя ширина ~312 м, откосы 0,7:1, время развития 1,69 ч
let tf=6080.0,zEnd:Float=747,wEnd:Float=208,zStart:Float=887.5,s0:Float=300
func breach(_ t:Double)->(Float,Float){if mode=="warm"{return (2000,0)};let p=Float(0.5*(1-cos(Double.pi*min(1,t/tf))));return (zStart+(zEnd-zStart)*p,24+(wEnd-24)*p)}
var outs=[Double]();var tt=0.0
while tt<=hours*3600+1{outs.append(tt);tt+=tt<4*3600-1 ? 120:(tt<12*3600-1 ? 300:600)}
if mode=="warm"{outs=[hours*3600]}
try? FileManager.default.createDirectory(atPath:outdir,withIntermediateDirectories:true)
let lp=list.contents().bindMemory(to:UInt32.self,capacity:tx*ty),tp=tm.contents().bindMemory(to:SIMD2<Float>.self,capacity:tx*ty)
var p=P();p.ns=UInt32(ns);p.nc=UInt32(nc);p.tx=UInt32(tx);p.D=Df;p.s0=s0;p.nsrc=UInt32(ci.count)
func stat(_ n:Int,_ ids:Bool){let c=Q.makeCommandBuffer()!,e=c.makeComputeCommandEncoder()!;e.setComputePipelineState(pStat)
 for (i,b) in [A,tm,mx,dir,h0b,list].enumerated(){e.setBuffer(b,offset:0,index:i)};e.setBytes(&p,length:MemoryLayout<P>.stride,index:6)
 e.dispatchThreads(MTLSize(width:n,height:1,depth:1),threadsPerThreadgroup:MTLSize(width:32,height:1,depth:1));e.endEncoding();c.commit();c.waitUntilCompleted()}
for i in 0..<(tx*ty){lp[i]=UInt32(i)};p.q=0;stat(tx*ty,true)
var t=0.0,oi=0,steps=0,wall=Date(),cells=0.0;var hydro=[[Double]]();let K=32
func rebuild()->(Int,Float){var act=[Bool](repeating:false,count:tx*ty),sm:Float=0
 for j in 0..<ty{for i in 0..<tx{let m=tp[j*tx+i];sm=max(sm,m.y);if m.x>5e-4{for dj in -1...1{for di in -1...1{let a=i+di,b=j+dj;if a>=0&&b>=0&&a<tx&&b<ty{act[b*tx+a]=true}}}}}}
 for c in ci{act[(Int(c)/ns/32)*tx+(Int(c)%ns)/32]=true}
 var n=0;for i in 0..<(tx*ty) where act[i]{lp[n]=UInt32(i);n+=1};return(n,sm)}
func volume()->(Double,Double){let q=A.contents().bindMemory(to:SIMD4<Float>.self,capacity:N);var v=0.0,r=0.0;for j in 0..<nc{for i in 0..<ns{let h=Double(q[j*ns+i].x);if h>0{v+=h;if fh[j*ns+i]>0&&i>resI&&fb[j*ns+i]<900{r+=h}}}};return(v*Double(Dn*Dn)/1e9,r*Double(Dn*Dn)/1e9)}
let resI=Int((js["res_i"] as? Double) ?? 0)
while oi<outs.count{
 let (n,sm)=rebuild();var dt=0.40*Double(Dn)/Double(max(sm,4)*1.06)
 let rem=outs[oi]-t;var k=K
 if rem<=dt*Double(K){k=max(1,Int((rem/dt).rounded(.up)));dt=max(rem,1e-6)/Double(k)}
 if rem>1e-6{
  p.dt=Float(dt);let (zb,wb)=breach(t+dt*Double(k));p.zb=zb;p.wb=wb
  let c=Q.makeCommandBuffer()!
  for _ in 0..<k{let e=c.makeComputeCommandEncoder()!;e.setComputePipelineState(pStep)
   for (i,b) in [A,B,mn,body,ds,list].enumerated(){e.setBuffer(b,offset:0,index:i)};e.setBuffer(bed,offset:0,index:7);e.setBytes(&p,length:MemoryLayout<P>.stride,index:6)
   e.dispatchThreads(MTLSize(width:n*1024,height:1,depth:1),threadsPerThreadgroup:MTLSize(width:min(512,pStep.maxTotalThreadsPerThreadgroup),height:1,depth:1))
   if !ci.isEmpty{e.setComputePipelineState(pSrc);e.setBuffer(B,offset:0,index:0);e.setBuffer(bci,offset:0,index:1);e.setBuffer(bcq,offset:0,index:2);e.dispatchThreads(MTLSize(width:ci.count,height:1,depth:1),threadsPerThreadgroup:MTLSize(width:ci.count>32 ? 32:ci.count,height:1,depth:1))}
   e.endEncoding();swap(&A,&B)}
  c.commit();c.waitUntilCompleted();if let er=c.error{print("GPU error",er);exit(2)}
  t+=dt*Double(k);steps+=k;cells+=Double(n)*1024*Double(k)
 }
 p.t=Float(t);p.q=Float(dt*Double(k));stat(n,false)
 if t>=outs[oi]-1e-3{
  let q=A.contents().bindMemory(to:SIMD4<Float>.self,capacity:N)
  if mode=="flood"{
   var hh=[Float16](repeating:0,count:N),vv=[UInt8](repeating:0,count:N)
   for k in 0..<N{let s=q[k];if s.x>0.01{hh[k]=Float16(s.x);let v=(s.y*s.y+s.z*s.z).squareRoot()/s.x;vv[k]=UInt8(min(255,v*5))}}
   try hh.withUnsafeBytes{try Data($0).write(to:URL(fileURLWithPath:String(format:"%@/h_%04d.bin",outdir,oi)))}
   try vv.withUnsafeBytes{try Data($0).write(to:URL(fileURLWithPath:String(format:"%@/v_%04d.bin",outdir,oi)))}
  }
  let (v,r)=volume();hydro.append([t,v,r]);
  if oi%15==0||oi==outs.count-1{print(String(format:"t=%6.2fч шаг=%d dt=%.2f плиток=%d Vобщ=%.3f Vвдхр=%.3f km3 vmax+c=%.0f | %.0f c, %.2f млрд яч/с",t/3600,steps,dt,n,v,r,sm,-wall.timeIntervalSinceNow,cells / -wall.timeIntervalSinceNow/1e9))}
  oi+=1
 }}
if mode=="warm"{let q=A.contents().bindMemory(to:SIMD4<Float>.self,capacity:N);for k in 0..<N{warm[k*3]=q[k].x;warm[k*3+1]=q[k].y;warm[k*3+2]=q[k].z};try warm.withUnsafeBytes{try Data($0).write(to:URL(fileURLWithPath:warmFile))}}
else{try Data(bytes:mx.contents(),count:N*16).write(to:URL(fileURLWithPath:"\(outdir)/max.bin"));try Data(bytes:dir.contents(),count:N*8).write(to:URL(fileURLWithPath:"\(outdir)/dir.bin"))
 try JSONSerialization.data(withJSONObject:["times":outs,"hydro":hydro,"tf":tf,"zEnd":Double(zEnd),"zStart":Double(zStart),"wEnd":Double(wEnd),"wStart":24.0,"s0":Double(s0)]).write(to:URL(fileURLWithPath:"\(outdir)/meta.json"))}
print("готово",steps,"шагов")
