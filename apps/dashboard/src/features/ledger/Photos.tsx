import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Selector, Button, Field } from "@ui";
import { Camera, ChevronDown, ImagePlus } from "lucide-react";
import type { Photo, Event } from "@/api/types";
import { useApp } from "@/app/context";
import { formatTime } from "@/lib/time";
import { ApiError } from "@/api/client";
import { writable } from "@/lib/farm";
import "./photos.css";

const viewpoints = { top: "上方", side: "側面", bottom: "下方", other: "其他" };
export function Photos({ event }: { event: Event }) {
  const { area, api, user, client } = useApp();
  const [expanded, expand] = useState(false);
  const [view, setView] = useState<Photo["view"]>("other");
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File>();
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const key = ["photos", event.id];
  const photos = useQuery({ queryKey: key, queryFn: ({ signal }) => api.photos(event.id, signal) });
  const mutation = useMutation({
    mutationFn: (source: File) => api.addPhoto(event.id, view, caption.trim(), source),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: key });
      setFile(undefined);
      setCaption("");
      setError("");
      if (input.current) input.current.value = "";
    },
  });
  function pick(f?: File) {
    setFile(undefined);
    setError("");
    if (!f) return;
    if (f.type !== "image/jpeg" && f.type !== "image/png") {
      setError("僅接受 JPEG 或 PNG 照片");
      return;
    }
    if (f.size > 6 * 1024 * 1024) {
      setError("照片超過 6 MiB");
      return;
    }
    setFile(f);
  }
  return (
    <div className="photo-box">
      <button
        className="split"
        aria-expanded={expanded}
        type="button"
        onClick={() => expand((v) => !v)}
      >
        <span>
          <Camera size={16} />
          　作業照片 {photos.data?.length ?? ""}
        </span>
        <ChevronDown size={17} />
      </button>
      {photos.error && (
        <span className="error" role="alert">
          {photos.error.message}
        </span>
      )}
      {expanded && (
        <div className="photo-list stack">
          {photos.data?.map((p) => (
            <PhotoItem key={p.id} photo={p} />
          ))}
          {area === "work" && writable(user, event.site) && !event.replacedBy ? (
            <div className="stack">
              <div className="form-grid">
                <Field label="拍攝視角">
                  <Selector
                    value={view}
                    onValueChange={(nextChoice) => setView(nextChoice as Photo["view"])}
                  >
                    {Object.entries(viewpoints).map(([s, name]) => (
                      <option key={s} value={s}>
                        {name}
                      </option>
                    ))}
                  </Selector>
                </Field>
                <Field label="照片註解">
                  <input
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    maxLength={240}
                  />
                </Field>
              </div>
              <Field
                label="選擇照片"
                hint="JPEG 或 PNG，單張上限 6 MiB。儲存原檔，可能包含拍攝位置等資訊。"
              >
                <input
                  ref={input}
                  type="file"
                  accept="image/jpeg,image/png"
                  onChange={(e) => pick(e.target.files?.[0])}
                />
              </Field>
              {error || mutation.error ? (
                <div className="alert" role="alert">
                  {error ||
                    (mutation.error instanceof ApiError && mutation.error.status === 413
                      ? "照片上限 6 MiB，每邊最多 8,192 像素，總像素最多 25,165,824。"
                      : mutation.error?.message)}
                </div>
              ) : null}
              <Button
                disabled={!file}
                loading={mutation.isPending}
                onClick={() => {
                  if (file) mutation.mutate(file);
                }}
              >
                <ImagePlus size={16} />
                附加照片
              </Button>
            </div>
          ) : (
            !photos.data?.length && <span className="fine">尚未附加照片</span>
          )}
        </div>
      )}
    </div>
  );
}

function PhotoItem({ photo }: { photo: Photo }) {
  const { api } = useApp();
  const [show, setShow] = useState(false);
  const element = useRef<HTMLImageElement>(null);
  const image = useQuery({
    queryKey: ["image", photo.id],
    queryFn: ({ signal }) => api.photo(photo.id, signal),
    gcTime: 60_000,
    enabled: show,
    staleTime: Infinity,
  });
  useEffect(() => {
    if (!image.data || !show || !element.current) return;
    const src = URL.createObjectURL(image.data);
    element.current.src = src;
    return () => URL.revokeObjectURL(src);
  }, [image.data, show]);
  return (
    <figure className="event-photo">
      <button
        type="button"
        aria-expanded={show}
        className="inline-link"
        onClick={() => setShow((v) => !v)}
      >
        {show ? "收合" : "檢視"}
        {viewpoints[photo.view]}照片 · {photo.width} × {photo.height}
      </button>
      {show && image.data && (
        <img ref={element} alt={photo.caption || viewpoints[photo.view] + "照片"} />
      )}
      {image.isFetching && <div className="fine">正在讀取原圖…</div>}
      {image.error && <div role="alert">{image.error.message}</div>}
      <figcaption>
        {photo.caption}{" "}
        <span className="fine">
          {" "}
          {photo.uploadedBy} · {formatTime(photo.uploadedAt)}
        </span>
      </figcaption>
    </figure>
  );
}
