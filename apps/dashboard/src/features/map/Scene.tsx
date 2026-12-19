import { useLayoutEffect, useRef } from "react";
import { useSceneSession } from "./SceneSession";
import type { PlanSite } from "./geometry";
import type { PondMarker } from "./SitePlan";

export function Scene({
  site,
  ponds,
  ready,
}: {
  site: PlanSite;
  ponds: readonly PondMarker[];
  ready: (value: boolean) => void;
}) {
  const session = useSceneSession();
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(ponds);
  useLayoutEffect(() => {
    latest.current = ponds;
    if (host.current) session?.update(host.current, ponds);
  }, [session, ponds]);
  useLayoutEffect(() => {
    if (host.current) return session?.mount(host.current, site, () => latest.current, ready);
  }, [session, site, ready]);
  return <div ref={host} aria-hidden="true" style={{ display: "contents" }} />;
}
