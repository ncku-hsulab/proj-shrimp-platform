import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CircleGeometry,
  InstancedBufferAttribute,
  CylinderGeometry,
  DoubleSide,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  Scene,
  RingGeometry,
  TorusGeometry,
} from "three";
import { pondLayout, type PlanSite, type PondSlot } from "../geometry";
import { origin } from "../projection";
import { survey, reservoirs, heightOf, type Wall } from "../survey";
import type { PondMarker } from "../SitePlan";
import { floorMap } from "./ground";
import { waterMap, waterMaterial } from "./water";

type Part = [
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: string,
  rotation?: number,
  pond?: string,
];
type Primitive = "box" | "side" | "column" | "rim" | "stand" | "roundWater" | "raceWater";
const halfTurn = Math.PI / 2;
const circle = (n: number) => new CylinderGeometry(1, 1, 1, n);

export function createModel(scene: Scene, site: PlanSite, light: boolean) {
  const plan = survey[site];
  const ground = floorMap(site, light);
  const ripple = waterMap();
  const slab = new PlaneGeometry(2048, 1536);
  slab.rotateX(-halfTurn);
  const surface = new MeshBasicMaterial({
    map: ground,
    transparent: true,
    alphaTest: 0.04,
    depthWrite: false,
  });
  scene.add(new Mesh(slab, surface));
  const stone = new MeshLambertMaterial({ side: DoubleSide });
  const roundWater = waterMaterial(ripple, true),
    raceWater = waterMaterial(ripple, false);
  const swatches: Record<Primitive, Part[]> = {
    box: [],
    side: [],
    column: [],
    rim: [],
    stand: [],
    roundWater: [],
    raceWater: [],
  };
  const box = (...part: Part) => swatches.box.push(part);
  const pipe = (...part: Part) => swatches.stand.push(part);
  const wall = light ? "#bfc4c6" : "#5c6166",
    lip = light ? "#f0f1f0" : "#888d91";
  const body = light ? "#8197a3" : "#454e55",
    plumbing = light ? "#c1c6ca" : "#8b9196";
  const lane = light ? "#939da2" : "#36393c";
  const liner = light ? "#9eacb2" : "#62696c";
  const top = light ? "#d5d9da" : "#8c9193";
  const depth = light ? "#68747c" : "#24282d";
  const floorTank = (x: number, y: number, w: number, d: number, h: number, pond?: string) => {
    const width = 5;
    box(x, y, 1, w, 2, d, depth);
    for (const sign of [-1, 1]) {
      box(x, y + (sign * (d - width)) / 2, h / 2, w, h, width, liner);
      box(x + (sign * (w - width)) / 2, y, h / 2, width, h, d, liner);
      box(x, y + (sign * (d - width)) / 2, h, w + 1, 2, width + 1, top);
      box(x + (sign * (w - width)) / 2, y, h, width + 1, 2, d, top);
    }
    swatches.raceWater.push([x, y, h - 5, w - 2 * width, 1, d - 2 * width, "#819a9d", 0, pond]);
    for (const sign of [-1, 1]) {
      const post = x + sign * w * 0.385;
      pipe(post, y - 5, (h + 8) / 2, 3.5, h + 8, 3.5, plumbing);
      pipe(post, y - 5, h + 8.1, 2.5, 0.2, 2.5, depth);
      if (w > 200) pipe(post + 10, y - 5, (h + 4) / 2, 3, h + 4, 3, plumbing);
    }
  };
  function tank(slot: PondSlot) {
    const { x, y, width, height, radius, code } = slot;
    const h = heightOf(slot);
    if (width > height) {
      floorTank(x, y, width, height, h, code);
      return;
    }
    const r = radius - 1.2;
    swatches.column.push([x, y, 2, r + 1, 4, r + 1, depth]);
    swatches.side.push([x, y, h / 2, r, h, r, body]);
    swatches.rim.push([x, y, h * 0.26, r * 0.987, r * 0.987, r * 0.987, lane, halfTurn]);
    swatches.rim.push([x, y, h, r, r, r, top, halfTurn]);
    swatches.roundWater.push([x, y, h - 4, r - 0.5, 0.5, r - 0.5, "#799391", 0, code]);
    const sign = code.startsWith("MT2") || code.startsWith("NR3") ? 1 : -1;
    const supply = x + sign * r * 0.8;
    pipe(supply, y - r * 0.7, h / 2, 1.9, h + 6, 1.9, plumbing);
    box(supply - sign * 4, y - r * 0.7, h + 3, 9, 2.8, 2.8, plumbing);
    pipe(supply - sign * 8, y - r * 0.7, h + 1, 1.4, 5, 1.4, plumbing);
    // Standpipe and a small attached identification plate on the outer shell.
    pipe(x, y, (h + 4) / 2, 2.2, h + 4, 2.2, plumbing);
    pipe(x, y, h + 4.1, 1.6, 0.2, 1.6, depth);
    box(x, y + r - 0.3, h * 0.6, Math.min(15, r * 0.45), 7, 1, lip);
  }
  for (const slot of pondLayout[site]) tank(slot);
  const partition = ([x, y, x2, y2]: Wall) => {
    const h = 22,
      midX = (x + x2) / 2,
      midY = (y + y2) / 2;
    const w = x2 - x || 7,
      d = y2 - y || 7;
    box(midX, midY, h / 2, w, h, d, wall);
    box(midX, midY, h, w + 1, 1.8, d + 1, lip);
    const bays = Math.ceil(Math.max(w, d) / 162);
    for (let j = 0; j <= bays; j++)
      box(x + ((x2 - x) * j) / bays, y + ((y2 - y) * j) / bays, (h + 3) / 2, 10, h + 3, 10, wall);
  };
  plan.walls.forEach(partition);
  if (site === "hualien") {
    for (const [x, y, w, d] of reservoirs) floorTank(x + w / 2, y + d / 2, w, d, 15);
  } else {
    swatches.column.push([542, 711, 11, 29, 22, 29, lane]);
    swatches.column.push([542, 711, 22, 24, 2, 24, liner]);
    // Schematic troughs and exposed plumbing. These do not assert connectivity.
    for (const x of [186, 259, 1104, 1188]) {
      box(x, 355, 3, 5, 6, 430, lane);
      box(x, 355, 6, 2, 1, 430, plumbing);
      for (let j = 0; j < 6; j++) box(x, 170 + j * 74, 6, 5, 3, 8, wall);
    }
    for (const [x, y, d] of [
      [446, 409, 206],
      [568, 414, 65],
      [263, 1010, 187],
      [1267, 922, 298],
      [1504, 922, 298],
    ]) {
      box(x, y + d / 2, 11, 29, 22, d, lane);
      for (let j = 5; j < d - 7; j += 12) box(x, y + j, 22, 26, 1, 3, wall);
    }
    for (let j = 0; j < 3; j++) {
      const x = 1593 + j * 62;
      box(x, 904, 14, 49, 28, 27, lane);
      box(x, 904, 29, 49, 2, 27, liner);
    }
  }
  const items: Record<Primitive, BufferGeometry> = {
    box: new BoxGeometry(),
    side: new CylinderGeometry(1, 1, 1, 48, 1, true),
    column: circle(48),
    rim: new TorusGeometry(1, 0.04, 6, 48),
    stand: circle(10),
    roundWater: new CircleGeometry(1, 64).rotateX(-halfTurn),
    raceWater: new PlaneGeometry().rotateX(-halfTurn),
  };
  // The rims alone have over 75,000 triangles in the detailed survey.
  // During an orbit they are only a few pixels thick. Reuse the instances
  // and materials with a thin annulus, then restore the rounded profile.
  const orbit: Partial<Record<Primitive, BufferGeometry>> = {
    side: new CylinderGeometry(1, 1, 1, 20, 1, true),
    column: circle(16),
    rim: new RingGeometry(0.96, 1.04, 24),
    stand: circle(5),
  };
  const levels: { mesh: InstancedMesh; detail: BufferGeometry; coarse: BufferGeometry }[] = [];
  const dynamic: { mesh: InstancedMesh; index: number; pond: string }[] = [];
  const meshes: InstancedMesh[] = [];
  const o = new Object3D();
  for (const primitive of Object.keys(swatches) as Primitive[]) {
    const parts = swatches[primitive];
    const material =
      primitive === "roundWater" ? roundWater : primitive === "raceWater" ? raceWater : stone;
    const mesh = new InstancedMesh(items[primitive], material, parts.length);
    if (material !== stone) {
      mesh.geometry.setAttribute(
        "filled",
        new InstancedBufferAttribute(new Float32Array(parts.length).fill(1), 1),
      );
    }
    for (const [index, [x, y, z, w, h, d, ink, rotation, pond]] of parts.entries()) {
      o.position.set(x - origin.x, z, y - origin.y);
      o.scale.set(w, h, d);
      o.rotation.set(rotation ?? 0, 0, 0);
      o.updateMatrix();
      mesh.setMatrixAt(index, o.matrix);
      mesh.setColorAt(index, new Color(ink));
      if (pond) dynamic.push({ mesh, index, pond });
    }
    const coarse = orbit[primitive];
    if (coarse) levels.push({ mesh, detail: mesh.geometry, coarse });
    scene.add(mesh);
    meshes.push(mesh);
  }
  const colors: Record<PondMarker["status"] | "unknown", Color> = {
    active: new Color(light ? "#388a8e" : "#19565c"),
    holding: new Color(light ? "#4a80b2" : "#34567a"),
    empty: new Color(light ? "#a2adb4" : "#3b4148"),
    pending: new Color(light ? "#89959d" : "#46515a"),
    unknown: new Color("#62636a"),
    disabled: new Color("#373a3d"),
  };
  return {
    orbiting(travel: boolean) {
      for (const { mesh, detail, coarse } of levels) mesh.geometry = travel ? coarse : detail;
    },
    update(ponds: readonly PondMarker[]) {
      const states = new Map(ponds.map((p) => [p.code, p]));
      for (const { mesh, index, pond } of dynamic) {
        const state = states.get(pond);
        const status = state?.status ?? "unknown";
        const filled = mesh.geometry.getAttribute("filled");
        filled.setX(index, status === "active" || status === "holding" ? 1 : 0);
        filled.needsUpdate = true;
        mesh.setColorAt(index, colors[status]);
      }
      for (const { mesh } of dynamic) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose() {
      for (const mesh of meshes) mesh.dispose();
      for (const geometry of [...Object.values(orbit), ...Object.values(items)]) geometry.dispose();
      for (const item of [slab, ground, ripple, surface, stone, roundWater, raceWater])
        item.dispose();
      scene.clear();
    },
  };
}
