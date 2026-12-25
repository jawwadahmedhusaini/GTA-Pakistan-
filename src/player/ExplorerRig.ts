import * as THREE from 'three';
import { groundHeightAt } from '../config/worldConfig';

export interface ExplorerMoveInput {
  forward: number; // +1 forward, -1 backward
  strafe: number;  // +1 right, -1 left
  sprint: boolean;
}

const _moveVec = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();

/**
 * Composite 7-part third-person explorer rig anchored bottom-center at groundHeightAt(x, z).
 * Built to verify scale, third-person camera tracking, and ground locomotion in Phase 1
 * before full character skeletal models arrive in Phase 6.
 */
export class ExplorerRig {
  public readonly root = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly leftFoot: THREE.Mesh;
  private readonly rightFoot: THREE.Mesh;
  private readonly beaconCollar: THREE.Mesh;
  private readonly contactShadow: THREE.Mesh;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private yaw = 0;
  private speedMetersPerSec = 0;
  private strideDistance = 0;

  private readonly walkSpeed = 10.5;
  private readonly sprintSpeed = 24.0;

  constructor(initialX: number, initialZ: number, initialYaw: number = 0) {
    this.root.name = 'karachi_explorer_rig';
    this.yaw = initialYaw;
    this.root.position.set(initialX, groundHeightAt(initialX, initialZ), initialZ);
    this.root.rotation.y = initialYaw;

    const coatMat = new THREE.MeshStandardMaterial({
      color: 0x26292e,
      roughness: 0.78,
      metalness: 0.08,
    });
    const sandstoneTrimMat = new THREE.MeshStandardMaterial({
      color: 0xc8a97e,
      roughness: 0.65,
      metalness: 0.12,
    });
    const brassAccentMat = new THREE.MeshStandardMaterial({
      color: 0xd97724,
      emissive: 0xd97724,
      emissiveIntensity: 0.25,
      roughness: 0.3,
      metalness: 0.8,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: 0x16171a,
      roughness: 0.85,
      metalness: 0.05,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x3b4956,
      roughness: 0.18,
      metalness: 0.65,
    });
    this.materials.push(coatMat, sandstoneTrimMat, brassAccentMat, bootMat, visorMat);

    // Part 1 & 2: Left and right grounded boots
    const footGeo = new THREE.BoxGeometry(0.2, 0.26, 0.34);
    this.geometries.push(footGeo);
    this.leftFoot = new THREE.Mesh(footGeo, bootMat);
    this.leftFoot.position.set(-0.16, 0.13, 0);
    this.leftFoot.castShadow = true;

    this.rightFoot = new THREE.Mesh(footGeo, bootMat);
    this.rightFoot.position.set(0.16, 0.13, 0);
    this.rightFoot.castShadow = true;
    this.root.add(this.leftFoot, this.rightFoot);

    // Part 3: Torso column
    const torsoGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.96, 12);
    this.geometries.push(torsoGeo);
    const torso = new THREE.Mesh(torsoGeo, coatMat);
    torso.position.y = 0.78;
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.bodyGroup.add(torso);

    // Part 4: Shoulder mantle
    const shoulderGeo = new THREE.BoxGeometry(0.62, 0.22, 0.34);
    this.geometries.push(shoulderGeo);
    const shoulders = new THREE.Mesh(shoulderGeo, sandstoneTrimMat);
    shoulders.position.y = 1.2;
    shoulders.castShadow = true;
    this.bodyGroup.add(shoulders);

    // Part 5: Survey collar ring
    const collarGeo = new THREE.TorusGeometry(0.18, 0.04, 8, 20);
    collarGeo.rotateX(Math.PI / 2);
    this.geometries.push(collarGeo);
    this.beaconCollar = new THREE.Mesh(collarGeo, brassAccentMat);
    this.beaconCollar.position.y = 1.34;
    this.bodyGroup.add(this.beaconCollar);

    // Part 6: Head sphere
    const headGeo = new THREE.SphereGeometry(0.19, 14, 12);
    this.geometries.push(headGeo);
    const head = new THREE.Mesh(headGeo, sandstoneTrimMat);
    head.position.y = 1.56;
    head.castShadow = true;
    this.bodyGroup.add(head);

    // Part 7: Forward-facing (-Z) visor orienting player heading clearly
    const visorGeo = new THREE.BoxGeometry(0.26, 0.1, 0.14);
    this.geometries.push(visorGeo);
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.position.set(0, 1.57, -0.15);
    this.bodyGroup.add(visor);

    this.root.add(this.bodyGroup);

    // Grounded soft radial contact shadow disc
    const shadowTex = this.createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.materials.push(shadowMat);
    const shadowGeo = new THREE.CircleGeometry(0.68, 24);
    shadowGeo.rotateX(-Math.PI / 2);
    this.geometries.push(shadowGeo);
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.position.y = 0.02;
    this.root.add(this.contactShadow);
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.9)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.4)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  public resetPosition(
    x: number,
    z: number,
    yawRadians: number,
    elevationOverrideY?: number,
  ): void {
    const targetY =
      elevationOverrideY !== undefined
        ? Math.max(groundHeightAt(x, z), elevationOverrideY)
        : groundHeightAt(x, z);
    this.root.position.set(x, targetY, z);
    this.yaw = yawRadians;
    this.root.rotation.y = yawRadians;
    this.speedMetersPerSec = 0;
    this.strideDistance = 0;
    this.bodyGroup.position.y = 0;
    this.leftFoot.position.z = 0;
    this.rightFoot.position.z = 0;
  }

  public update(
    dt: number,
    input: ExplorerMoveInput,
    cameraYawRadians: number,
    maxHalfExtentMeters: number,
    resolveCollision?: (x: number, z: number, radius: number) => { x: number; z: number },
    sampleElevation?: (x: number, z: number) => number,
  ): void {
    const rawMag = Math.hypot(input.forward, input.strafe);
    const hasInput = rawMag > 0.01;
    const analogScale = Math.min(1, rawMag);
    const targetSpeed = hasInput
      ? (input.sprint ? this.sprintSpeed : this.walkSpeed) * analogScale
      : 0;

    // Frame-rate independent acceleration/deceleration
    const accelLambda = hasInput ? 12 : 14;
    this.speedMetersPerSec = THREE.MathUtils.damp(
      this.speedMetersPerSec,
      targetSpeed,
      accelLambda,
      dt,
    );

    if (hasInput) {
      // Derive horizontal camera basis vectors from cameraYawRadians (-Z forward when yaw = 0)
      _camForward.set(-Math.sin(cameraYawRadians), 0, -Math.cos(cameraYawRadians));
      _camRight.set(Math.cos(cameraYawRadians), 0, -Math.sin(cameraYawRadians));

      _moveVec
        .set(0, 0, 0)
        .addScaledVector(_camForward, input.forward)
        .addScaledVector(_camRight, input.strafe);

      if (_moveVec.lengthSq() > 0.0001) {
        _moveVec.normalize();
        const targetYaw = Math.atan2(-_moveVec.x, -_moveVec.z);

        // Shortest-angle damped yaw rotation
        let deltaYaw = targetYaw - this.yaw;
        while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
        this.yaw += deltaYaw * (1 - Math.exp(-14 * dt));
      }
    }

    if (this.speedMetersPerSec > 0.05) {
      const step = this.speedMetersPerSec * dt;
      this.root.position.x += -Math.sin(this.yaw) * step;
      this.root.position.z += -Math.cos(this.yaw) * step;

      // Clamp softly inside extended survey arena so explorer never walks into void
      this.root.position.x = THREE.MathUtils.clamp(
        this.root.position.x,
        -maxHalfExtentMeters,
        maxHalfExtentMeters,
      );
      this.root.position.z = THREE.MathUtils.clamp(
        this.root.position.z,
        -maxHalfExtentMeters,
        maxHalfExtentMeters,
      );

      this.strideDistance += step;
    }

    // Resolve horizontal collisions every frame so closing a gate pushes the explorer gently clear
    if (resolveCollision) {
      const resolved = resolveCollision(this.root.position.x, this.root.position.z, 0.42);
      this.root.position.x = resolved.x;
      this.root.position.z = resolved.z;
    }

    const baseGroundY = groundHeightAt(this.root.position.x, this.root.position.z);
    const sampledY = sampleElevation
      ? Math.max(baseGroundY, sampleElevation(this.root.position.x, this.root.position.z))
      : baseGroundY;
    this.root.position.y = THREE.MathUtils.damp(
      this.root.position.y,
      sampledY,
      14,
      dt,
    );
    this.root.rotation.y = this.yaw;

    // Distance-synced stride motion (prevents skating)
    const speedRatio = THREE.MathUtils.clamp(this.speedMetersPerSec / this.walkSpeed, 0, 1.25);
    const gaitPhase = this.strideDistance * 2.6;
    const footSwing = Math.sin(gaitPhase) * 0.22 * Math.min(1, speedRatio);
    this.leftFoot.position.z = footSwing;
    this.rightFoot.position.z = -footSwing;
    this.bodyGroup.position.y =
      Math.abs(Math.cos(gaitPhase)) * 0.06 * Math.min(1, speedRatio);
  }

  public getPosition(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.root.position);
  }

  public getSpeedMetersPerSec(): number {
    return this.speedMetersPerSec;
  }

  public getYaw(): number {
    return this.yaw;
  }

  public dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose();
    }
    for (const mat of this.materials) {
      if (mat instanceof THREE.MeshBasicMaterial && mat.map) {
        mat.map.dispose();
      }
      mat.dispose();
    }
  }
}
