// The showroom's platform (owner's choice, 2026-12-25): a turntable disc with a pair of fluted rollers
// sunk under each wheel, so the wheels can run while the bike stays put. Built in code: no asset.
import {
  BackSide,
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshPhysicalNodeMaterial,
  Path,
  Quaternion,
  Shape,
  Vector2,
  Vector3,
} from 'three/webgpu';

export const TURNTABLE_RADIUS = 0.225;
const DISC = { radius: TURNTABLE_RADIUS, height: 0.009, bevel: 0.0012 };
const FOOT = 0.034; // from the top of the disc to the floor
const SINK = 0.009; // how deep the tyres sit between their rollers, below the disc's top
const ROLLER = { radius: 0.0115, length: 0.036, spread: 0.022, flutes: 12, groove: 0.0011 };
const WELL = { length: 0.036, width: 0.0225, corner: 0.004 }; // half sizes and corner radius
const TICKS = 120;
const UP = new Vector3(0, 1, 0);

const COLORS = { disc: '#6f767e', base: '#2f343a', steel: '#b9bec4', well: '#17191c', mark: '#e9ecef', red: '#c41e2a' };

const lathe = points =>
  new LatheGeometry(
    points.map(([x, y]) => new Vector2(x, y)),
    160,
  );

/** A cylinder with shallow grooves along it: a smooth one would not show that it turns. */
export function createRollerGeometry() {
  const segments = ROLLER.flutes * 8;
  const geometry = new CylinderGeometry(ROLLER.radius, ROLLER.radius, ROLLER.length, segments);
  const { position } = geometry.attributes;
  const step = (2 * Math.PI) / segments;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const radius = Math.hypot(x, z);
    if (radius < ROLLER.radius / 2) continue; // centre of a cap
    const segment = Math.round(((Math.atan2(x, z) + 2 * Math.PI) % (2 * Math.PI)) / step) % 8;
    if (segment > 1) continue;
    const scale = (ROLLER.radius - ROLLER.groove) / radius;
    position.setXYZ(i, x * scale, position.getY(i), z * scale);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function wellOutline(x, y) {
  const { length: a, width: b, corner: r } = WELL;
  const path = new Path();
  path.moveTo(x - a + r, y - b);
  path.lineTo(x + a - r, y - b).quadraticCurveTo(x + a, y - b, x + a, y - b + r);
  path.lineTo(x + a, y + b - r).quadraticCurveTo(x + a, y + b, x + a - r, y + b);
  path.lineTo(x - a + r, y + b).quadraticCurveTo(x - a, y + b, x - a, y + b - r);
  path.lineTo(x - a, y - b + r).quadraticCurveTo(x - a, y - b, x - a + r, y - b);
  return path;
}

/**
 * @param {{ wheels: { center: Vector3, radius: number }[], axis: Vector3, prop?: Vector3 }} options
 *   Everything in the bike's frame (metres). `axis` is the wheels' unit axis: the bike leans on its
 *   stand, so the rollers lean with it. `prop` is the lowest point of the stand, which gets a pad.
 */
export function createTurntable({ wheels, axis, prop }) {
  const group = new Group();
  group.name = 'turntable';
  const resources = [];
  const own = resource => {
    resources.push(resource);
    return resource;
  };
  const material = options => own(new MeshPhysicalNodeMaterial({ roughness: 0.5, metalness: 0, ...options }));
  const add = (geometry, surface, x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(own(geometry), surface);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  const down = new Vector3().crossVectors(axis, new Vector3(1, 0, 0)).normalize();
  if (down.y > 0) down.negate();
  const lowest = Math.min(...wheels.map(({ center, radius }) => center.y - radius));
  const top = lowest + SINK;
  const floorY = top - FOOT;
  const contacts = wheels.map(({ center, radius }) => center.clone().addScaledVector(down, radius));
  const center = contacts.reduce((sum, at) => sum.add(at), new Vector3()).divideScalar(contacts.length);
  center.y = top;

  // Disc with the wells cut through it. The shape lies in XY; turning it down maps its y to −z.
  const shape = new Shape().absarc(0, 0, DISC.radius - DISC.bevel, 0, 2 * Math.PI);
  for (const at of contacts) shape.holes.push(wellOutline(at.x - center.x, center.z - at.z));
  const disc = add(
    new ExtrudeGeometry(shape, {
      depth: DISC.height - 2 * DISC.bevel,
      bevelSize: DISC.bevel,
      bevelThickness: DISC.bevel,
      bevelSegments: 3,
      curveSegments: 80,
    }),
    material({ color: COLORS.disc, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.3 }),
    center.x,
    top - DISC.height + DISC.bevel,
    center.z,
  );
  disc.rotation.x = -Math.PI / 2;

  // A line of light under the disc's edge separates it from its dark, recessed base.
  const base = DISC.radius - 0.019;
  const at = depth => -DISC.height - depth;
  add(
    lathe([
      [base + 0.004, at(0.0022)],
      [base + 0.004, at(-0.0005)],
    ]),
    material({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1.4 }),
    center.x,
    top,
    center.z,
  );
  add(
    lathe([
      [base - 0.003, -FOOT],
      [base, -FOOT + 0.002],
      [base, at(-0.0005)],
    ]),
    material({ color: COLORS.base, roughness: 0.36, metalness: 0.6 }),
    center.x,
    top,
    center.z,
  );

  // Degree marks, longer every ten, and a red index at the front.
  const placed = new Matrix4();
  const turn = new Quaternion();
  const mark = own(new BoxGeometry(1, 0.0003, 0.0007));
  const ticks = own(new InstancedMesh(mark, material({ color: COLORS.mark }), TICKS));
  for (let i = 0; i < TICKS; i++) {
    const angle = (i / TICKS) * 2 * Math.PI;
    const length = i % 10 ? 0.005 : 0.011;
    const radius = DISC.radius - 0.006 - length / 2;
    const position = new Vector3(center.x + Math.cos(angle) * radius, top, center.z + Math.sin(angle) * radius);
    ticks.setMatrixAt(
      i,
      placed.compose(position, turn.setFromAxisAngle(UP, -angle), new Vector3(i === TICKS / 2 ? 0.0001 : length, 1, 1)),
    );
  }
  group.add(ticks);
  const red = material({ color: COLORS.red });
  add(new BoxGeometry(0.02, 0.0005, 0.0013), red, center.x - DISC.radius + 0.017, top, center.z);

  // Wells, their red edges and the rollers.
  const wellDepth = 0.029;
  const well = material({ color: COLORS.well, roughness: 0.85, side: BackSide });
  const steel = material({ color: COLORS.steel, metalness: 1, roughness: 0.3 });
  const rollerGeometry = own(createRollerGeometry());
  const along = new Quaternion().setFromUnitVectors(UP, axis);
  const rollers = [];
  wheels.forEach(({ center: hub, radius }, index) => {
    const { x, z } = contacts[index];
    add(
      new BoxGeometry(2 * WELL.length + 0.001, wellDepth, 2 * WELL.width + 0.001),
      well,
      x,
      top - DISC.height / 2 - wellDepth / 2,
      z,
    );
    for (const side of [-1, 1]) {
      add(new BoxGeometry(0.0014, 0.0004, 2 * WELL.width), red, x + side * (WELL.length + 0.0022), top, z);
      const reach = Math.sqrt((radius + ROLLER.radius) ** 2 - ROLLER.spread ** 2);
      const roller = new Mesh(rollerGeometry, steel);
      roller.position
        .copy(hub)
        .addScaledVector(down, reach)
        .setX(hub.x + side * ROLLER.spread);
      roller.quaternion.copy(along);
      roller.userData.ratio = radius / ROLLER.radius;
      group.add(roller);
      rollers.push(roller);
    }
  });

  if (prop) {
    const height = prop.y - top;
    if (height > 0.0005)
      add(
        new CylinderGeometry(0.0075, 0.009, height, 40),
        material({ color: COLORS.base, roughness: 0.7 }),
        prop.x,
        top + height / 2,
        prop.z,
      );
  }

  const spin = new Quaternion();
  return {
    group,
    rollers,
    /** The middle of the disc's top. */
    center,
    floorY,
    /** Turn the rollers for a wheel angle (radians about `axis`): they run against the tyres. */
    setWheelAngle(angle) {
      for (const roller of rollers) {
        roller.quaternion.copy(along).premultiply(spin.setFromAxisAngle(axis, -angle * roller.userData.ratio));
      }
    },
    dispose() {
      group.removeFromParent();
      for (const resource of resources) resource.dispose();
    },
  };
}
