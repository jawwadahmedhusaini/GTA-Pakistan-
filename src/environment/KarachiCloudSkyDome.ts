import * as THREE from 'three';

const CLOUD_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CLOUD_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uCloudTint;
  uniform vec3 uCloudShadowTint;
  uniform vec3 uNightZenith;
  uniform vec3 uNightHorizon;
  uniform float uCloudOpacity;
  uniform float uNightFactor;

  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += amp * valueNoise(p);
      p = rot * p * 2.04;
      amp *= 0.48;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);

    // Rich coastal twilight/midnight gradient fades in smoothly when Preetham daylight dims
    float backdropMix = smoothstep(0.60, 0.96, uNightFactor);
    float elevFactor = smoothstep(0.0, 0.65, max(0.0, dir.y));
    vec3 nightSky = mix(uNightHorizon, uNightZenith, pow(elevFactor, 0.72));

    // Faint warm western twilight rim at Dusk
    float duskRim = smoothstep(0.98, 0.65, uNightFactor) * smoothstep(0.45, 0.75, uNightFactor);
    float westAlign = pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z) + vec3(0.0001)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + vec3(0.0001))), 0.0), 3.0);
    nightSky += vec3(0.42, 0.19, 0.09) * duskRim * westAlign * (1.0 - elevFactor);

    if (dir.y < 0.01) {
      if (backdropMix > 0.01) {
        gl_FragColor = vec4(nightSky, backdropMix);
        return;
      }
      discard;
    }

    // Perspective sky plane projection for realistic coastal stratocumulus depth
    vec2 skyPlane = dir.xz / (dir.y + 0.17);
    vec2 windDrift = vec2(0.011, 0.0052) * uTime;

    float baseShape = fbm(skyPlane * 0.48 + windDrift);
    float detail = fbm(skyPlane * 1.45 - windDrift * 1.35 + vec2(7.3, 2.9));
    float densityRaw = baseShape * 0.74 + detail * 0.26;
    float coverage = smoothstep(0.46, 0.78, densityRaw);

    float horizonMask = smoothstep(0.02, 0.19, dir.y);
    float zenithFade = smoothstep(0.98, 0.45, dir.y) * 0.22 + 0.78;
    float cloudAlpha = coverage * horizonMask * zenithFade * uCloudOpacity;

    float sunAlign = max(dot(dir, normalize(uSunDir)), 0.0);
    float silverLining = pow(sunAlign, 7.0) * 0.46 * (1.0 - uNightFactor * 0.72);
    float crestLight = smoothstep(0.32, 0.82, detail) * 0.55 + pow(sunAlign, 2.0) * 0.35;

    vec3 cloudCol = mix(uCloudShadowTint, uCloudTint, clamp(crestLight + silverLining, 0.0, 1.0));
    cloudCol += uCloudTint * silverLining * 0.55;

    // Crisp pinpoint night sky stars visible between dark clouds
    vec3 skyWithStars = nightSky;
    if (uNightFactor > 0.45 && dir.y > 0.08) {
      vec2 starSpace = vec2(atan(dir.z, dir.x), asin(clamp(dir.y, -1.0, 1.0))) * vec2(260.0, 115.0);
      vec2 starCell = floor(starSpace);
      vec2 starUv = fract(starSpace) - 0.5;
      float sHash = hash21(starCell);
      if (sHash > 0.9945) {
        vec2 jitter = (vec2(hash21(starCell + 13.7), hash21(starCell + 29.1)) - 0.5) * 0.45;
        float starDist = length(starUv - jitter);
        float pinpoint = 1.0 - smoothstep(0.03, 0.14, starDist);
        float twinkle = 0.65 + 0.35 * sin(uTime * 1.7 + sHash * 91.0);
        float starMask = pinpoint * (1.0 - coverage * 0.88) * smoothstep(0.45, 0.88, uNightFactor) * horizonMask * twinkle * 0.78;
        skyWithStars = mix(skyWithStars, vec3(0.86, 0.92, 1.0), clamp(starMask, 0.0, 1.0));
      }
    }

    vec3 finalRgb = mix(cloudCol, mix(skyWithStars, cloudCol, cloudAlpha), backdropMix);
    float finalAlpha = max(cloudAlpha, backdropMix);

    if (finalAlpha < 0.008) discard;
    gl_FragColor = vec4(finalRgb, clamp(finalAlpha, 0.0, 1.0));
  }
`;

export class KarachiCloudSkyDome {
  public readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.SphereGeometry;
  private readonly material: THREE.ShaderMaterial;

  constructor(radius: number = 9600) {
    this.geometry = new THREE.SphereGeometry(radius, 36, 20);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() },
        uCloudTint: { value: new THREE.Color(0xfffaf0) },
        uCloudShadowTint: { value: new THREE.Color(0x97a1ae) },
        uNightZenith: { value: new THREE.Color(0x091122) },
        uNightHorizon: { value: new THREE.Color(0x1b2944) },
        uCloudOpacity: { value: 0.54 },
        uNightFactor: { value: 0 },
      },
      vertexShader: CLOUD_VERTEX_SHADER,
      fragmentShader: CLOUD_FRAGMENT_SHADER,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'karachi_coastal_cloud_dome';
    this.mesh.renderOrder = -2;
    this.mesh.frustumCulled = false;
  }

  public update(params: {
    elapsedSeconds: number;
    sunDirection: THREE.Vector3;
    cloudTintHex: number;
    cloudShadowHex: number;
    cloudOpacity: number;
    nightFactor: number;
    anchorX: number;
    anchorZ: number;
  }): void {
    this.mesh.position.set(params.anchorX, 0, params.anchorZ);
    const u = this.material.uniforms;
    u.uTime.value = params.elapsedSeconds;
    u.uSunDir.value.copy(params.sunDirection);
    (u.uCloudTint.value as THREE.Color).setHex(params.cloudTintHex);
    (u.uCloudShadowTint.value as THREE.Color).setHex(params.cloudShadowHex);
    u.uCloudOpacity.value = params.cloudOpacity;
    u.uNightFactor.value = params.nightFactor;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
