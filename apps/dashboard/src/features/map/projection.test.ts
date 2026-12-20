import { describe, expect, it } from "vitest";
import { OrthographicCamera, Vector3 } from "three";
import { pondLayout } from "./geometry";
import { origin, projection } from "./projection";
import { aim } from "./scene/camera";
import { heightOf, survey } from "./survey";

describe("場圖鏡頭", () => {
  for (const site of ["annan", "hualien"] as const) {
    it(site + " 從正上方到斜視，Three.js 水池和 SVG 點選區共用同一個投影", () => {
      const camera = new OrthographicCamera(-1, 1, 1, -1, 10, 6000);
      for (const t of [0, 0.125, 0.25, 0.5, 0.75, 0.9, 1]) {
        const pose = projection(t);
        aim(camera, pose);
        camera.updateMatrixWorld();
        for (const slot of pondLayout[site]) {
          const z = heightOf(slot);
          const point = new Vector3(slot.x - origin.x, z, slot.y - origin.y).project(camera);
          const x = (1 + point.x) / 2;
          const y = (1 - point.y) / 2;
          const target = pose.project(slot.x, slot.y, z);
          expect(x).toBeCloseTo((target.x - pose.left) / pose.width, 7);
          expect(y).toBeCloseTo((target.y - pose.top) / pose.height, 7);
          const anchor = pose.world(x, y, z);
          expect(anchor.x).toBeCloseTo(slot.x, 6);
          expect(anchor.y).toBeCloseTo(slot.y, 6);
        }
      }
    });
    it(site + " 在轉到俯視的途中也容得下最外圈圍牆", () => {
      for (let i = 0; i <= 32; i++) {
        const pose = projection(i / 32);
        for (const [x, y, u, v] of survey[site].walls) {
          for (const point of [pose.project(x, y, 22), pose.project(u, v)]) {
            expect(Math.abs(point.x - origin.x)).toBeLessThan(pose.width / 2);
            expect(Math.abs(point.y - origin.y)).toBeLessThan(pose.height / 2);
          }
        }
      }
    });
  }
});
