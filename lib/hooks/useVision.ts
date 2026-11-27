"use client";
import { useEffect, useRef, useState } from "react";
import { loadDetector } from "@/lib/vision/detector";
import {
  PhoneWatch,
  personOffset,
  seesPhone,
  turnDirection,
} from "@/lib/vision/logic";

const TICK_MS = 500; // ~2 checks per second is enough and saves battery
const TURN_COOLDOWN_MS = 1500;

export type VisionStatus = "off" | "loading" | "on" | "error";

/**
 * Robot eyes. The front camera is only on while it is needed:
 *  - watchPhone: during Pomodoro focus → onPhone() when a phone is held ~1.5 s
 *  - follow:     robot connected → onTurn() to face the person
 */
export function useVision({
  watchPhone,
  follow,
  onPhone,
  onTurn,
}: {
  watchPhone: boolean;
  follow: boolean;
  onPhone: () => void;
  onTurn: (action: "spin_left" | "spin_right") => void;
}) {
  const [status, setStatus] = useState<VisionStatus>("off");
  const [phoneSeen, setPhoneSeen] = useState(false);
  const callbacks = useRef({ onPhone, onTurn, watchPhone, follow });
  useEffect(() => {
    callbacks.current = { onPhone, onTurn, watchPhone, follow };
  });
  const needed = watchPhone || follow;

  useEffect(() => {
    if (!needed) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    const watch = new PhoneWatch();
    let lastTurn = 0;
    const invert = process.env.NEXT_PUBLIC_TURN_INVERT === "true";

    (async () => {
      setStatus("loading");
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
        if (stopped) return;
        video.srcObject = stream;
        await video.play();
        const detector = await loadDetector();
        if (stopped) return;
        setStatus("on");
        timer = setInterval(() => {
          if (video.readyState < 2 || !video.videoWidth) return;
          let dets;
          try {
            dets = detector.detectForVideo(video, performance.now()).detections;
          } catch {
            return;
          }
          const now = Date.now();
          const { watchPhone, follow } = callbacks.current;
          const phone = watchPhone && seesPhone(dets);
          setPhoneSeen(phone);
          if (watchPhone && watch.update(phone, now))
            callbacks.current.onPhone();
          if (follow && now - lastTurn > TURN_COOLDOWN_MS) {
            const dir = turnDirection(
              personOffset(dets, video.videoWidth),
              0.3,
              invert,
            );
            if (dir) {
              lastTurn = now;
              callbacks.current.onTurn(dir);
            }
          }
        }, TICK_MS);
      } catch {
        if (!stopped) setStatus("error");
      }
    })();

    return () => {
      stopped = true;
      setStatus("off");
      clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
  }, [needed]);

  // When the camera is not needed it is simply off.
  return {
    status: needed ? status : ("off" as VisionStatus),
    phoneSeen: needed && phoneSeen,
  };
}
