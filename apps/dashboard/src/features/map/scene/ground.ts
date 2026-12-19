import { CanvasTexture, SRGBColorSpace, LinearMipmapLinearFilter } from "three";
import { pondLayout, type PlanSite } from "../geometry";
import { survey, reservoirs, type Footprint } from "../survey";

/** Draw floor finishes and baked contact shadows once, never during pan or hover. */
export function floorMap(site: PlanSite, light: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1536;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("場圖繪製不可用");
  ctx.translate(124, 54);
  const plan = survey[site];
  const block = ([x, y, w, h]: Footprint, ink: string) => {
    ctx.fillStyle = ink;
    ctx.fillRect(x, y, w, h);
  };
  ctx.save();
  for (const area of plan.wings) block(area, light ? "#e3e4e3" : "#414447");
  for (const area of plan.lanes) block(area, light ? "#d0d3d3" : "#292c2e");
  for (const area of plan.utility) block(area, light ? "#d4d8d8" : "#323438");
  if (site === "hualien") for (const area of reservoirs) block(area, light ? "#dadcdc" : "#333638");
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = light ? "#41485012" : "#10101027";
  for (let x = 33; x < 1800; x += 79) ctx.fillRect(x, 60, 1.2, 1280);
  for (let y = 108; y < 1340; y += 79) ctx.fillRect(0, y, 1790, 1.2);
  // Brushed bands run along the inspection aisles.
  for (const [x, y, x2, y2] of plan.drains) {
    const width = Math.max(11, x2 - x),
      height = Math.max(11, y2 - y);
    ctx.fillStyle = light ? "#a1a8aa" : "#222426";
    ctx.fillRect(x - 1, y - 1, width + 2, height + 2);
    ctx.fillStyle = light ? "#daddde" : "#4f5355";
    for (let i = 0; i < Math.max(width, height) - 1; i += 4)
      if (width > height) ctx.fillRect(x + i, y, 1.7, height);
      else ctx.fillRect(x, y + i, width, 1.7);
  }
  ctx.fillStyle = light ? "#484f561c" : "#0004";
  for (const [x, y, x2, y2] of plan.walls) ctx.fillRect(x - 1, y + 2, x2 - x + 14, y2 - y + 18);
  ctx.shadowColor = light ? "#20212c48" : "#000a";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 5;
  ctx.shadowOffsetY = 10;
  ctx.lineWidth = 10;
  ctx.strokeStyle = light ? "#a8adb1" : "#212326";
  for (const [x, y, x2, y2] of plan.walls) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.fillStyle = light ? "#8e9599" : "#18191a";
  const footprints = new Path2D();
  for (const { x, y, width, height, radius } of pondLayout[site]) {
    footprints.roundRect(x - width / 2, y - height / 2, width, height, radius);
  }
  ctx.fill(footprints);
  ctx.shadowColor = light ? "#121d2569" : "#000e";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 1;
  ctx.fill(footprints);
  ctx.restore();
  const buffer = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let seed = 3297;
  for (let i = 0; i < buffer.data.length; i += 4) {
    if (buffer.data[i + 3] === 0) continue;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const offset = (seed / 4294967296 - 0.5) * (light ? 9 : 13);
    for (let j = 0; j < 3; j++) buffer.data[i + j] += offset;
  }
  ctx.putImageData(buffer, 0, 0);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.minFilter = LinearMipmapLinearFilter;
  return map;
}
