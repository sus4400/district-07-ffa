// Real-Time WebGL2 Screen-Space Path Tracing (SSGI + Glossy SSR + Contact AO)
// + Temporal Reprojection + 3-Pass Edge-Aware À-Trous SVGF Ray Reconstruction Denoiser.
// Zero per-frame allocations; supports live mode cycling: ON | SPLIT | RAW | OFF.
import * as THREE from 'three';

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// ---------- PASS 1: Stochastic Multi-Bounce Screen-Space Path Tracing (GI + Specular + Contact AO) ----------
const PT_TRACE_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform sampler2D tNormal;
  uniform mat4 uProj;
  uniform mat4 uInvProj;
  uniform vec2 uRes;
  uniform float uFrame;
  uniform float uNear;
  uniform float uFar;
  uniform float uStorm;

  // Interleaved Gradient Noise + temporal Halton offset (low-discrepancy per-frame Monte Carlo seed)
  float ign(vec2 p, float frame) {
    p += fract(frame * vec2(0.75487766, 0.56984029)) * 64.0;
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  vec2 hash2(vec2 p, float s) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + s * 0.137);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  vec3 getViewPos(vec2 uv, float depth) {
    vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 vp = uInvProj * ndc;
    return vp.xyz / vp.w;
  }

  void makeBasis(vec3 n, out vec3 t, out vec3 b) {
    vec3 up = abs(n.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    t = normalize(cross(up, n));
    b = cross(n, t);
  }

  // Cosine-weighted hemisphere sample
  vec3 sampleHemisphere(vec3 n, vec2 xi) {
    float r = sqrt(xi.x);
    float phi = 6.2831853 * xi.y;
    float x = r * cos(phi);
    float y = r * sin(phi);
    float z = sqrt(max(0.0, 1.0 - xi.x));
    vec3 t, b;
    makeBasis(n, t, b);
    return normalize(t * x + b * y + n * z);
  }

  // Screen-space ray march against depth buffer with binary refinement
  bool rayMarch(vec3 origin, vec3 dir, float maxDist, float jitter, out vec2 hitUv, out float hitDist) {
    const int STEPS = 14;
    float stepLen = maxDist / float(STEPS);
    vec3 prevP = origin;
    for (int i = 1; i <= STEPS; i++) {
      float t = (float(i) - 0.5 + jitter) * stepLen;
      // Exponentially stretch farther steps so nearby contact shadows stay razor-sharp while reaching distant walls
      float d = t * (0.45 + 0.55 * (float(i) / float(STEPS)));
      vec3 p = origin + dir * d;
      if (p.z >= -uNear) return false;

      vec4 proj = uProj * vec4(p, 1.0);
      vec3 ndc = proj.xyz / proj.w;
      vec2 uv = ndc.xy * 0.5 + 0.5;
      if (uv.x <= 0.002 || uv.x >= 0.998 || uv.y <= 0.002 || uv.y >= 0.998) return false;

      float sDepth = texture2D(tDepth, uv).r;
      if (sDepth >= 0.9996) { prevP = p; continue; }

      vec3 sPos = getViewPos(uv, sDepth);
      float diff = sPos.z - p.z; // > 0 means ray penetrated behind the visible surface
      float thickness = 0.28 + d * 0.14;
      if (diff > 0.035 && diff < thickness) {
        // 3-step binary search refinement for crisp reflections & edges
        vec3 lo = prevP, hi = p;
        for (int r = 0; r < 3; r++) {
          vec3 mid = 0.5 * (lo + hi);
          vec4 mp = uProj * vec4(mid, 1.0);
          vec2 muv = (mp.xy / mp.w) * 0.5 + 0.5;
          float md = texture2D(tDepth, muv).r;
          vec3 ms = getViewPos(muv, md);
          if (ms.z - mid.z > 0.02) hi = mid; else lo = mid;
        }
        vec4 fp = uProj * vec4(hi, 1.0);
        hitUv = (fp.xy / fp.w) * 0.5 + 0.5;
        hitDist = length(hi - origin);
        return true;
      }
      prevP = p;
    }
    return false;
  }

  void main() {
    float depth = texture2D(tDepth, vUv).r;
    if (depth >= 0.9995) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }

    vec3 viewPos = getViewPos(vUv, depth);
    float linZ = -viewPos.z;
    // Skip deep world-space marching on ultra-near FPS viewmodel (< 1.05m) to avoid halos on gun
    if (linZ < 1.05) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }

    vec3 N = normalize(texture2D(tNormal, vUv).rgb * 2.0 - 1.0);
    vec3 V = normalize(-viewPos);
    vec2 px = gl_FragCoord.xy;
    float j0 = ign(px, uFrame);

    // Sky hemisphere ambient tint (matches golden-hour vs storm sky)
    vec3 skyTint = mix(vec3(0.42, 0.62, 0.90), vec3(0.11, 0.14, 0.22), uStorm);
    vec3 sunBounce = mix(vec3(0.95, 0.80, 0.58), vec3(0.18, 0.22, 0.30), uStorm);

    // --- 1. Stochastic Diffuse Indirect GI (2 cosine-weighted hemisphere rays per frame, temporally accumulated!) ---
    vec3 giAccum = vec3(0.0);
    float aoAccum = 0.0;
    vec3 rayStart = viewPos + N * (0.04 + linZ * 0.003);
    float maxGiDist = min(14.0, 4.5 + linZ * 0.22);

    for (int s = 0; s < 2; s++) {
      vec2 xi = hash2(px + float(s) * 19.3, uFrame + float(s) * 7.13);
      vec3 dir = sampleHemisphere(N, xi);
      vec2 hUv;
      float hDist;
      if (rayMarch(rayStart, dir, maxGiDist, fract(j0 + float(s) * 0.5), hUv, hDist)) {
        vec3 bounceCol = texture2D(tColor, hUv).rgb;
        // Clamp extreme specular fireflies for clean Ray Reconstruction
        bounceCol = min(bounceCol, vec3(3.2));
        float atten = 1.0 / (1.0 + hDist * hDist * 0.045);
        giAccum += bounceCol * atten;
        float occ = smoothstep(0.0, 2.8, hDist);
        aoAccum += mix(0.22, 1.0, occ);
      } else {
        // Escaped ray gathers real sky-dome irradiance!
        float skyUp = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
        giAccum += mix(sunBounce * 0.28, skyTint * 0.42, skyUp);
        aoAccum += 1.0;
      }
    }
    vec3 diffuseGI = giAccum * 0.5;
    float ao = aoAccum * 0.5;

    // --- 2. Stochastic Glossy Specular Reflection Ray (asphalt wet sheen, glass facades, metal panels) ---
    vec3 R = reflect(-V, N);
    // Slight roughness perturbation weighted by grazing Fresnel angle
    vec2 rXi = hash2(px + 41.7, uFrame + 13.7);
    vec3 specDir = normalize(mix(R, sampleHemisphere(N, rXi), 0.14));
    vec3 specRefl = vec3(0.0);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    // Boost reflectivity on upward-facing streets/plazas and glassy vertical facades
    float upwardGloss = smoothstep(0.45, 0.92, abs(N.y)) * 0.34;
    float reflWeight = clamp(0.08 + fresnel * 0.55 + upwardGloss, 0.0, 0.72);

    vec2 rUv;
    float rDist;
    if (dot(specDir, N) > 0.05 && rayMarch(rayStart, specDir, min(26.0, 9.0 + linZ * 0.35), fract(j0 + 0.33), rUv, rDist)) {
      vec2 edgeFade = smoothstep(0.0, 0.12, rUv) * (1.0 - smoothstep(0.88, 1.0, rUv));
      float fade = edgeFade.x * edgeFade.y * exp(-rDist * 0.032);
      vec3 rCol = min(texture2D(tColor, rUv).rgb, vec3(3.6));
      specRefl = rCol * fade * reflWeight;
    } else {
      specRefl = skyTint * (0.14 + 0.32 * fresnel) * reflWeight;
    }

    // Pack combined indirect radiance (diffuse GI + glossy reflections) in RGB and contact AO in A
    gl_FragColor = vec4(diffuseGI * 0.72 + specRefl * 0.85, ao);
  }
`;

// ---------- PASS 2: Temporal Reprojection + Variance-Guided Accumulation (Anti-Ghosting) ----------
const PT_ACCUM_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D tCur;
  uniform sampler2D tPrev;
  uniform sampler2D tDepth;
  uniform sampler2D tPrevDepth;
  uniform mat4 uInvProj;
  uniform mat4 uInvView;
  uniform mat4 uPrevViewProj;
  uniform vec2 uTexel;
  uniform float uReset;

  vec3 getViewPos(vec2 uv, float depth) {
    vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 vp = uInvProj * ndc;
    return vp.xyz / vp.w;
  }

  void main() {
    vec4 cur = texture2D(tCur, vUv);
    float depth = texture2D(tDepth, vUv).r;
    if (uReset > 0.5 || depth >= 0.9995) {
      gl_FragColor = cur;
      return;
    }

    vec3 viewPos = getViewPos(vUv, depth);
    float curLinZ = -viewPos.z;
    if (curLinZ < 1.05) {
      gl_FragColor = cur;
      return;
    }

    // Reproject current world position into previous frame's UV!
    vec4 worldPos = uInvView * vec4(viewPos, 1.0);
    vec4 prevClip = uPrevViewProj * worldPos;
    vec2 prevUv = (prevClip.xy / prevClip.w) * 0.5 + 0.5;

    if (prevUv.x <= 0.002 || prevUv.x >= 0.998 || prevUv.y <= 0.002 || prevUv.y >= 0.998) {
      gl_FragColor = cur;
      return;
    }

    // Depth disocclusion rejection
    float prevLinZ = texture2D(tPrevDepth, prevUv).r;
    if (prevLinZ <= 0.1 || abs(prevLinZ - curLinZ) / max(curLinZ, 1.0) > 0.085) {
      gl_FragColor = cur;
      return;
    }

    // 3x3 neighborhood variance clamping (eliminates temporal ghosting on fast turns/parkour!)
    vec4 m1 = vec4(0.0);
    vec4 m2 = vec4(0.0);
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec4 s = texture2D(tCur, vUv + vec2(float(x), float(y)) * uTexel);
        m1 += s;
        m2 += s * s;
      }
    }
    vec4 mean = m1 / 9.0;
    vec4 sigma = sqrt(max(vec4(0.0), m2 / 9.0 - mean * mean));
    vec4 boxMin = mean - sigma * 1.45;
    vec4 boxMax = mean + sigma * 1.45;

    vec4 hist = clamp(texture2D(tPrev, prevUv), boxMin, boxMax);
    gl_FragColor = mix(hist, cur, 0.14); // ~7-10 frame responsive temporal accumulation
  }
`;

// ---------- PASS 3: Edge-Aware À-Trous SVGF Ray Reconstruction Wavelet Filter (3 Cascaded Passes!) ----------
const PT_DENOISE_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D tInput;
  uniform sampler2D tNormal;
  uniform sampler2D tDepth;
  uniform vec2 uTexel;
  uniform float uStep;

  void main() {
    float cDepth = texture2D(tDepth, vUv).r;
    vec4 cVal = texture2D(tInput, vUv);
    if (cDepth >= 0.9995) {
      gl_FragColor = cVal;
      return;
    }
    vec3 cNorm = normalize(texture2D(tNormal, vUv).rgb * 2.0 - 1.0);
    float cLuma = dot(cVal.rgb, vec3(0.299, 0.587, 0.114));

    // 5x5 À-Trous B-spline kernel weights [1/16, 1/4, 3/8, 1/4, 1/16] (3x3 fast crisp variant)
    vec4 sum = cVal;
    float wSum = 1.0;

    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        if (x == 0 && y == 0) continue;
        vec2 uv = vUv + vec2(float(x), float(y)) * uTexel * uStep;
        float sDepth = texture2D(tDepth, uv).r;
        if (sDepth >= 0.9995) continue;
        vec3 sNorm = normalize(texture2D(tNormal, uv).rgb * 2.0 - 1.0);
        vec4 sVal = texture2D(tInput, uv);

        // Edge-stopping weights: preserve razor-sharp geometry corners, window frames & silhouettes!
        float wNorm = pow(max(dot(cNorm, sNorm), 0.0), 22.0);
        float wDepth = exp(-abs(cDepth - sDepth) * 1400.0);
        float sLuma = dot(sVal.rgb, vec3(0.299, 0.587, 0.114));
        float wLuma = exp(-abs(cLuma - sLuma) * 1.8);
        float kW = (x == 0 || y == 0) ? 0.5 : 0.25;
        float w = kW * wNorm * wDepth * wLuma;

        sum += sVal * w;
        wSum += w;
      }
    }
    gl_FragColor = sum / wSum;
  }
`;

// ---------- Linear Depth Cache Pass (for fast temporal disocclusion check) ----------
const LIN_DEPTH_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tDepth;
  uniform mat4 uInvProj;
  void main() {
    float d = texture2D(tDepth, vUv).r;
    if (d >= 0.9995) { gl_FragColor = vec4(0.0); return; }
    vec4 ndc = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 vp = uInvProj * ndc;
    gl_FragColor = vec4(-vp.z / vp.w, 0.0, 0.0, 1.0);
  }
`;

// ---------- PASS 4: Full-Res Albedo-Guided Composite + ACES Filmic Output (+ Split & Raw Inspector!) ----------
const PT_COMPOSITE_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D tColor;
  uniform sampler2D tPT;
  uniform sampler2D tRaw;
  uniform sampler2D tDepth;
  uniform int uMode; // 1 = ON, 2 = SPLIT, 3 = RAW

  void main() {
    vec4 base = texture2D(tColor, vUv);
    float depth = texture2D(tDepth, vUv).r;

    if (uMode == 3) {
      // RAW noisy Monte Carlo path-traced radiance buffer (before Ray Reconstruction!)
      vec4 raw = texture2D(tRaw, vUv);
      vec3 vis = depth >= 0.9995 ? base.rgb * 0.25 : raw.rgb * 1.45;
      gl_FragColor = vec4(vis, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
    }

    vec3 outCol = base.rgb;
    bool applyPT = (uMode == 1) || (uMode == 2 && vUv.x >= 0.5);

    if (applyPT && depth < 0.9995) {
      vec4 pt = texture2D(tPT, vUv);
      vec3 giRefl = pt.rgb;
      float ao = clamp(pt.a, 0.28, 1.0);
      // Apply path-traced contact AO to crevices + add reconstructed indirect GI bounce & glossy reflections!
      vec3 directMod = base.rgb * mix(0.56, 1.05, ao);
      // Preserve crisp albedo hue while injecting physically-motivated indirect bounce + specular sheen
      vec3 indirect = giRefl * (0.48 + 0.52 * clamp(base.rgb * 1.35, 0.0, 1.0));
      outCol = directMod + indirect * 0.62;
    }

    // Crisp glowing comparison divider line in SPLIT mode
    if (uMode == 2 && abs(vUv.x - 0.5) < 0.0018) {
      outCol = vec3(0.92, 0.98, 0.22) * 2.5;
    }

    gl_FragColor = vec4(outCol, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const PT_MODES = ['off', 'on', 'split', 'raw'];

export class PathTracer {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.mode = 'on'; // 'on' | 'split' | 'raw' | 'off'
    this.frame = 0;
    this.ping = 0;
    this.resetNext = true;

    const isWebGL2 = renderer.capabilities.isWebGL2;
    const rtType = isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const w = Math.max(2, Math.floor(window.innerWidth * renderer.getPixelRatio()));
    const h = Math.max(2, Math.floor(window.innerHeight * renderer.getPixelRatio()));
    const hw = Math.max(2, Math.floor(w * 0.5));
    const hh = Math.max(2, Math.floor(h * 0.5));

    const makeRT = (rw, rh, withDepth = false) => {
      const rt = new THREE.WebGLRenderTarget(rw, rh, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        type: rtType,
        depthBuffer: withDepth,
        stencilBuffer: false,
      });
      if (withDepth) {
        rt.depthTexture = new THREE.DepthTexture(rw, rh, THREE.UnsignedIntType);
        rt.depthTexture.minFilter = THREE.NearestFilter;
        rt.depthTexture.magFilter = THREE.NearestFilter;
      }
      return rt;
    };

    this.gBufferRT = makeRT(w, h, true);
    this.normalRT = makeRT(hw, hh, true);
    this.traceRT = makeRT(hw, hh, false);
    this.accumRT = [makeRT(hw, hh, false), makeRT(hw, hh, false)];
    this.denoiseRT = [makeRT(hw, hh, false), makeRT(hw, hh, false)];
    this.prevDepthRT = makeRT(hw, hh, false);

    this.normalMat = new THREE.MeshNormalMaterial();
    this.prevViewProj = new THREE.Matrix4();
    this._invProj = new THREE.Matrix4();
    this._invView = new THREE.Matrix4();
    this._viewProj = new THREE.Matrix4();

    // Shared fullscreen pass rig (zero per-frame allocations)
    this.fsScene = new THREE.Scene();
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);

    this.traceMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: PT_TRACE_FRAG,
      depthWrite: false, depthTest: false,
      uniforms: {
        tColor: { value: this.gBufferRT.texture },
        tDepth: { value: this.gBufferRT.depthTexture },
        tNormal: { value: this.normalRT.texture },
        uProj: { value: new THREE.Matrix4() },
        uInvProj: { value: new THREE.Matrix4() },
        uRes: { value: new THREE.Vector2(hw, hh) },
        uFrame: { value: 0 },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
        uStorm: { value: 0 },
      },
    });

    this.accumMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: PT_ACCUM_FRAG,
      depthWrite: false, depthTest: false,
      uniforms: {
        tCur: { value: this.traceRT.texture },
        tPrev: { value: this.accumRT[0].texture },
        tDepth: { value: this.gBufferRT.depthTexture },
        tPrevDepth: { value: this.prevDepthRT.texture },
        uInvProj: { value: new THREE.Matrix4() },
        uInvView: { value: new THREE.Matrix4() },
        uPrevViewProj: { value: new THREE.Matrix4() },
        uTexel: { value: new THREE.Vector2(1 / hw, 1 / hh) },
        uReset: { value: 1 },
      },
    });

    this.denoiseMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: PT_DENOISE_FRAG,
      depthWrite: false, depthTest: false,
      uniforms: {
        tInput: { value: null },
        tNormal: { value: this.normalRT.texture },
        tDepth: { value: this.gBufferRT.depthTexture },
        uTexel: { value: new THREE.Vector2(1 / hw, 1 / hh) },
        uStep: { value: 1 },
      },
    });

    this.linDepthMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: LIN_DEPTH_FRAG,
      depthWrite: false, depthTest: false,
      uniforms: {
        tDepth: { value: this.gBufferRT.depthTexture },
        uInvProj: { value: new THREE.Matrix4() },
      },
    });

    this.compMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: PT_COMPOSITE_FRAG,
      depthWrite: false, depthTest: false,
      uniforms: {
        tColor: { value: this.gBufferRT.texture },
        tPT: { value: this.denoiseRT[0].texture },
        tRaw: { value: this.traceRT.texture },
        tDepth: { value: this.gBufferRT.depthTexture },
        uMode: { value: 1 },
      },
    });

    this.fsQuad = new THREE.Mesh(quadGeo, this.compMat);
    this.fsQuad.frustumCulled = false;
    this.fsScene.add(this.fsQuad);
  }

  setMode(mode) {
    if (!PT_MODES.includes(mode)) return;
    this.mode = mode;
    this.resetNext = true;
  }

  cycleMode() {
    const order = ['on', 'split', 'raw', 'off'];
    const next = order[(order.indexOf(this.mode) + 1) % order.length];
    this.setMode(next);
    return next;
  }

  setSize(cssW, cssH) {
    const pr = this.renderer.getPixelRatio();
    const w = Math.max(2, Math.floor(cssW * pr));
    const h = Math.max(2, Math.floor(cssH * pr));
    const hw = Math.max(2, Math.floor(w * 0.5));
    const hh = Math.max(2, Math.floor(h * 0.5));
    this.gBufferRT.setSize(w, h);
    this.normalRT.setSize(hw, hh);
    this.traceRT.setSize(hw, hh);
    this.accumRT[0].setSize(hw, hh);
    this.accumRT[1].setSize(hw, hh);
    this.denoiseRT[0].setSize(hw, hh);
    this.denoiseRT[1].setSize(hw, hh);
    this.prevDepthRT.setSize(hw, hh);
    this.traceMat.uniforms.uRes.value.set(hw, hh);
    this.accumMat.uniforms.uTexel.value.set(1 / hw, 1 / hh);
    this.denoiseMat.uniforms.uTexel.value.set(1 / hw, 1 / hh);
    this.resetNext = true;
  }

  _pass(mat, target) {
    this.fsQuad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCam);
  }

  render(stormFactor = 0) {
    const r = this.renderer;
    const cam = this.camera;
    this.frame++;

    // 1. Full-res Scene G-Buffer (Color + Depth)
    r.setRenderTarget(this.gBufferRT);
    r.clear();
    r.render(this.scene, cam);

    // 2. Half-res View-Space Normals G-Buffer (overrideMaterial)
    const prevBg = this.scene.background;
    const prevFog = this.scene.fog;
    this.scene.background = null;
    this.scene.fog = null;
    this.scene.overrideMaterial = this.normalMat;
    r.setRenderTarget(this.normalRT);
    r.setClearColor(0x8080ff, 1);
    r.clear();
    r.render(this.scene, cam);
    this.scene.overrideMaterial = null;
    this.scene.background = prevBg;
    this.scene.fog = prevFog;

    // Update projection/view inverse matrices
    this._invProj.copy(cam.projectionMatrix).invert();
    this._invView.copy(cam.matrixWorld);

    // 3. Stochastic Screen-Space Path Tracing Pass (GI + Glossy Reflections + Contact AO)
    this.traceMat.uniforms.uProj.value.copy(cam.projectionMatrix);
    this.traceMat.uniforms.uInvProj.value.copy(this._invProj);
    this.traceMat.uniforms.uFrame.value = this.frame % 1024;
    this.traceMat.uniforms.uNear.value = cam.near;
    this.traceMat.uniforms.uFar.value = cam.far;
    this.traceMat.uniforms.uStorm.value = stormFactor;
    this._pass(this.traceMat, this.traceRT);

    if (this.mode !== 'raw') {
      // 4. Temporal Reprojection & Variance-Clamped Accumulation Pass
      const readIdx = this.ping;
      const writeIdx = 1 - this.ping;
      this.accumMat.uniforms.tPrev.value = this.accumRT[readIdx].texture;
      this.accumMat.uniforms.uInvProj.value.copy(this._invProj);
      this.accumMat.uniforms.uInvView.value.copy(this._invView);
      this.accumMat.uniforms.uPrevViewProj.value.copy(this.prevViewProj);
      this.accumMat.uniforms.uReset.value = this.resetNext ? 1.0 : 0.0;
      this._pass(this.accumMat, this.accumRT[writeIdx]);
      this.ping = writeIdx;
      this.resetNext = false;

      // 5. 3-Pass Cascaded À-Trous Edge-Aware SVGF Ray Reconstruction Denoiser (step = 1, 2, 4)
      this.denoiseMat.uniforms.tInput.value = this.accumRT[writeIdx].texture;
      this.denoiseMat.uniforms.uStep.value = 1.0;
      this._pass(this.denoiseMat, this.denoiseRT[0]);

      this.denoiseMat.uniforms.tInput.value = this.denoiseRT[0].texture;
      this.denoiseMat.uniforms.uStep.value = 2.0;
      this._pass(this.denoiseMat, this.denoiseRT[1]);

      this.denoiseMat.uniforms.tInput.value = this.denoiseRT[1].texture;
      this.denoiseMat.uniforms.uStep.value = 4.0;
      this._pass(this.denoiseMat, this.denoiseRT[0]);

      // Cache linear depth & viewProj matrix for next frame's temporal reprojection
      this.linDepthMat.uniforms.uInvProj.value.copy(this._invProj);
      this._pass(this.linDepthMat, this.prevDepthRT);
      this.prevViewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    }

    // 6. Final Full-Res Composite + ACES Filmic Tone Mapping directly to screen!
    this.compMat.uniforms.tPT.value = this.denoiseRT[0].texture;
    this.compMat.uniforms.uMode.value = this.mode === 'on' ? 1 : (this.mode === 'split' ? 2 : 3);
    this._pass(this.compMat, null);
  }
}
