import * as THREE from 'three';
import { KARACHI_WORLD_CONFIG, groundHeightAt } from '../config/worldConfig';

export type CameraMode = 'tour' | 'thirdPerson' | 'overhead';

const _desiredPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

/**
 * Perspective camera controller built for third-person exploration,
 * atmospheric Main Menu flyover, and interactive overhead geospatial survey inspection.
 */
export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  private mode: CameraMode = 'tour';

  private orbitYaw = 0; // 0 = looking North (-Z)
  private orbitPitch = 0.28; // radians above horizon
  private orbitDistance = 9.5;
  private sensitivity = 1.0;

  // Dedicated overhead survey anchor & altitude (meters)
  private readonly overheadFocus = new THREE.Vector3(0, 0, 0);
  private overheadAltitude = 520;

  private tourAngle = 0.45;
  private snapNextUpdate = false;
  private inspectPos: THREE.Vector3 | null = null;
  private inspectTarget: THREE.Vector3 | null = null;

  private readonly currentPos = new THREE.Vector3(
    -14 + Math.sin(0.45) * 124,
    26 + Math.sin(0.45 * 0.7) * 3,
    -28 + Math.cos(0.45) * 124,
  );
  private readonly currentTarget = new THREE.Vector3(-14, 21, -30);
  private readonly raycaster = new THREE.Raycaster();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.15, 18000);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public setSensitivity(sensitivity: number): void {
    this.sensitivity = THREE.MathUtils.clamp(sensitivity, 0.3, 2.5);
  }

  public setMode(mode: CameraMode): void {
    const prev = this.mode;
    this.mode = mode;
    if (mode === 'overhead') {
      this.camera.near = Math.max(2.0, this.overheadAltitude * 0.04);
      this.camera.updateProjectionMatrix();
    } else {
      this.camera.near = 0.2;
      this.camera.updateProjectionMatrix();
    }
    if (mode === 'thirdPerson') {
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch, 0.08, 1.15);
      if (prev === 'overhead') {
        this.snapNextUpdate = true;
      }
    } else if (mode === 'tour' && prev !== 'tour') {
      this.snapNextUpdate = true;
    }
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public getYaw(): number {
    return this.orbitYaw;
  }

  public getOverheadAltitude(): number {
    return this.overheadAltitude;
  }

  public getOverheadFocus(): THREE.Vector3 {
    return this.overheadFocus;
  }

  public resetThirdPersonBehind(
    yawRadians: number,
    pitchRadians: number = 0.28,
    distanceMeters: number = 9.5,
  ): void {
    this.orbitYaw = yawRadians;
    this.orbitPitch = THREE.MathUtils.clamp(pitchRadians, -0.36, 1.28);
    this.orbitDistance = THREE.MathUtils.clamp(distanceMeters, 3.5, 95);
    this.inspectPos = null;
    this.inspectTarget = null;
    this.snapNextUpdate = true;
  }

  public setInspectView(
    px: number,
    py: number,
    pz: number,
    tx: number,
    ty: number,
    tz: number,
  ): void {
    this.inspectPos = new THREE.Vector3(px, py, pz);
    this.inspectTarget = new THREE.Vector3(tx, ty, tz);
    this.currentPos.copy(this.inspectPos);
    this.currentTarget.copy(this.inspectTarget);
    this.camera.position.copy(this.inspectPos);
    this.camera.lookAt(this.inspectTarget);
  }

  public clearInspectView(): void {
    this.inspectPos = null;
    this.inspectTarget = null;
    this.snapNextUpdate = true;
  }

  public resetOverheadToNorthUp(
    x: number = 0,
    z: number = 0,
    altitude: number = 520,
  ): void {
    const bound = KARACHI_WORLD_CONFIG.playableWidthMeters * 0.75;
    this.overheadFocus.set(
      THREE.MathUtils.clamp(x, -bound, bound),
      0,
      THREE.MathUtils.clamp(z, -bound, bound),
    );
    this.overheadAltitude = THREE.MathUtils.clamp(altitude, 65, 2200);
    this.orbitYaw = 0;
    this.snapNextUpdate = true;
  }

  public focusOverheadAt(
    x: number,
    z: number,
    altitude?: number,
  ): void {
    const bound = KARACHI_WORLD_CONFIG.playableWidthMeters * 0.75;
    this.overheadFocus.set(
      THREE.MathUtils.clamp(x, -bound, bound),
      0,
      THREE.MathUtils.clamp(z, -bound, bound),
    );
    if (altitude !== undefined) {
      this.overheadAltitude = THREE.MathUtils.clamp(altitude, 65, 2200);
    }
    this.snapNextUpdate = true;
  }

  public panOverheadByScreenDelta(deltaX: number, deltaY: number): void {
    const panScale = this.overheadAltitude * 0.00145;
    const cosY = Math.cos(this.orbitYaw);
    const sinY = Math.sin(this.orbitYaw);

    // Dragging mouse right/down moves the map with the cursor (camera moves opposite)
    const worldDx = (-deltaX * cosY - deltaY * sinY) * panScale;
    const worldDz = (-deltaY * cosY + deltaX * sinY) * panScale;

    const bound = KARACHI_WORLD_CONFIG.playableWidthMeters * 0.75;
    this.overheadFocus.x = THREE.MathUtils.clamp(
      this.overheadFocus.x + worldDx,
      -bound,
      bound,
    );
    this.overheadFocus.z = THREE.MathUtils.clamp(
      this.overheadFocus.z + worldDz,
      -bound,
      bound,
    );
  }

  public panOverheadByInput(forward: number, strafe: number, dt: number): void {
    if (forward === 0 && strafe === 0) return;
    const speed = Math.max(90, this.overheadAltitude * 0.65);
    const cosY = Math.cos(this.orbitYaw);
    const sinY = Math.sin(this.orbitYaw);

    const dirX = strafe * cosY - forward * sinY;
    const dirZ = -forward * cosY - strafe * sinY;
    const len = Math.hypot(dirX, dirZ) || 1;

    const bound = KARACHI_WORLD_CONFIG.playableWidthMeters * 0.75;
    this.overheadFocus.x = THREE.MathUtils.clamp(
      this.overheadFocus.x + (dirX / len) * speed * dt,
      -bound,
      bound,
    );
    this.overheadFocus.z = THREE.MathUtils.clamp(
      this.overheadFocus.z + (dirZ / len) * speed * dt,
      -bound,
      bound,
    );
  }

  public applyLookDelta(deltaX: number, deltaY: number): void {
    if (this.mode === 'tour') return;
    const scale = 0.0042 * this.sensitivity;
    this.orbitYaw -= deltaX * scale;
    this.orbitPitch = THREE.MathUtils.clamp(
      this.orbitPitch + deltaY * scale,
      -0.36,
      1.28,
    );
  }

  public applyZoomDelta(deltaY: number): void {
    if (this.mode === 'tour') return;
    if (this.mode === 'overhead') {
      const factor = Math.exp(deltaY * 0.0012);
      this.overheadAltitude = THREE.MathUtils.clamp(
        this.overheadAltitude * factor,
        65,
        2200,
      );
      this.camera.near = Math.max(2.0, this.overheadAltitude * 0.04);
      this.camera.updateProjectionMatrix();
      return;
    }

    this.orbitDistance = THREE.MathUtils.clamp(
      this.orbitDistance + deltaY * 0.02,
      3.5,
      38,
    );
  }

  public update(
    dt: number,
    anchorPosition: THREE.Vector3,
    colliderObjects: THREE.Object3D[] = [],
  ): void {
    if (this.inspectPos && this.inspectTarget) {
      this.camera.position.copy(this.inspectPos);
      this.camera.lookAt(this.inspectTarget);
      return;
    }
    if (this.mode === 'tour') {
      this.tourAngle += dt * 0.14;
      const radius = 124;
      _desiredPos.set(
        -14 + Math.sin(this.tourAngle) * radius,
        26 + Math.sin(this.tourAngle * 0.7) * 3,
        -28 + Math.cos(this.tourAngle) * radius,
      );
      _desiredTarget.set(-14, 21, -30);
      if (this.snapNextUpdate) {
        this.snapNextUpdate = false;
        this.currentPos.copy(_desiredPos);
        this.currentTarget.copy(_desiredTarget);
        this.camera.position.copy(this.currentPos);
        this.camera.lookAt(this.currentTarget);
        return;
      }
      this.dampToTargets(dt, 4.5);
      return;
    }

    if (this.mode === 'overhead') {
      const tiltOffset = Math.max(10, this.overheadAltitude * 0.045);
      _desiredTarget.set(this.overheadFocus.x, 0, this.overheadFocus.z);
      _desiredPos.set(
        this.overheadFocus.x + Math.sin(this.orbitYaw) * tiltOffset,
        this.overheadAltitude,
        this.overheadFocus.z + Math.cos(this.orbitYaw) * tiltOffset,
      );
      if (this.snapNextUpdate) {
        this.snapNextUpdate = false;
        this.currentPos.copy(_desiredPos);
        this.currentTarget.copy(_desiredTarget);
        this.camera.position.copy(this.currentPos);
        this.camera.lookAt(this.currentTarget);
        return;
      }
      this.dampToTargets(dt, 10);
      return;
    }

    // Third-person chase/orbit rig
    _desiredTarget.set(anchorPosition.x, anchorPosition.y + 1.55, anchorPosition.z);

    const cosPitch = Math.cos(this.orbitPitch);
    const sinPitch = Math.sin(this.orbitPitch);
    const sinYaw = Math.sin(this.orbitYaw);
    const cosYaw = Math.cos(this.orbitYaw);

    let effectiveDist = this.orbitDistance;
    _desiredPos.set(
      _desiredTarget.x + sinYaw * cosPitch * effectiveDist,
      _desiredTarget.y + sinPitch * effectiveDist,
      _desiredTarget.z + cosYaw * cosPitch * effectiveDist,
    );

    if (colliderObjects.length > 0) {
      _rayDir.subVectors(_desiredPos, _desiredTarget).normalize();
      this.raycaster.set(_desiredTarget, _rayDir);
      this.raycaster.far = effectiveDist;
      const hits = this.raycaster.intersectObjects(colliderObjects, true);
      if (hits.length > 0 && hits[0].distance < effectiveDist) {
        effectiveDist = Math.max(2.0, hits[0].distance - 0.35);
        _desiredPos
          .copy(_desiredTarget)
          .addScaledVector(_rayDir, effectiveDist);
      }
    }

    const minGroundY = groundHeightAt(_desiredPos.x, _desiredPos.z) + 0.65;
    if (_desiredPos.y < minGroundY) {
      const pushUp = minGroundY - _desiredPos.y;
      _desiredPos.y = minGroundY;
      _desiredTarget.y += pushUp;
    }

    if (this.snapNextUpdate) {
      this.snapNextUpdate = false;
      this.currentPos.copy(_desiredPos);
      this.currentTarget.copy(_desiredTarget);
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentTarget);
      return;
    }

    this.dampToTargets(dt, 14);
  }

  private dampToTargets(dt: number, lambda: number): void {
    const alpha = 1 - Math.exp(-lambda * dt);
    this.currentPos.lerp(_desiredPos, alpha);
    this.currentTarget.lerp(_desiredTarget, alpha);

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentTarget);
  }
}
