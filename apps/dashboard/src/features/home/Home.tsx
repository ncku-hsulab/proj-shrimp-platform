import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useApp } from "@/app/context";
import { sites, writable } from "@/lib/farm";
import type { Site } from "@/api/client";
import { Scene } from "./Scene";
import "./home.css";

function Caption({ name, detail, path }: { name: string; detail: string; path?: string }) {
  return (
    <span className="entry-caption">
      <span>
        <strong data-journey={path}>{name}</strong>
        <small>{detail}</small>
      </span>
      <ArrowRight size={23} aria-hidden />
    </span>
  );
}
export function Home({ place }: { place?: Site }) {
  const { board, user, select } = useApp();
  return (
    <div className="home-stage">
      <h1>
        <span data-journey={place ? "/sites/" + place : undefined}>
          {place ? sites[place] : "選擇場域"}
        </span>
      </h1>
      {place ? (
        <nav aria-label="選擇入口" className="entry-options">
          <Link
            className="entry-option"
            to="/work"
            aria-label="作業流程"
            onClick={() => select(place)}
          >
            <Scene kind="work" />
            <Caption
              path="/work"
              name="作業流程"
              detail={
                writable(user, place) ? "登記作業、交班與維護資料" : "查閱作業與交班紀錄 · 唯讀"
              }
            />
          </Link>
          <Link
            className="entry-option"
            to="/dashboard"
            aria-label="分析瀏覽"
            onClick={() => select(place)}
          >
            <Scene kind="browse" />
            <Caption name="分析瀏覽" detail="場域總覽、趨勢與報表" />
          </Link>
        </nav>
      ) : (
        <nav aria-label="選擇場域" className="entry-options">
          {(Object.keys(sites) as Site[]).map((code) => {
            const ponds = board.ponds.filter((p) => p.site === code);
            if (!ponds.length) return null;
            return (
              <Link
                className="entry-option"
                aria-label={sites[code]}
                to="/sites/$site"
                params={{ site: code }}
                key={code}
              >
                <Scene kind={code} />
                <Caption
                  path={"/sites/" + code}
                  name={sites[code]}
                  detail={ponds.length + " 個池位" + (!writable(user, code) ? " · 唯讀" : "")}
                />
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
