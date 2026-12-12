import * as THREE from 'three';
import { KARACHI_WORLD_SHADER_UNIFORMS } from './karachiMaterialShaders';

function seededRand(index: number, salt: number): number {
  const n = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Lightweight sunlit street-canyon dust motes drifting across Saddar in the sea breeze.
 * Wraps seamlessly in world-space around the active anchor with zero per-frame allocations.
 * Uses THREE.Points so GTAOPass depth/normal overrides automatically skip it.
 */
export class KarachiDustMotes {
  public readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly anchorVec = new THREE.Vector3();

  constructor(count: number = 140) {
    const spanXZ = 66;
    const spanY = 13;

    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (seededRand(i, 1) - 0.5) * spanXZ;
      positions[i * 3 + 1] = 0.6 + seededRand(i, 2) * spanY;
      positions[i * 3 + 2] = (seededRand(i, 3) - 0.5) * spanXZ;

      seeds[i * 3] = seededRand(i, 4);
      seeds[i * 3 + 1] = 0.7 + seededRand(i, 5) * 0.85;
      seeds[i * 3 + 2] = seededRand(i, 6) * Math.PI * 2;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uAnchor: { value: this.anchorVec },
        uTime: KARACHI_WORLD_SHADER_UNIFORMS.uTime,
        uNightFactor: KARACHI_WORLD_SHADER_UNIFORMS.uNightFactor,
        uSunDir: KARACHI_WORLD_SHADER_UNIFORMS.uSunDir,
        uBoxSpan: { value: new THREE.Vector3(spanXZ, spanY, spanXZ) },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform vec3 uAnchor;
        uniform float uTime;
        uniform vec3 uBoxSpan;

        varying float vAlpha;
        varying float vGlint;

        void main() {
          vec3 halfBox = uBoxSpan * 0.5;
          vec3 drift = vec3(
            uTime * (0.42 + aSeed.x * 0.35) + sin(uTime * 0.6 + aSeed.z) * 0.45,
            sin(uTime * 0.48 + aSeed.z) * 0.55 + uTime * 0.08 * (aSeed.y - 1.0),
            uTime * (0.34 + aSeed.x * 0.28) + cos(uTime * 0.55 + aSeed.z) * 0.45
          );

          vec3 wrapped = mod(position - uAnchor + drift + halfBox, uBoxSpan) - halfBox;
          vec3 worldPos = vec3(uAnchor.x + wrapped.x, 0.45 + mod(position.y + drift.y, uBoxSpan.y), uAnchor.z + wrapped.z);

          float edgeFadeX = 1.0 - smoothstep(halfBox.x * 0.65, halfBox.x, abs(wrapped.x));
          float edgeFadeZ = 1.0 - smoothstep(halfBox.z * 0.65, halfBox.z, abs(wrapped.z));
          float heightFade = smoothstep(0.45, 1.4, worldPos.y) * (1.0 - smoothstep(uBoxSpan.y * 0.72, uBoxSpan.y + 0.45, worldPos.y));
          vAlpha = edgeFadeX * edgeFadeZ * heightFade;
          vGlint = 0.65 + 0.35 * sin(uTime * 1.9 + aSeed.z * 3.0);

          vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
          gl_Position = projectionMatrix * mvPos;
          float dist = max(2.5, -mvPos.z);
          gl_PointSize = clamp((19.0 * aSeed.y) / dist, 1.6, 4.6);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uNightFactor;
        uniform vec3 uSunDir;

        varying float vAlpha;
        varying float vGlint;

        void main() {
          vec2 d = gl_PointCoord - vec2(0.5);
          float r2 = dot(d, d);
          if (r2 > 0.25) discard;

          float soft = exp(-r2 * 14.0);
          float goldenBoost = smoothstep(0.05, 0.55, 1.0 - max(0.0, uSunDir.y));
          vec3 dayColor = mix(vec3(0.95, 0.88, 0.74), vec3(1.06, 0.84, 0.58), goldenBoost);
          vec3 nightColor = vec3(0.52, 0.58, 0.68);
          vec3 color = mix(dayColor, nightColor, uNightFactor);

          float alpha = soft * vAlpha * vGlint * mix(0.24, 0.08, uNightFactor);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(color, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.name = 'karachi_street_dust_motes';
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  public update(anchorX: number, anchorZ: number): void {
    this.anchorVec.set(anchorX, 0, anchorZ);
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
