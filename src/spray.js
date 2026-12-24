import * as THREE from 'three';
import { COMMON } from './shaders.js';
// Водяная пыль над прораном: мягкие спрайты, плотность зависит от расхода.
export class Spray {
  constructor(scene, U, n) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
    this.u = { uTm: { value: 0 }, uPow: { value: 0 } };
    this.m = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, uniforms: { ...U, ...this.u }, vertexShader: /* glsl */`${COMMON}
uniform mat4 viewMatrix,projectionMatrix; uniform vec2 uDamA,uDamT,uDamN; uniform float uS0,uWb,uZb,uTm,uPow; in vec3 position; in vec4 aS; out vec2 vP; out float vA; out float vR; out vec3 vW;
void main(){ float l=fract(aS.x+uTm*(.10+.09*aS.y)); float along=mix(20.,860.,pow(l,.85)); float side=(aS.z-.5)*(uWb*.95+40.+along*.45); vec2 q=uDamA+uDamT*(uS0+side)+uDamN*along; float sz=mix(26.,120.,l)*(.6+aS.w*.8)*(.5+uPow*.6);
 float y=mix(min(uZb,880.)+45.,752.,smoothstep(0.,.34,l))+18.+sin(l*3.14)*(24.+75.*aS.w)*uPow; vec3 w=vec3(q.x,y,q.y); vec4 v=viewMatrix*vec4(w,1.); v.xy+=position.xy*sz; vP=position.xy; vR=aS.w*6.28; vW=w; vA=uPow*smoothstep(0.,.12,l)*(1.-smoothstep(.35,1.,l))*.105; gl_Position=projectionMatrix*v; }`,
      fragmentShader: /* glsl */`${COMMON}
uniform sampler2D uWaves; in vec2 vP; in float vA,vR; in vec3 vW; out vec4 o; void main(){ float r=length(vP); if(r>1.) discard; vec2 u=mat2(cos(vR),-sin(vR),sin(vR),cos(vR))*vP*.16+vR; float n=texture(uWaves,u).b*.7+texture(uWaves,u*2.3).b*.5; float a=vA*smoothstep(1.,.15,r)*clamp(n*2.6-.55,0.,1.9); o=vec4(finish(haze(vec3(.74,.67,.56),vW)),a); }` }));
    this.m.frustumCulled = false; this.m.renderOrder = 2e9; scene.add(this.m);
  }
  update(dt, pow) { this.u.uTm.value += dt; this.u.uPow.value = pow; this.m.visible = pow > 0.02; }
}
