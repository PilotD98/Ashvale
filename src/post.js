// Post-processing chain (Medium and High; Low renders straight to the screen).
//   scene -> [High: ambient occlusion] -> bloom -> [High: sun shafts] -> tone map + colour grade + vignette -> FXAA
// The scene is rendered in linear HDR; the grade pass does the ACES tone mapping the renderer would
// otherwise do, so glow and shafts are added before highlights are compressed.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { LOWQ, HIGHQ } from './quality.js';
import { GFX } from './textures.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, exposure: { value: 1 }, vignette: { value: 0.32 }, sat: { value: 1.07 }, tint: { value: new THREE.Vector3(1, 1, 1) } },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float exposure, vignette, sat; uniform vec3 tint; varying vec2 vUv;
    // ACES filmic fit (same curve as the renderer's ACESFilmicToneMapping)
    vec3 RRTAndODTFit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 aces(vec3 color) {
      const mat3 inM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
      const mat3 outM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
      color *= exposure / 0.6; color = inM * color; color = RRTAndODTFit(color); color = outM * color; return clamp(color, 0.0, 1.0);
    }
    void main(){
      vec3 c = aces(texture2D(tDiffuse, vUv).rgb);
      // filmic grade: a touch more saturation, cool shadows and warm highlights, a gentle S-curve
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, sat);
      c *= mix(vec3(0.96, 0.99, 1.05), vec3(1.04, 1.01, 0.96), smoothstep(0.0, 0.7, l)) * tint;
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
      vec2 q = vUv - 0.5; c *= 1.0 - vignette * smoothstep(0.25, 0.95, dot(q, q) * 2.0);
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(0.41666)) - 0.055, step(vec3(0.0031308), c));     // linear -> sRGB
      c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;     // dither out banding in the sky
      gl_FragColor = vec4(c, 1.0);
    }`,
};
// light shafts: streaks of the bright sky around the sun, cut by whatever stands in front of it
const ShaftShader = {
  uniforms: { tDiffuse: { value: null }, sunPos: { value: new THREE.Vector2(0.5, 0.5) }, strength: { value: 0 }, tint: { value: new THREE.Color(1, 0.9, 0.7) }, aspect: { value: 1 } },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 sunPos; uniform float strength, aspect; uniform vec3 tint; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = sunPos - vUv, st = d / 26.0;
      vec2 p = vUv + st * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float acc = 0.0, w = 1.0;
      for (int i = 0; i < 24; i++) {
        vec3 s = texture2D(tDiffuse, clamp(p, 0.001, 0.999)).rgb;
        acc += smoothstep(1.4, 6.0, max(max(s.r, s.g), s.b)) * w; w *= 0.965; p += st;
      }
      float fall = 1.0 - smoothstep(0.0, 0.85, length(d * vec2(aspect, 1.0)));
      c.rgb += tint * (acc / 24.0) * strength * fall;
      gl_FragColor = c;
    }`,
};

export function buildPost(renderer, scene, camera) {
  if (LOWQ) return null;
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  let gtao = null, shafts = null;
  if (HIGHQ) {
    // ambient occlusion from the scene's own depth buffer (no second scene render, and it sees cut-out leaves and swaying grass as drawn)
    for (const rt of [composer.renderTarget1, composer.renderTarget2]) rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height);
    gtao = new GTAOPass(scene, camera, composer.renderTarget1.width, composer.renderTarget1.height, undefined,
      { radius: 0.7, distanceExponent: 1.4, thickness: 1.0, scale: 1.15, samples: 12, distanceFallOff: 1, screenSpaceRadius: false }, { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 8 });
    // use the scene pass's depth instead of the pass's own normal/depth pre-render (that would draw the whole scene a second time)
    gtao._renderGBuffer = false;
    for (const m of [gtao.gtaoMaterial, gtao.pdMaterial]) { m.defines.NORMAL_VECTOR_TYPE = 0; m.defines.DEPTH_SWIZZLING = 'x'; m.uniforms.tNormal.value = null; m.needsUpdate = true; }
    gtao.blendIntensity = 0.8;
    composer.addPass(gtao);
  }
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.36, 0.5, 2.2));
  if (HIGHQ) { shafts = new ShaderPass(ShaftShader); shafts.enabled = false; composer.addPass(shafts); }
  const grade = new ShaderPass(GradeShader); composer.addPass(grade);
  const fxaa = new ShaderPass(FXAAShader); composer.addPass(fxaa);
  const V = new THREE.Vector3(), D = new THREE.Vector3();
  const post = {
    composer, grade, gtao, shafts,
    setSize(w, h) {
      composer.setSize(w, h);
      const pr = renderer.getPixelRatio(); fxaa.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
      if (shafts) shafts.uniforms.aspect.value = w / h;
    },
    render() {
      grade.uniforms.exposure.value = renderer.toneMappingExposure;
      if (gtao) {
        const d = composer.readBuffer.depthTexture;        // the buffer the scene pass is about to fill
        gtao.gtaoMaterial.uniforms.tDepth.value = d; gtao.pdMaterial.uniforms.tDepth.value = d;
      }
      if (shafts) {
        camera.getWorldDirection(D);
        const s = GFX.sunDir.value, facing = D.dot(s), k = GFX.shaft.value * smoothstep(0.02, 0.2, s.y) * smoothstep(0.25, 0.6, facing);
        shafts.enabled = k > 0.01;
        if (shafts.enabled) {
          V.copy(s).multiplyScalar(400).add(camera.position).project(camera);
          shafts.uniforms.sunPos.value.set(V.x * 0.5 + 0.5, V.y * 0.5 + 0.5); shafts.uniforms.strength.value = k * 0.55;
          shafts.uniforms.tint.value.copy(GFX.sunCol.value).multiplyScalar(0.35);
        }
      }
      composer.render();
    },
  };
  post.setSize(innerWidth, innerHeight);
  return post;
}
const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
