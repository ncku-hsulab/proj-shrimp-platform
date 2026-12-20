import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Selector, Button, Field, Disclosure } from "@ui";
import { Camera, ImagePlus, X, Upload } from "lucide-react";
import type { Photo, Event } from "@/api/types";
import { useApp } from "@/app/context";
import { formatTime } from "@/lib/time";
import { ApiError } from "@/api/client";
import { writable } from "@/lib/farm";
import "./photos.css";

const viewpoints = { top: "上方", side: "側面", bottom: "下方", other: "其他" };
export function Photos({ event }: { event: Event }) {
  const { area, api, user, client } = useApp();

  const [view, setView] = useState<Photo["view"]>("other");
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File>();
  const [error, setError] = useState("");

  const key = ["photos", event.id];
  const photos = useQuery({ queryKey: key, queryFn: ({ signal }) => api.photos(event.id, signal) });
  const mutation = useMutation({
    mutationFn: (source: File) => api.addPhoto(event.id, view, caption.trim(), source),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: key });
      setFile(undefined);
      setCaption("");
      setError("");
    },
  });
  function pick(f?: File) {
    mutation.reset();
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
    <Disclosure
      className="photo-box"
      label={photos.data?.length ? "作業照片 · " + photos.data.length : "作業照片"}
      icon={<Camera size={16} />}
      summary={file ? "待附加" : null}
    >
      {photos.error && (
        <span className="error" role="alert">
          {photos.error.message}
        </span>
      )}

      <div className="photo-list stack">
        {photos.data?.map((p) => (
          <PhotoItem key={p.id} photo={p} />
        ))}
        {area === "work" && writable(user, event.site) && !event.replacedBy ? (
          <div className="stack">
            <PhotoPicker file={file} pick={pick} pending={mutation.isPending} />
            <div className="form-grid">
              <Field label="拍攝視角">
                <Selector
                  disabled={mutation.isPending}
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
                  disabled={mutation.isPending}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={240}
                />
              </Field>
            </div>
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
              <Upload size={16} />
              附加照片
            </Button>
          </div>
        ) : (
          !photos.data?.length && <span className="fine">尚未附加照片</span>
        )}
      </div>
    </Disclosure>
  );
}

function LocalImage({ blob, alt }: { blob: Blob; alt: string }) {
  const element = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (!element.current) return;
    const url = URL.createObjectURL(blob);
    element.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <img ref={element} alt={alt} />;
}

function PhotoPicker({
  file,
  pick,
  pending,
}: {
  file?: File;
  pick: (file?: File) => void;
  pending: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div>
      <input
        hidden
        type="file"
        ref={input}
        aria-label="選擇照片"
        accept="image/jpeg,image/png"
        disabled={pending}
        onChange={(e) => {
          const next = e.currentTarget.files?.[0];
          if (next) pick(next);
          e.currentTarget.value = "";
        }}
      />
      <div className="photo-picker">
        <button
          type="button"
          disabled={pending}
          aria-label={file ? "更換照片" : "選擇照片"}
          onClick={() => input.current?.click()}
        >
          {file ? <LocalImage blob={file} alt="" /> : <ImagePlus size={18} />}
          <span>{file?.name ?? "選擇照片"}</span>
          {file && <span className="fine">更換</span>}
        </button>
        {file && (
          <Button
            variant="ghost"
            disabled={pending}
            aria-label="移除已選照片"
            onClick={() => pick()}
          >
            <X size={16} />
          </Button>
        )}
      </div>
      <p className="fine">JPEG 或 PNG，單張上限 6 MiB。儲存原檔，可能包含拍攝位置等資訊。</p>
    </div>
  );
}

function PhotoItem({ photo }: { photo: Photo }) {
  const [show, setShow] = useState(false);
  return (
    <figure className="event-photo">
      <Disclosure
        label={(show ? "收合" : "檢視") + viewpoints[photo.view] + "照片"}
        open={show}
        onOpenChange={setShow}
        summary={photo.width + " × " + photo.height}
      >
        <PhotoPreview photo={photo} />
      </Disclosure>
      <figcaption>
        {photo.caption}{" "}
        <span className="fine">
          {photo.uploadedBy} · {formatTime(photo.uploadedAt)}
        </span>
      </figcaption>
    </figure>
  );
}

function PhotoPreview({ photo }: { photo: Photo }) {
  const { api } = useApp();
  const image = useQuery({
    queryKey: ["image", photo.id],
    queryFn: ({ signal }) => api.photo(photo.id, signal),
    gcTime: 60_000,
    staleTime: Infinity,
  });
  return (
    <div className="photo-preview" style={{ aspectRatio: photo.width + "/" + photo.height }}>
      {image.data ? (
        <LocalImage blob={image.data} alt={photo.caption || viewpoints[photo.view] + "照片"} />
      ) : image.error ? (
        <div role="alert">{image.error.message}</div>
      ) : (
        <span className="fine">正在讀取原圖…</span>
      )}
    </div>
  );
}
