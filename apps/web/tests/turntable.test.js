import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Texture, Vector3 } from 'three/webgpu';
import { createStudioScene } from '../src/engine/stage/studio-scene.js';
import { TURNTABLE_RADIUS, createTurntable } from '../src/engine/stage/turntable.js';

const axis = new Vector3(0, -0.1689, 0.9856).normalize();
const wheels = [-0.053, 0.174].map(x => ({ center: new Vector3(x, 0.0284, 0.0496), radius: 0.0535 }));

test('two rollers touch each tyre, lean with its axle and stay inside the disc', () => {
  const turntable = createTurntable({ wheels, axis });
  assert.equal(turntable.rollers.length, 4);
  turntable.rollers.forEach((roller, i) => {
    const { center, radius } = wheels[Math.floor(i / 2)];
    const gap = roller.position.clone().sub(center);
    assert.ok(Math.abs(gap.dot(axis)) < 1e-6, 'under the middle of the tyre');
    assert.ok(Math.abs(gap.length() - radius - 0.0115) < 1e-6, 'the roller touches the tyre');
    assert.ok(new Vector3(0, 1, 0).applyQuaternion(roller.quaternion).angleTo(axis) < 1e-6);
    assert.ok(
      Math.hypot(roller.position.x - turntable.center.x, roller.position.z - turntable.center.z) < TURNTABLE_RADIUS,
    );
  });
  const { min, max } = new Box3().setFromObject(turntable.group);
  assert.ok(min.y >= turntable.floorY - 1e-6, 'nothing under the floor');
  assert.ok(max.x - min.x <= 2 * TURNTABLE_RADIUS + 1e-3);
  turntable.dispose();
});

test('the rollers run against the tyres at the same surface speed', () => {
  const turntable = createTurntable({ wheels, axis });
  const [roller] = turntable.rollers;
  const rest = roller.quaternion.clone();
  turntable.setWheelAngle(0.1);
  assert.ok(Math.abs(rest.angleTo(roller.quaternion) - (0.1 * 0.0535) / 0.0115) < 1e-6);
  turntable.setWheelAngle(0);
  assert.ok(rest.angleTo(roller.quaternion) < 1e-6);
  turntable.dispose();
});

test('dispose releases every geometry and material', () => {
  const turntable = createTurntable({ wheels, axis, prop: new Vector3(0.06, -0.011, 0.09) });
  const alive = new Set();
  turntable.group.traverse(object => {
    if (!object.isMesh) return;
    for (const resource of [object.geometry, object.material]) {
      alive.add(resource);
      resource.addEventListener('dispose', () => alive.delete(resource));
    }
  });
  assert.ok(alive.size > 8);
  turntable.dispose();
  assert.equal(alive.size, 0);
});

test('the studio gathers around the platform, survives a tier change and goes back', () => {
  const bounds = new Box3(new Vector3(-0.5, -0.3, -0.5), new Vector3(0.5, 0.5, 0.5));
  const studio = createStudioScene({ bounds, environment: new Texture(), shadowMapSize: 2048 });
  const before = { floor: studio.floor.position.clone(), right: studio.key.shadow.camera.right };
  const center = new Vector3(0.06, -0.01, 0.04);
  const restore = studio.focus({ center, radius: 0.4, floorY: -0.05, contact: 0.5 });
  assert.equal(studio.floor.position.y, -0.05);
  assert.ok(studio.key.shadow.camera.right < before.right, 'sharper shadows');
  studio.setShadows(1024);
  assert.deepEqual(studio.key.target.position.toArray(), center.toArray());
  assert.equal(studio.key.shadow.mapSize.x, 1024);
  restore();
  assert.deepEqual(studio.floor.position.toArray(), before.floor.toArray());
  assert.equal(studio.key.shadow.camera.right, before.right);
  assert.equal(studio.key.shadow.mapSize.x, 1024, 'the tier chosen meanwhile stays');
  assert.equal(studio.floor.scale.x, 1);
});
