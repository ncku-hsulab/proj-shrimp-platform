import { DirectionalLight, HemisphereLight, OrthographicCamera, Scene, WebGLRenderer } from "three";
import { type Projection } from "../projection";
import { aim } from "./camera";
import type { PlanSite } from "../geometry";
import { createModel } from "./model";
import type { PondMarker } from "../SitePlan";

// Stopping sharpens the still frame. During a turn cap the number of
// fragments shaded for water and floor, even on a zoomed retina canvas.
const motionWidth = 680;

export function drawSite(
  canvas: HTMLCanvasElement,
  site: PlanSite,
  ponds: readonly PondMarker[],
  initial: Projection,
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
  const camera = new OrthographicCamera(-1, 1, 1, -1, 10, 6000);
  let pose = initial;
  aim(camera, pose);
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
    model.orbiting(pose.tilt !== 1);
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
      Math.min(
        canvas.clientWidth * Math.min(devicePixelRatio * 1.35, 2.25),
        pose.tilt === 1 ? 3410 : motionWidth,
      ),
    );
    const height = Math.round((width * pose.height) / pose.width);
    if (painted && canvas.width === width && canvas.height === height) return;
    renderer.setSize(width, height, false);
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
  // The rail and the inspector resize the CSS viewport continuously. Reuse
  // the same render buffer during that short motion and sharpen it on settle.
  let settle: ReturnType<typeof setTimeout> | undefined;
  const resizeObserver = new ResizeObserver(() => {
    clearTimeout(settle);
    if (!painted) resize();
    else if (pose.tilt === 1) settle = setTimeout(resize, 85);
  });
  resizeObserver.observe(canvas);
  const themeObserver = new MutationObserver(refreshTheme);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", paint);
  return {
    move(next: Projection) {
      if (pose.tilt === next.tilt) return;
      const starting = pose.tilt === 1;
      pose = next;
      aim(camera, pose);
      if (starting || pose.tilt === 1) {
        clearTimeout(settle);
        model.orbiting(pose.tilt !== 1);
      }
      // Resize the backing store only at either end of the orbit. At 400%
      // zoom, rendering full-resolution water every frame would stall mobile GPUs.
      if (pose.tilt === 1) {
        painted = false;
        resize();
      } else {
        if (starting && canvas.width > motionWidth)
          renderer.setSize(
            motionWidth,
            Math.round((motionWidth * pose.height) / pose.width),
            false,
          );
        paint();
      }
    },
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
      // A warm scene may be attached midway through a turn. In that case
      // move() has already painted to the shared motion buffer.
      if (!painted || pose.tilt === 1) resize();
      if (painted) ready(true);
    },
    dispose() {
      clearTimeout(settle);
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
