import { Link } from "@tanstack/react-router";
import { ArrowUpRight, History } from "lucide-react";
import { useWorkspaceWriter } from "@/app/state";
import { useApp } from "@/app/context";
import type { Snapshot } from "@/api/types";
import { fmt } from "@/lib/farm";
import { localSecond, shortDate } from "@/lib/time";
import { useTimeline, dayStart, dayMs } from "./timeline";
import { ArchiveReadings } from "./ArchiveReadings";

export function ReplayArchive({
  snapshot,
  pond,
  onJump,
}: {
  snapshot: Snapshot;
  pond: string;
  onJump: (value: Date) => void;
}) {
  const { site, area } = useApp();
  const write = useWorkspaceWriter();
  const day = snapshot.at.slice(0, 10);
  const coverage = snapshot.archive?.find((p) => p.pond === pond);
  const recent = coverage?.days.at(-1);
  const kinds = snapshot.archiveKinds ?? [];
  const timeline = useTimeline().data;
  const days = Array.from({ length: 7 }, (_, i) => {
    const key = localSecond(new Date(dayStart(day) - (6 - i) * dayMs)).slice(0, 10);
    return { key, count: timeline?.get(key)?.sourceCount ?? 0 };
  });
  const peak = Math.max(...days.map((d) => d.count));
  const destination = area === "browse" ? "/activity" : "/records";
  function view(date: string, code?: string, kind?: string) {
    write("sourceHistory", true);
    write("archive/" + site, { day: date, pond: code, kind });
  }
  return (
    <>
      <section className="pond-section archive-context">
        <div className="split">
          <h3>{pond} 原表紀錄</h3>
          <time>{day}</time>
        </div>
        {recent?.day === day ? (
          <Link to={destination} onClick={() => view(day, pond)}>
            本池當日 {fmt(recent.count)} 筆 <ArrowUpRight size={15} />
          </Link>
        ) : (
          <p>當日沒有對應 {pond} 的原表紀錄。</p>
        )}
        {recent && recent.day !== day && (
          <div className="archive-nearest">
            <Link to={destination} onClick={() => view(recent.day, pond)}>
              最近 {recent.day} · {fmt(recent.count)} 筆 <ArrowUpRight size={14} />
            </Link>
            <button
              onClick={() => onJump(new Date(dayStart(recent.day) + dayMs - 1000))}
              aria-label={"回看 " + recent.day + " 日末池況"}
            >
              <History size={15} />
              回看
            </button>
          </div>
        )}
        {coverage && <ArchiveReadings key={pond} data={coverage} />}
      </section>
      {(peak > 0 || kinds.length > 0) && (
        <section className="pond-section archive-context">
          <div className="split">
            <h3>全場原表筆數</h3>
            <time>
              {shortDate(days[0].key)} – {shortDate(day)}
            </time>
          </div>
          {peak > 0 && (
            <div className="archive-week">
              {days.map(({ key, count }) => (
                <Link
                  key={key}
                  to={destination}
                  disabled={!count}
                  onClick={() => view(key)}
                  aria-label={key + " 全場原表 " + count + " 筆"}
                >
                  <span>{fmt(count)}</span>
                  <i style={{ height: count ? Math.max(3, (36 * count) / peak) : 1 }} />
                  <time>{key.slice(-2)}日</time>
                </Link>
              ))}
            </div>
          )}
          {kinds.map(({ kind, count }) => (
            <Link key={kind} to={destination} onClick={() => view(day, undefined, kind)}>
              {shortDate(day)} · {kind}
              <span>{fmt(count)} 筆</span>
              <ArrowUpRight size={14} />
            </Link>
          ))}
          <p className="fine">依原表日期統計整天，包含其他池位及未標池號的紀錄。</p>
        </section>
      )}
    </>
  );
}
