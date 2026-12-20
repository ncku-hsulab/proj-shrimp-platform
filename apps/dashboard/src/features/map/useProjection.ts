import { useLayoutEffect, useRef, useState } from "react";
import { plan, projection, relief } from "./projection";

// A reversed gesture continues from the displayed angle. No animation loop
// runs while the field is at rest.
export function useProjection(raised: boolean) {
  const target = raised ? relief : plan;
  const [pose, setPose] = useState(target);
  const shown = useRef(pose);
  useLayoutEffect(() => {
    shown.current = pose;
  }, [pose]);
  useLayoutEffect(() => {
    const start = shown.current.tilt;
    const distance = target.tilt - start;
    if (!distance) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let frame: number;
    const finish = () => {
      cancelAnimationFrame(frame);
      setPose(target);
    };
    if (reduce.matches) return finish();

    const duration = 560 * Math.sqrt(Math.abs(distance));
    let since: number | undefined;
    function step(now: number) {
      since ??= now;
      const t = Math.min(1, (now - since) / duration);
      if (t >= 1) return finish();
      if (t > 0) setPose(projection(start + distance * (t * t * (3 - 2 * t))));
      frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
    reduce.addEventListener("change", finish);
    return () => {
      cancelAnimationFrame(frame);
      reduce.removeEventListener("change", finish);
    };
  }, [target]);
  return pose;
}
