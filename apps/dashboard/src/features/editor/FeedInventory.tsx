import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Plus, PencilLine, ChevronLeft } from "lucide-react";
import { Button, Field } from "@ui";
import { SearchBox } from "@/components/FarmControls";
import type { Material, Pond } from "@/api/types";
import { blankMaterial, isAdditive, sameCode } from "../materials/catalog";
import { MaterialEditor } from "../materials/MaterialEditor";
import { FirstMaterials } from "../materials/FirstMaterials";
import { MaterialMark } from "../materials/MaterialMark";
import type { FeedOption } from "./feedOptions";

export function FeedMark({ item, size }: { item: FeedOption; size: number }) {
  const reduced = useReducedMotion();
  return (
    <motion.span
      className="feed-mark"
      style={{ width: size, height: size }}
      layoutId={reduced ? undefined : "ration-" + item.code}
      transition={{ type: "spring", stiffness: 420, damping: 37 }}
    >
      {!item.visual && item.code === "藻" ? (
        <svg aria-hidden="true" width={size} height={size} viewBox="0 0 56 56">
          <path d="M21 5h14v6h-2v10l14 22q3 7-5 7H14q-8 0-5-7l14-22V11h-2Z" fill="#bee5e0" />
          <path d="M20 30q6-3 16 0l8 13q1 4-5 4H17q-6 0-5-4Z" fill="#449e72" />
          <path d="M20 6h16" stroke="#83b5ae" strokeWidth="5" strokeLinecap="round" />
          <g fill="#b7f2bd">
            <circle cx="27" cy="33" r="2" />
            <circle cx="34" cy="40" r="3" />
            <circle cx="21" cy="42" r="2" />
          </g>
        </svg>
      ) : (
        <MaterialMark item={item} size={size} />
      )}
    </motion.span>
  );
}

export function FeedInventory({
  pond,
  items,
  known,
  excluded,
  choose,
  returnToList,
}: {
  pond: Pond;
  items: FeedOption[];
  known: Material[];
  excluded: string[];
  choose: (item: FeedOption) => void;
  returnToList?: () => void;
}) {
  const [term, search] = useState("");
  const [manual, type] = useState(false);
  const [code, enter] = useState("");
  const [newItem, create] = useState<Material>();
  const filtered = items.filter((item) =>
    (item.code + " " + item.name).toLowerCase().includes(term.trim().toLowerCase()),
  );
  const existing = known.find((m) => sameCode(m.code, code));
  const match = items.find((m) => sameCode(m.code, code));
  const blocked =
    excluded.some((item) => sameCode(item, code)) ||
    (!!existing && (!existing.active || isAdditive(existing) || !match));
  const select = (item: FeedOption) => {
    type(false);
    choose(item);
  };
  const apply = () => {
    if (code.trim() && !blocked)
      select(match ?? { name: code.trim(), code: code.trim(), unit: "g", category: "feed" });
  };
  const bare = !items.length && !manual;
  return (
    <div className="feed-inventory">
      <div className="split">
        {returnToList && (
          <Button size="sm" variant="ghost" onClick={returnToList}>
            <ChevronLeft size={16} />
            返回
          </Button>
        )}
        <h3>{manual ? "手動輸入料號" : bare ? "這餐餵什麼？" : "選擇餌料"}</h3>
        {!bare && (
          <Button size="sm" variant="ghost" onClick={() => create(blankMaterial(pond.site))}>
            <Plus size={15} />
            新增品項
          </Button>
        )}
      </div>
      {manual ? (
        <div className="stack">
          <Field label="料號或名稱">
            <input
              name="code"
              value={code}
              maxLength={80}
              onChange={(e) => enter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  apply();
                }
              }}
            />
          </Field>
          {blocked && <p role="alert">這個料號已選取、已停用或屬於添加劑。</p>}
          <div className="split">
            <Button variant="ghost" onClick={() => type(false)}>
              從品項選取
            </Button>
            <Button disabled={!code.trim() || blocked} onClick={apply}>
              使用料號
            </Button>
          </div>
        </div>
      ) : bare ? (
        <FirstMaterials
          kind="feed"
          start={(category) => create(blankMaterial(pond.site, category))}
          manual={() => type(true)}
        />
      ) : (
        <>
          {items.length > 8 && (
            <SearchBox value={term} onChange={search} placeholder="搜尋品名或料號" />
          )}
          {filtered.length === 0 && <p className="fine">查無符合的餌料</p>}
          <div className="feed-shelf">
            {filtered.map((item) => (
              <motion.button
                className="material-key"
                type="button"
                key={item.code}
                whileTap={{ scale: 0.97 }}
                aria-label={item.code}
                onClick={() => select(item)}
              >
                <FeedMark item={item} size={56} />
                <strong>{item.code}</strong>
                <small>
                  {item.material ? (item.name === item.code ? item.unit : item.name) : item.source}
                </small>
              </motion.button>
            ))}
          </div>
          <Button variant="ghost" size="sm" onClick={() => type(true)}>
            <PencilLine size={15} />
            手動輸入料號
          </Button>
        </>
      )}
      {newItem && (
        <MaterialEditor
          item={newItem}
          only="feed"
          saved={(m) => select({ ...m, material: m })}
          close={() => create(undefined)}
        />
      )}
    </div>
  );
}
