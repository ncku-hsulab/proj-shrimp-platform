import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useIsPresent } from "motion/react";
import { ImagePlus } from "lucide-react";
import type { Pond } from "@/api/types";
import { sites } from "@/lib/farm";
import { useApp } from "@/app/context";
import { decodePondCode, readPondLink } from "./pondCode";
import "./scanner.css";

export function PondScanner({
  found,
  onlySite,
}: {
  onlySite?: Pond["site"];
  found: (pond: Pond) => void;
}) {
  const { board } = useApp();
  const present = useIsPresent();
  const [failed, fail] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const [message, tell] = useState("正在開啟相機…");
  const [file, setFile] = useState<File>();
  const resolve = useEffectEvent((value: string) => {
    const target = readPondLink(value, location.origin, board.ponds);
    if (target && onlySite && target.site !== onlySite) {
      tell("請掃描" + sites[onlySite] + "的池位標籤");
      return false;
    }
    if (target) found(target);
    else tell(value ? "請使用本系統的池位標籤" : "請一次只掃一張池位標籤");
    return !!target;
  });
  useEffect(() => {
    if (!present) return;
    let active = true;
    let timer = 0;
    let stream: MediaStream | undefined;
    const view = video.current!;
    function stop() {
      active = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      if (view.srcObject === stream) view.srcObject = null;
    }
    function hide() {
      if (document.hidden && active && !file) {
        stop();
        fail(true);
        tell("掃描已暫停，請重新開啟相機或選擇照片");
      }
    }
    async function camera() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (!active) {
          stop();
          return;
        }
        view.srcObject = stream;
        await view.play();
        if (!active) return;
        tell("將池位 QR Code 對準畫面中央");
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error();
        async function scan() {
          if (!active || !context) return;
          try {
            const side = Math.min(view.videoWidth, view.videoHeight);
            if (side && view.readyState >= 2) {
              const width = Math.min(side, 720);
              if (canvas.width !== width) canvas.width = canvas.height = width;
              context.drawImage(
                view,
                (view.videoWidth - side) / 2,
                (view.videoHeight - side) / 2,
                side,
                side,
                0,
                0,
                width,
                width,
              );
              const result = await decodePondCode(context.getImageData(0, 0, width, width));
              if (!active) return;
              if (result !== undefined && resolve(result)) {
                stop();
                return;
              }
            }
            timer = window.setTimeout(() => void scan(), 260);
          } catch {
            if (active) {
              stop();
              fail(true);
              tell("無法辨識，請改用池號查找");
            }
          }
        }
        void scan();
      } catch {
        if (active) {
          stop();
          fail(true);
          tell("無法開啟相機，請選照片或輸入池號");
        }
      }
    }
    async function upload(image: File) {
      if (image.size > 12 * 1024 * 1024) {
        tell("請選擇 12 MiB 以下的照片");
        return;
      }
      tell("正在辨識池位…");
      try {
        const code = await decodePondCode(image);
        if (!active) return;
        if (code === undefined) tell("沒有找到 QR Code，請重新選擇照片");
        else resolve(code);
      } catch {
        if (active) tell("無法辨識，請換張照片或輸入池號");
      }
    }
    if (file) void upload(file);
    else void camera();
    document.addEventListener("visibilitychange", hide);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", hide);
    };
  }, [file, present]);
  return (
    <div className="pond-scanner">
      <video
        ref={video}
        muted
        playsInline
        autoPlay
        aria-label="池位掃描畫面"
        hidden={failed || !!file}
      />
      <output>{message}</output>
      <label>
        <ImagePlus size={16} />
        選擇照片
        <input
          type="file"
          accept="image/jpeg,image/png"
          onChange={(e) => {
            const image = e.target.files?.[0];
            if (image) setFile(image);
            e.target.value = "";
          }}
        />
      </label>
    </div>
  );
}
