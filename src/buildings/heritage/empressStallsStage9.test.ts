import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import type { ProcessedMapDataset } from '../../map/geospatialTypes';
import { WorldInteractionController } from '../../interaction/WorldInteractionController';
import {
  DEFAULT_WALLET_PKR,
  buildSatchelKey,
  createDefaultShopState,
  getSatchelItemCount,
  getSatchelTotalValue,
  parseShopState,
  purchaseGoodFromState,
  serializeShopState,
} from '../../interaction/marketShopStore';
import type { HeritageMaterials } from './HeritageMaterials';
import { buildEmpressMarketMonument } from './EmpressMarketBuilder';
import { ALL_EMPRESS_STALL_WINGS } from './EmpressMarketStallsBuilder';

function createStubHeritageMaterials(): { materials: HeritageMaterials; dispose: () => void } {
  const created = new Map<string, THREE.MeshStandardMaterial>();
  const materials = new Proxy({} as HeritageMaterials, {
    get(_target, prop: string) {
      if (prop === 'setNightFactor' || prop === 'setAnisotropy' || prop === 'dispose') {
        return () => {};
      }
      if (!created.has(prop)) {
        created.set(prop, new THREE.MeshStandardMaterial({ color: 0xe2ded6 }));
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

test('Stage 9: All 5 Empress Market wings have furnished stalls including West & East wings with unique IDs and valid props', () => {
  const { empress: empressBuilding, grounds } = loadEmpressDataset();
  const palette = createStubHeritageMaterials();
  const built = buildEmpressMarketMonument(empressBuilding, grounds, palette.materials, false);
  built.group.updateMatrixWorld(true);

  const stalls = built.interactiveRig.stalls;
  assert.ok(stalls.length >= 17, `Expected >= 17 furnished stalls across all 5 wings, got ${stalls.length}`);

  const countByWing = new Map<string, number>();
  for (const s of stalls) {
    assert.ok(ALL_EMPRESS_STALL_WINGS.has(s.wingName), `Unexpected wing ${s.wingName}`);
    countByWing.set(s.wingName, (countByWing.get(s.wingName) ?? 0) + 1);
  }
  assert.equal(countByWing.get('west_wing'), 4, 'Expected 4 furnished stalls in west_wing');
  assert.equal(countByWing.get('east_wing'), 4, 'Expected 4 furnished stalls in east_wing');
  assert.equal(countByWing.get('north_rear'), 5, 'Expected 5 furnished stalls in north_rear');
  assert.equal(countByWing.get('shahrah_front_west'), 2, 'Expected 2 furnished stalls in shahrah_front_west');
  assert.equal(countByWing.get('shahrah_front_east'), 2, 'Expected 2 furnished stalls in shahrah_front_east');

  const archetypes = new Set(stalls.map((s) => s.archetype));
  assert.equal(archetypes.size, 10, `Expected all 10 stall archetypes across Empress Market, got ${archetypes.size}`);

  const uniqueIds = new Set<string>();
  const uniqueNumbers = new Set<string>();
  const controller = new WorldInteractionController();
  let ledgerOpenedFor: string | null = null;

  for (const stall of stalls) {
    assert.equal(uniqueIds.has(stall.id), false, `Duplicate stall id ${stall.id}`);
    assert.equal(uniqueNumbers.has(stall.stallNumber), false, `Duplicate stallNumber ${stall.stallNumber}`);
    uniqueIds.add(stall.id);
    uniqueNumbers.add(stall.stallNumber);
    assert.ok(stall.goods.length >= 3, `${stall.id} should stock at least 3 goods`);

    let meshCount = 0;
    stall.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        meshCount += 1;
      }
    });
    assert.ok(meshCount >= 12, `${stall.id} expected >= 12 meshes, got ${meshCount}`);

    controller.registerInteractableObject(stall.group, {
      id: stall.id,
      kind: 'stall',
      label: `${stall.tradeName} (${stall.stallNumber})`,
      openPrompt: 'Open Ledger',
      isActive: true,
      radiusMeters: 3.1,
      worldAnchor: stall.worldAnchor,
      onInteract: () => {
        ledgerOpenedFor = stall.id;
        return {
          handled: true,
          id: stall.id,
          kind: 'stall',
          message: stall.tradeName,
        };
      },
    });
  }

  const westSample = stalls.find((s) => s.wingName === 'west_wing');
  assert.ok(westSample);
  const triggerRes = controller.triggerById(westSample.id);
  assert.equal(triggerRes.handled, true);
  assert.equal(ledgerOpenedFor, westSample.id);

  controller.dispose();
  palette.dispose();
});

test('Stage 9: marketShopStore deducts PKR, updates satchel, rejects overdrafts, and round-trips serialization', () => {
  let state = createDefaultShopState();
  assert.equal(state.walletPkr, DEFAULT_WALLET_PKR);
  assert.equal(getSatchelItemCount(state), 0);

  const buy1 = purchaseGoodFromState(state, {
    stallId: 'empress_stall_west_wing_0',
    stallNumber: 'WW-01',
    tradeName: 'Saddar Attar & Unani House',
    vendorName: 'Hakeem Tariq',
    name: 'Rose Otto Attar',
    unit: '6ml tola',
    pricePkr: 950,
  });
  assert.equal(buy1.ok, true);
  state = buy1.nextState;
  assert.equal(state.walletPkr, DEFAULT_WALLET_PKR - 950);

  const buy2 = purchaseGoodFromState(state, {
    stallId: 'empress_stall_west_wing_0',
    stallNumber: 'WW-01',
    tradeName: 'Saddar Attar & Unani House',
    vendorName: 'Hakeem Tariq',
    name: 'Rose Otto Attar',
    unit: '6ml tola',
    pricePkr: 950,
  });
  assert.equal(buy2.ok, true);
  state = buy2.nextState;
  assert.equal(getSatchelItemCount(state), 2);
  assert.equal(getSatchelTotalValue(state), 1900);
  assert.equal(
    state.satchel[buildSatchelKey('empress_stall_west_wing_0', 'Rose Otto Attar')].qty,
    2,
  );

  // Overdraft purchase rejected cleanly
  const tooExpensive = purchaseGoodFromState(state, {
    stallId: 'empress_stall_east_wing_0',
    stallNumber: 'EW-01',
    tradeName: 'Empress Bakery & Rusks',
    vendorName: 'Irani Bakers',
    name: 'Royal Wedding Hamper',
    unit: 'crate',
    pricePkr: 999999,
  });
  assert.equal(tooExpensive.ok, false);
  assert.equal(tooExpensive.reason, 'insufficient_funds');
  assert.equal(tooExpensive.nextState.walletPkr, state.walletPkr);

  // Serialization round-trip
  const raw = serializeShopState(state);
  const restored = parseShopState(raw);
  assert.equal(restored.walletPkr, state.walletPkr);
  assert.equal(getSatchelItemCount(restored), 2);
  assert.equal(getSatchelTotalValue(restored), 1900);

  // Corrupt JSON falls back safely
  const safe = parseShopState('{broken json');
  assert.equal(safe.walletPkr, DEFAULT_WALLET_PKR);
  assert.equal(getSatchelItemCount(safe), 0);
});
