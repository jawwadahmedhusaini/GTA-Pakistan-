import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { KarachiNightLightingSystem, type NightLightAnchor } from './KarachiNightLightingSystem';
import type { PropPlacement } from '../world/props/SaddarPropsSolver';

function makePole(x: number, z: number, yaw: number = 0): PropPlacement {
  return {
    x,
    y: 0,
    z,
    yaw,
    scale: 1,
  };
}

test('KarachiNightLightingSystem disables all pooled lights during daytime', () => {
  const sys = new KarachiNightLightingSystem(10);
  const poles = [makePole(5, 5), makePole(20, 20)];
  const landmarks: NightLightAnchor[] = [
    {
      x: 0,
      y: 7.5,
      z: -20,
      colorHex: 0xffb664,
      maxIntensity: 48,
      distance: 46,
    },
  ];
  sys.setAnchors(poles, landmarks);
  assert.equal(sys.getTotalAnchorCount(), 3);

  sys.update(0, 0, 0.0);
  assert.equal(sys.getActivePoolCount(), 0);
  for (const child of sys.group.children) {
    assert.equal(child.visible, false);
  }

  sys.update(0, 0, 0.03);
  assert.equal(sys.getActivePoolCount(), 0);

  sys.dispose();
});

test('KarachiNightLightingSystem caps active PointLights at poolSize and picks nearest within 125m', () => {
  const poolSize = 10;
  const sys = new KarachiNightLightingSystem(poolSize);

  const poles: PropPlacement[] = [];
  for (let i = 0; i < 24; i++) {
    poles.push(makePole((i + 1) * 8, 0));
  }
  // Distant poles beyond 125m culling radius
  poles.push(makePole(140, 0), makePole(-160, 40));

  sys.setAnchors(poles, []);
  sys.update(0, 0, 1.0);

  assert.equal(sys.getActivePoolCount(), poolSize);
  const activePositions = sys.group.children
    .filter((l): l is THREE.PointLight => l instanceof THREE.PointLight && l.visible)
    .map((l) => l.position.x)
    .sort((a, b) => a - b);

  // Nearest 10 poles along +X start at x=8..80m
  assert.equal(activePositions.length, 10);
  assert.equal(activePositions[0], 8);
  assert.equal(activePositions[9], 80);

  // Move anchor far away from all lights
  sys.update(600, 600, 1.0);
  assert.equal(sys.getActivePoolCount(), 0);

  sys.dispose();
});

test('KarachiNightLightingSystem smoothly attenuates intensity between 92m and 125m', () => {
  const sys = new KarachiNightLightingSystem(4);
  const nearAnchor: NightLightAnchor = {
    x: 40,
    y: 6,
    z: 0,
    colorHex: 0xffb35c,
    maxIntensity: 40,
    distance: 32,
  };
  const edgeAnchor: NightLightAnchor = {
    x: 112,
    y: 6,
    z: 0,
    colorHex: 0xffb35c,
    maxIntensity: 40,
    distance: 32,
  };
  sys.setAnchors([], [nearAnchor, edgeAnchor]);
  sys.update(0, 0, 1.0);

  assert.equal(sys.getActivePoolCount(), 2);
  const visibleLights = sys.group.children.filter(
    (c): c is THREE.PointLight => c instanceof THREE.PointLight && c.visible,
  );
  const nearLight = visibleLights.find((l) => Math.abs(l.position.x - 40) < 0.1)!;
  const edgeLight = visibleLights.find((l) => Math.abs(l.position.x - 112) < 0.1)!;

  assert.equal(nearLight.intensity, 40);
  assert.ok(edgeLight.intensity > 0 && edgeLight.intensity < nearLight.intensity);

  sys.dispose();
});
