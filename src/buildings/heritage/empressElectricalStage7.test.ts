import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildEmpressMarketMonument } from './EmpressMarketBuilder';

function createStubHeritageMaterials(): { materials: HeritageMaterials; dispose: () => void } {
  const created = new Map<string, THREE.MeshStandardMaterial>();
  const materials = new Proxy({} as HeritageMaterials, {
    get(_target, prop: string) {
      if (prop === 'setNightFactor' || prop === 'setAnisotropy' || prop === 'dispose') {
        return () => {};
      }
      if (!created.has(prop)) {
        created.set(prop, new THREE.MeshStandardMaterial({ color: 0xbcb2a2 }));
      }
      return created.get(prop);
    },
  });
  return {
    materials,
    dispose: () => {
      for (const m of created.values()) m.dispose();
      created.clear();
    },
  };
}

function loadEmpressDataset() {
  const datasetPath = path.resolve('data/karachi-cache/processed-karachi-saddar-v1.json');
  const raw = JSON.parse(fs.readFileSync(datasetPath, 'utf8')) as ProcessedMapDataset;
  const empress = raw.buildings.find((b) => b.osmId === 'relation/9463320');
  const grounds = raw.landUse.find((lu) => lu.osmId === 'way/681523985');
  assert.ok(empress, 'Expected Empress Market (relation/9463320) in processed Saddar dataset');
  return { empress, grounds };
}

test('Stage 7: per-wing electrical switch boards isolate pendant lamps, smoothly spin/coast ceiling fans, and align switch anchors', () => {
  const { empress: empressBuilding, grounds } = loadEmpressDataset();
  const palette = createStubHeritageMaterials();
  const built = buildEmpressMarketMonument(empressBuilding, grounds, palette.materials, false);
  built.group.updateMatrixWorld(true);

  const electricals = built.interactiveRig.wingElectricals;
  assert.equal(electricals.length, 5, 'Expected electrical switch boards for all 5 market wings');

  const controller = new WorldInteractionController();
  const uniqueLampMats = new Set<THREE.MeshStandardMaterial>();
  const wp = new THREE.Vector3();

  for (const w of electricals) {
    assert.ok(w.lightsSwitch.pointLights.length >= 1, `${w.wingName} needs practical point lights`);
    assert.ok(w.fansSwitch.fanPivots.length >= 1, `${w.wingName} needs spinning ceiling fan pivots`);
    assert.equal(uniqueLampMats.has(w.lightsSwitch.lampMat), false, `${w.wingName} must have its own cloned lamp material`);
    uniqueLampMats.add(w.lightsSwitch.lampMat);

    // Confirm both lever switch worldAnchors match actual mounted 3D switchGroup positions
    w.lightsSwitch.switchGroup.getWorldPosition(wp);
    assert.ok(
      wp.distanceTo(
        new THREE.Vector3(
          w.lightsSwitch.worldAnchor.x,
          w.lightsSwitch.worldAnchor.y,
          w.lightsSwitch.worldAnchor.z,
        ),
      ) < 0.15,
      `${w.wingName} lights switch worldAnchor drift too large`,
    );
    w.fansSwitch.switchGroup.getWorldPosition(wp);
    assert.ok(
      wp.distanceTo(
        new THREE.Vector3(
          w.fansSwitch.worldAnchor.x,
          w.fansSwitch.worldAnchor.y,
          w.fansSwitch.worldAnchor.z,
        ),
      ) < 0.15,
      `${w.wingName} fans switch worldAnchor drift too large`,
    );

    controller.registerInteractableObject(w.lightsSwitch.switchGroup, {
      id: w.lightsSwitch.id,
      kind: 'switch',
      label: w.lightsSwitch.label,
      openPrompt: 'Turn On Lights',
      closePrompt: 'Turn Off Lights',
      isActive: true,
      radiusMeters: 2.8,
      worldAnchor: w.lightsSwitch.worldAnchor,
      onInteract: (rec) => {
        const next = !rec.isActive;
        w.lightsSwitch.setPowerOn(next);
        return { handled: true, id: rec.id, kind: 'switch', nextActive: next, message: 'ok' };
      },
    });
    controller.registerInteractableObject(w.fansSwitch.switchGroup, {
      id: w.fansSwitch.id,
      kind: 'switch',
      label: w.fansSwitch.label,
      openPrompt: 'Turn On Fans',
      closePrompt: 'Turn Off Fans',
      isActive: true,
      radiusMeters: 2.8,
      worldAnchor: w.fansSwitch.worldAnchor,
      onInteract: (rec) => {
        const next = !rec.isActive;
        w.fansSwitch.setPowerOn(next);
        return { handled: true, id: rec.id, kind: 'switch', nextActive: next, message: 'ok' };
      },
    });
  }

  // Toggle ONLY the first wing's lights OFF; verify other 4 wings remain ON even at full night
  const target = electricals[0];
  const other = electricals[1];
  const leverOnX = target.lightsSwitch.leverPivot.rotation.x;
  const resOff = controller.triggerById(target.lightsSwitch.id);
  assert.equal(resOff.handled, true);
  assert.equal(resOff.nextActive, false);
  assert.equal(target.lightsSwitch.leverPivot.rotation.x, -leverOnX);

  target.update(0.05, 1.0);
  other.update(0.05, 1.0);
  assert.equal(target.lightsSwitch.lampMat.emissiveIntensity, 0);
  assert.ok(target.lightsSwitch.pointLights.every((pl) => pl.intensity === 0));
  assert.ok(other.lightsSwitch.lampMat.emissiveIntensity > 2.0);
  assert.ok(other.lightsSwitch.pointLights.every((pl) => pl.intensity > 25));

  // Verify fans spin while ON, coast smoothly to 0 when switched OFF, and ramp back up when turned ON
  const initialAngle = target.fansSwitch.fanPivots[0].rotation.y;
  target.update(0.1, 1.0);
  assert.ok(target.fansSwitch.fanPivots[0].rotation.y > initialAngle + 0.3, 'Fan should spin while ON');

  const fanOff = controller.triggerById(target.fansSwitch.id);
  assert.equal(fanOff.handled, true);
  assert.equal(fanOff.nextActive, false);
  for (let i = 0; i < 40; i++) {
    target.update(0.1, 1.0);
  }
  assert.equal(target.fansSwitch.getCurrentSpeed(), 0, 'Fan should coast to full stop when OFF');
  const stoppedAngle = target.fansSwitch.fanPivots[0].rotation.y;
  target.update(0.1, 1.0);
  assert.equal(target.fansSwitch.fanPivots[0].rotation.y, stoppedAngle, 'Stopped fan should not drift');

  const fanOn = controller.triggerById(target.fansSwitch.id);
  assert.equal(fanOn.handled, true);
  assert.equal(fanOn.nextActive, true);
  for (let i = 0; i < 20; i++) {
    target.update(0.1, 1.0);
  }
  assert.ok(target.fansSwitch.getCurrentSpeed() > 4.5, 'Fan should ramp back up when turned ON');
  assert.ok(target.fansSwitch.fanPivots[0].rotation.y > stoppedAngle + 1.0);

  controller.dispose();
  palette.dispose();
});
