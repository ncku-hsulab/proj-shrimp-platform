import { DirectionalLight, HemisphereLight, OrthographicCamera, Scene, WebGLRenderer } from "three";
import { frame, origin, pitch, yaw } from "../projection";
import type { PlanSite } from "../geometry";
import { createModel } from "./model";
import type { PondMarker } from "../SitePlan";

export function drawSite(
  canvas: HTMLCanvasElement,
  site: PlanSite,
  ponds: readonly PondMarker[],
  ready: (value: boolean) => void,
) {
  const context = canvas.getContext("webgl2", {
    antialias: true,
    alpha: true,
    powerPreference: "low-power",
  });
  if (!context) return;
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new Scene();
  const camera = new OrthographicCamera(
    -frame.width / 2,
    frame.width / 2,
    frame.height / 2,
    -frame.height / 2,
    10,
    6000,
  );
  const scale = 3000;
  camera.position.set(
    Math.sin(yaw) * Math.cos(pitch) * scale,
    origin.z + Math.sin(pitch) * scale,
    Math.cos(yaw) * Math.cos(pitch) * scale,
  );
  camera.lookAt(0, origin.z, 0);
  const light = () => document.documentElement.dataset.theme === "light";
  let day = light();
  let model: ReturnType<typeof createModel>;
  let current = ponds;
  function build() {
    const sun = new DirectionalLight(0xfffcf9, 2.3);
    sun.position.set(-600, 700, -400);
    scene.add(new HemisphereLight(0xf8faff, 0x888a91, 1.42), sun);
    model = createModel(scene, site, day);
    model.update(current);
  }
  let painted = false;
  function paint() {
    if (context?.isContextLost()) return;
    renderer.render(scene, camera);
    painted = true;
    ready(true);
  }
  function resize() {
    if (!canvas.clientWidth) return;
    const width = Math.round(
      Math.min(canvas.clientWidth * Math.min(devicePixelRatio * 1.35, 2.25), 3410),
    );
    if (painted && canvas.width === width) return;
    renderer.setSize(width, Math.round((width * frame.height) / frame.width), false);
    paint();
  }
  function refreshTheme() {
    if (!canvas.isConnected || light() === day) return;
    day = light();
    model.dispose();
    build();
    paint();
  }
  function lost() {
    painted = false;
    ready(false);
  }
  build();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  const themeObserver = new MutationObserver(refreshTheme);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", paint);
  return {
    update(next: readonly PondMarker[]) {
      const changed =
        next.length !== current.length ||
        next.some((pond, i) => pond.code !== current[i].code || pond.status !== current[i].status);
      current = next;
      if (light() !== day) {
        refreshTheme();
        return;
      }
      if (changed) {
        model.update(next);
        painted = false;
      }
      resize();
      if (painted) ready(true);
    },
    dispose() {
      resizeObserver.disconnect();
      themeObserver.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", paint);
      model.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
