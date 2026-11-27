"use client";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useStore } from "@/lib/store";
import { useI18n } from "@/lib/i18n/provider";
import type { Emotion } from "./emotions";

/**
 * Study Buddy face — drawn in SVG so it is sharp on any phone.
 * Colours come from CSS: --face (eyes) and --cheek (blush), see globals.css.
 */

const EYES = [170, 330]; // eye centres (x)
const EYE_Y = 140;

type EyeShape = { w: number; h: number; dy: number; rx: number };
const shapes: Record<Emotion, EyeShape> = {
  happy: { w: 74, h: 96, dy: 0, rx: 34 },
  excited: { w: 86, h: 108, dy: -4, rx: 40 },
  angry: { w: 78, h: 84, dy: 6, rx: 30 },
  sleepy: { w: 78, h: 10, dy: 30, rx: 5 },
  listening: { w: 82, h: 106, dy: -4, rx: 38 },
  thinking: { w: 66, h: 84, dy: 0, rx: 30 },
  speaking: { w: 74, h: 96, dy: 0, rx: 34 },
  focus: { w: 84, h: 46, dy: 18, rx: 20 },
};

const mouths: Partial<Record<Emotion, string>> = {
  happy: "M 222 238 Q 250 262 278 238",
  excited: "M 214 232 Q 250 286 286 232 Z",
  angry: "M 226 254 Q 250 236 274 254",
  sleepy: "M 242 246 Q 250 252 258 246",
  listening: "M 240 244 Q 250 254 260 244",
  thinking: "M 236 248 Q 254 244 268 240",
  focus: "M 230 246 L 270 246",
};

export function RobotFace({
  emotion,
  speaking = false,
}: {
  emotion: Emotion;
  speaking?: boolean;
}) {
  const { t } = useI18n();
  const systemReduced = useReducedMotion();
  const { data } = useStore();
  const reduced = !!(systemReduced || data.profiles[0]?.reduced_motion);
  const [blink, setBlink] = useState(false);
  const [gaze, setGaze] = useState({ x: 0, y: 0 });

  // Natural blinking every 2–6 s
  useEffect(() => {
    if (reduced) return;
    let timer: ReturnType<typeof setTimeout>;
    let open: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(
        () => {
          setBlink(true);
          open = setTimeout(() => {
            setBlink(false);
            next();
          }, 130);
        },
        2000 + Math.random() * 4000,
      );
    };
    next();
    return () => {
      clearTimeout(timer);
      clearTimeout(open);
    };
  }, [reduced]);

  // Eyes wander a little so the robot feels alive
  useEffect(() => {
    if (reduced) return;
    const wander = setInterval(() => {
      setGaze(
        Math.random() < 0.4
          ? { x: 0, y: 0 }
          : { x: (Math.random() - 0.5) * 26, y: (Math.random() - 0.5) * 12 },
      );
    }, 2600);
    return () => clearInterval(wander);
  }, [reduced]);

  const shape = shapes[emotion];
  const look =
    emotion === "thinking"
      ? { x: 16, y: -16 }
      : ["happy", "speaking", "listening", "focus"].includes(emotion)
        ? gaze
        : { x: 0, y: 0 };
  const canBlink = !["happy", "sleepy"].includes(emotion);
  const cheeks = ["happy", "excited", "speaking"].includes(emotion);
  const spring = { type: "spring" as const, stiffness: 220, damping: 22 };

  return (
    <svg
      viewBox="0 0 500 320"
      className={`robot-svg mood-${emotion}`}
      role="img"
      aria-label={`${t.faceLabel} ${t[emotion]}`}
    >
      <defs>
        <filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <motion.g
        filter="url(#glow)"
        animate={
          reduced
            ? {}
            : emotion === "excited"
              ? { y: [0, -14, 0] }
              : emotion === "sleepy"
                ? { y: [0, 6, 0] }
                : { y: [0, -3, 0] }
        }
        transition={{
          duration: emotion === "excited" ? 0.6 : emotion === "sleepy" ? 4 : 5,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      >
        {/* Eyes */}
        <motion.g
          animate={{ x: look.x, y: look.y }}
          transition={{ type: "spring", stiffness: 90, damping: 14 }}
        >
          {EYES.map((cx, i) => (
            <motion.g
              key={cx}
              animate={{ scaleY: blink && canBlink ? 0.08 : 1 }}
              transition={{ duration: 0.08 }}
              style={{ transformOrigin: `${cx}px ${EYE_Y}px` }}
            >
              {emotion === "happy" ? (
                <motion.path
                  initial={false}
                  d={`M ${cx - 36} ${EYE_Y + 14} Q ${cx} ${EYE_Y - 44} ${cx + 36} ${EYE_Y + 14}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="22"
                  strokeLinecap="round"
                />
              ) : (
                <>
                  <motion.rect
                    initial={false}
                    animate={{
                      x: cx - shape.w / 2,
                      y: EYE_Y - shape.h / 2 + shape.dy,
                      width: shape.w,
                      height: shape.h,
                      rx: shape.rx,
                    }}
                    transition={spring}
                    fill="currentColor"
                  />
                  {/* shiny highlights */}
                  {emotion !== "sleepy" && emotion !== "focus" && (
                    <>
                      <motion.circle
                        initial={false}
                        animate={{
                          cx: cx + shape.w * 0.18,
                          cy: EYE_Y - shape.h * 0.22 + shape.dy,
                        }}
                        transition={spring}
                        r={emotion === "excited" ? 15 : 11}
                        fill="#fff"
                      />
                      <motion.circle
                        initial={false}
                        animate={{
                          cx: cx - shape.w * 0.16,
                          cy: EYE_Y + shape.h * 0.2 + shape.dy,
                        }}
                        transition={spring}
                        r={emotion === "excited" ? 7 : 5}
                        fill="#fff"
                        opacity={0.85}
                      />
                    </>
                  )}
                  {/* angry eyelids: slanted cut toward the middle */}
                  {emotion === "angry" && (
                    <polygon
                      points={
                        i === 0
                          ? `${cx - 50},${EYE_Y - 60} ${cx + 50},${EYE_Y - 60} ${cx + 50},${EYE_Y - 4}`
                          : `${cx - 50},${EYE_Y - 60} ${cx + 50},${EYE_Y - 60} ${cx - 50},${EYE_Y - 4}`
                      }
                      fill="#000"
                    />
                  )}
                </>
              )}
            </motion.g>
          ))}
        </motion.g>

        {/* Cheeks */}
        <motion.g
          animate={{ opacity: cheeks ? 1 : 0 }}
          transition={{ duration: 0.3 }}
        >
          {[100, 400].map((cx) => (
            <ellipse
              key={cx}
              cx={cx}
              cy={EYE_Y + 70}
              rx="26"
              ry="13"
              className="cheek"
            />
          ))}
        </motion.g>

        {/* Mouth */}
        {speaking ? (
          <motion.ellipse
            cx="250"
            cy="248"
            rx="24"
            fill="currentColor"
            animate={{ ry: reduced ? 10 : [6, 20, 9, 16, 6] }}
            transition={{ duration: 0.7, repeat: Infinity }}
          />
        ) : (
          <motion.path
            initial={false}
            animate={{ d: mouths[emotion] || mouths.happy! }}
            transition={spring}
            fill={emotion === "excited" ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="10"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </motion.g>

      {/* Extras per emotion */}
      {emotion === "sleepy" &&
        ["z", "Z"].map((z, i) => (
          <motion.text
            key={z}
            x={70 + i * 26}
            y={80 - i * 30}
            fill="currentColor"
            fontSize={28 + i * 10}
            fontWeight="700"
            animate={reduced ? {} : { opacity: [0, 1, 0], y: [0, -12, -20] }}
            transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.8 }}
          >
            {z}
          </motion.text>
        ))}
      {emotion === "thinking" &&
        [226, 250, 274].map((x, i) => (
          <motion.circle
            key={x}
            cx={x}
            cy="292"
            r="6"
            fill="currentColor"
            animate={{ opacity: reduced ? 1 : [0.2, 1, 0.2] }}
            transition={{ duration: 1, repeat: Infinity, delay: i * 0.2 }}
          />
        ))}
      {emotion === "excited" &&
        [
          [70, 60],
          [440, 70],
          [60, 250],
          [450, 240],
        ].map(([x, y], i) => (
          <motion.path
            key={i}
            d={`M ${x} ${y - 14} L ${x + 4} ${y - 4} L ${x + 14} ${y} L ${x + 4} ${y + 4} L ${x} ${y + 14} L ${x - 4} ${y + 4} L ${x - 14} ${y} L ${x - 4} ${y - 4} Z`}
            fill="#fff6a8"
            animate={
              reduced ? {} : { scale: [0.4, 1.1, 0.4], rotate: [0, 45, 90] }
            }
            style={{ transformOrigin: `${x}px ${y}px` }}
            transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.3 }}
          />
        ))}
      {emotion === "listening" && (
        <motion.rect
          x="40"
          y="20"
          width="420"
          height="290"
          rx="110"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          animate={{ opacity: reduced ? 0.4 : [0.08, 0.55, 0.08] }}
          transition={{ duration: 1.4, repeat: Infinity }}
        />
      )}
      {emotion === "angry" && (
        <motion.g
          animate={reduced ? {} : { opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 0.9, repeat: Infinity }}
        >
          {/* little "vein" anger mark */}
          <path
            d="M 420 50 l 12 12 M 444 50 l -12 12 M 420 74 l 12 -12 M 444 74 l -12 -12"
            stroke="currentColor"
            strokeWidth="6"
            strokeLinecap="round"
          />
        </motion.g>
      )}
    </svg>
  );
}
