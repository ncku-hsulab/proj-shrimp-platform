import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import type { Projection } from "./projection";
import type { PlanSite } from "./geometry";
import type { PondMarker } from "./SitePlan";
import type { drawSite } from "./scene/renderer";

type Surface = {
  site: PlanSite;
  canvas: HTMLCanvasElement;
  model: NonNullable<ReturnType<typeof drawSite>>;
  ready?: (rendered: boolean) => void;
};

// One GPU context per signed-in workspace. A different facility takes the
// slot immediately. Idle expiry and logout release all GPU allocations.
class SceneSession {
  private surface?: Surface;
  private expiry?: ReturnType<typeof setTimeout>;

  dispose() {
    clearTimeout(this.expiry);
    if (this.surface) {
      this.surface.ready = undefined;
      this.surface.model.dispose();
      this.surface.canvas.remove();
      this.surface = undefined;
    }
  }

  mount(
    host: HTMLElement,
    site: PlanSite,
    ponds: () => readonly PondMarker[],
    pose: () => Projection,
    ready: (ok: boolean) => void,
  ) {
    clearTimeout(this.expiry);
    let attached = true;
    if (this.surface?.site !== site) this.dispose();
    if (this.surface) {
      const surface = this.surface;
      surface.ready = ready;
      surface.canvas.dataset.warm = "";
      host.replaceChildren(surface.canvas);
      surface.model.move(pose());
      surface.model.update(ponds());
    } else {
      ready(false);
      // Keep the vector plan interactive if the optional WebGL chunk fails.
      void import("./scene/renderer")
        .then(({ drawSite }) => {
          if (!attached) return;
          const canvas = document.createElement("canvas");
          canvas.className = "site-model";
          host.replaceChildren(canvas);
          const model = drawSite(canvas, site, ponds(), pose(), (ok) => {
            if (this.surface?.canvas === canvas) this.surface.ready?.(ok);
          });
          if (model) this.surface = { site, canvas, model, ready };
          else canvas.remove();
        })
        .catch(() => {
          if (attached) {
            host.replaceChildren();
            ready(false);
          }
        });
    }
    return () => {
      attached = false;
      if (this.surface?.canvas.parentNode !== host) return;
      this.surface.ready = undefined;
      this.surface.canvas.remove();
      this.expiry = setTimeout(() => this.dispose(), 60_000);
    };
  }

  move(host: HTMLElement, pose: Projection) {
    if (this.surface?.canvas.parentNode === host) this.surface.model.move(pose);
  }

  update(host: HTMLElement, ponds: readonly PondMarker[]) {
    if (this.surface?.canvas.parentNode === host) this.surface.model.update(ponds);
  }
}
const Session = createContext<SceneSession | null>(null);
export function SceneProvider({ children }: { children: ReactNode }) {
  const [session] = useState(() => new SceneSession());
  useLayoutEffect(() => () => session.dispose(), [session]);
  return <Session.Provider value={session}>{children}</Session.Provider>;
}
export function useSceneSession() {
  return useContext(Session);
}
