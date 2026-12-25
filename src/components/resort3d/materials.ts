import * as THREE from "three";
import { POND, type PoolShape } from "@/lib/resort-layout";
import type { Surface } from "./kit";
import type { ResortTextures } from "./textures";

/** One clock shared by water, foliage and highlights. */
export const uTime = { value: 0 };

export const SUN = new THREE.Vector3(-0.62, 0.56, 0.52).normalize();

/** Gentle wind for anything leafy; stronger the higher the vertex is. */
function sway(material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial, instanced: boolean, amount: number) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        ${instanced ? "vec3 wp = instanceMatrix[3].xyz;" : "vec3 wp = position;"}
        float w = ${instanced ? "position.y * 0.14" : "clamp(position.y, 0.0, 1.0)"};
        transformed.x += sin(uTime * 1.1 + wp.x * 0.35 + position.y * 0.5) * w * ${amount.toFixed(3)};
        transformed.z += cos(uTime * 0.9 + wp.z * 0.4 + position.x * 0.6) * w * ${amount.toFixed(3)};`,
      );
  };
  material.customProgramCacheKey = () => `sway-${instanced}-${amount}`;
  return material;
}

export function createMaterials(t: ResortTextures, rich: boolean) {
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...p });
  const bump = (map: THREE.Texture, scale: number) => (rich ? { bumpMap: map, bumpScale: scale } : {});
  const foliage = (map: THREE.Texture) => ({ map, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72, alphaToCoverage: true, envMapIntensity: 0.55 });
  const surfaces: Record<Surface, THREE.MeshStandardMaterial> = {
    grass: std({ map: t.grass, roughness: 0.95, envMapIntensity: 0.4 }),
    paving: std({ map: t.paving, roughness: 0.82, ...bump(t.paving, 1.2) }),
    wood: std({ map: t.wood, roughness: 0.62, ...bump(t.wood, 1) }),
    thatch: std({ map: t.thatch, roughness: 0.94, ...bump(t.thatch, 2.4) }),
    plaster: std({ map: t.plaster, roughness: 0.86, side: THREE.DoubleSide }),
    stone: std({ map: t.stone, roughness: 0.9, ...bump(t.stone, 2) }),
    fabric: std({ roughness: 0.9, side: THREE.DoubleSide }),
    metal: std({ roughness: 0.28, metalness: 0.9 }),
    glass: std({ roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.34, envMapIntensity: 1.5 }),
    glow: std({ roughness: 0.5, emissive: "#ffc877", emissiveIntensity: 0.72 }),
    paint: std({ roughness: 0.26, metalness: 0.35, envMapIntensity: 1.2 }),
    leaves: sway(std(foliage(t.leaves)), false, 0.05) as THREE.MeshStandardMaterial,
    blossom: sway(std(foliage(t.blossom)), false, 0.05) as THREE.MeshStandardMaterial,
  };
  return {
    surfaces,
    trunk: new THREE.MeshStandardMaterial({ map: t.plaster, color: "#8d7a5e", roughness: 0.95 }),
    palm: sway(new THREE.MeshStandardMaterial({ ...foliage(t.frond), color: "#fbf6c4" }), true, 0.16) as THREE.MeshStandardMaterial,
    tree: sway(new THREE.MeshStandardMaterial({ ...foliage(t.leaves), color: "#dbe6c0" }), true, 0.07) as THREE.MeshStandardMaterial,
    hills: new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }),
    contact: new THREE.MeshBasicMaterial({ map: t.contact, transparent: true, depthWrite: false, opacity: 0.62, polygonOffset: true, polygonOffsetFactor: -2 }),
    sign: new THREE.MeshStandardMaterial({ map: t.sign, roughness: 0.55 }),
  };
}

const NOISE = /* glsl */ `
  float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
  float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
  float caustic(vec2 p, float t){
    float k = 0.; vec2 q = p;
    for (int i=0;i<3;i++){ float fi=float(i);
      q += vec2(sin(q.y*1.7+t*(.6+fi*.12)+fi), cos(q.x*1.6-t*(.5+fi*.1)))*.42;
      k += abs(sin(q.x+q.y*.6+fi*1.3))*.34; }
    return pow(1.-clamp(k,0.,1.), 2.6);
  }`;

/**
 * Physically lit water surface. The pool floor (tiles, depth, moving light) is
 * computed in the shader, so no extra passes or transparent layers are needed.
 */
export function waterMaterial(kind: "pool" | "pond", shape?: PoolShape, rich = true) {
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: kind === "pool" ? 0.07 : 0.12, metalness: 0, envMapIntensity: kind === "pool" ? 0.85 : 1.1 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.uniforms.uBox = { value: new THREE.Vector4(...(shape ? [...shape.center, ...shape.half] : [0, 0, 1, 1])) };
    shader.uniforms.uRadius = { value: shape?.radius ?? 0 };
    shader.uniforms.uLobe = { value: new THREE.Vector3(...(shape?.lobe ? [...shape.lobe.center, shape.lobe.radius] : [0, 0, 0])) };
    shader.uniforms.uPond = { value: new THREE.Vector3(POND.center[0], POND.center[1], POND.radius) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vW;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vW; uniform float uTime; uniform vec4 uBox; uniform float uRadius; uniform vec3 uLobe; uniform vec3 uPond;
        ${NOISE}
        float waves(vec2 p){ return vnoise(p*1.5+vec2(uTime*.35,uTime*.22)) + .5*vnoise(p*3.4-vec2(uTime*.5,-uTime*.3)) + .22*vnoise(p*8.+uTime*.8); }
        vec2 slope(vec2 p){ float e=.07; float a=waves(p); return vec2(a-waves(p+vec2(e,0)), a-waves(p+vec2(0,e)))/e; }`,
      )
      .replace(
        "#include <color_fragment>",
        kind === "pool"
          ? /* glsl */ `
        vec2 sl = slope(vW.xz);
        vec2 q = abs(vW.xz-uBox.xy)-uBox.zw+uRadius;
        float d = -(length(max(q,0.))+min(max(q.x,q.y),0.)-uRadius);
        if (uLobe.z>0.) d = max(d, min(uLobe.z-length(vW.xz-uLobe.xy), 1.1));
        float depth = smoothstep(.05, 2.5, d);
        vec2 fl = vW.xz + sl*(.05+.2*depth);
        vec2 tile = abs(fract(fl*2.2)-.5);
        float grout = smoothstep(.455,.5,max(tile.x,tile.y))*(1.-.55*depth);
        vec3 shallow = vec3(.17,.62,.64), deep = vec3(.012,.24,.32);
        vec3 col = mix(shallow, deep, depth*.86);
        col *= .95+.1*h21(floor(fl*2.2));
        col = mix(col, col*1.16+.03, grout*.5);
        float c = caustic(fl*1.5, uTime);
        col += c*vec3(.16,.30,.26)*(.85-.45*depth);
        col = mix(col, vec3(.78,.95,.92), smoothstep(.18,.0,d)*.3);
        diffuseColor.rgb = col;`
          : /* glsl */ `
        vec2 sl = slope(vW.xz*.8)*.5;
        vec2 pp = vW.xz-uPond.xy; float an = atan(pp.y,pp.x);
        float edge = uPond.z*(1.+.13*sin(2.*an+.9)+.07*sin(3.*an+2.1)) - length(pp);
        vec3 col = mix(vec3(.23,.31,.16), vec3(.025,.105,.09), smoothstep(.0,2.4,edge));
        col += caustic((vW.xz+sl)*.9,uTime*.6)*vec3(.05,.08,.04);
        diffuseColor.rgb = col;`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `vec3 wn = normalize(vec3(sl.x*${kind === "pool" ? ".09" : ".07"}, 1., sl.y*${kind === "pool" ? ".09" : ".07"}));
        normal = normalize((viewMatrix*vec4(wn,0.)).xyz);`,
      );
    if (!rich) shader.fragmentShader = shader.fragmentShader.replace("+ .22*vnoise(p*8.+uTime*.8)", "");
  };
  m.customProgramCacheKey = () => `water-${kind}-${rich}`;
  return m;
}

export function skyMaterial(clouds: boolean) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { sun: { value: SUN }, uTime },
    vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: /* glsl */ `
      varying vec3 d; uniform vec3 sun; uniform float uTime;
      ${NOISE}
      void main(){
        vec3 n = normalize(d); float h = max(n.y, 0.);
        vec3 c = mix(vec3(.93,.86,.72), vec3(.55,.74,.80), smoothstep(0.,.2,h));
        c = mix(c, vec3(.20,.45,.62), smoothstep(.12,.8,h));
        float s = max(dot(n, sun), 0.);
        c += vec3(1.,.80,.5)*(pow(s,6.)*.18 + pow(s,60.)*.35) + vec3(1.,.92,.75)*smoothstep(.9992,.9997,s)*4.;
        ${clouds ? "vec2 p = n.xz/(n.y+.12)*1.3 + uTime*.004; float f = vnoise(p)*.55+vnoise(p*2.1)*.28+vnoise(p*4.3)*.14+vnoise(p*9.)*.07; c = mix(c, vec3(1.,.97,.92), smoothstep(.52,.85,f)*smoothstep(.02,.25,n.y)*.75);" : ""}
        c = mix(c, vec3(.30,.36,.22), smoothstep(.02,-.12,n.y));
        gl_FragColor = vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Champagne outline that glows around the selected facility. */
export function highlightMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime, uSize: { value: new THREE.Vector2(1, 1) }, uOpacity: { value: 0 } },
    vertexShader: "varying vec2 p; uniform vec2 uSize; void main(){ p = position.xz*(uSize+3.); gl_Position = projectionMatrix*modelViewMatrix*vec4(position*vec3(uSize.x+3.,1.,uSize.y+3.),1.); }",
    fragmentShader: /* glsl */ `
      varying vec2 p; uniform vec2 uSize; uniform float uTime; uniform float uOpacity;
      void main(){
        vec2 q = abs(p)-uSize*.5+1.6-.35; float d = length(max(q,0.))+min(max(q.x,q.y),0.)-1.6;
        float line = smoothstep(.09,.02,abs(d));
        float glow = exp(-abs(d)*2.4)*.26*(.8+.2*sin(uTime*2.));
        gl_FragColor = vec4(vec3(1.,.86,.58)*1.15, (line*.85+glow)*uOpacity);
        #include <colorspace_fragment>
      }`,
  });
}
