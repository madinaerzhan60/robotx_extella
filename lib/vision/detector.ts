"use client";
import type { Det } from "./logic";

/**
 * Free on-device object detection (MediaPipe, EfficientDet-Lite0, 80 COCO objects).
 * Loaded from a CDN at runtime, so no npm install is needed. Runs in the phone's browser:
 * camera frames never leave the phone.
 */
const VERSION = "1.2.3";
const BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/vision_bundle.mjs`;
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const MODEL =
  "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

type ObjectDetector = {
  detectForVideo(
    frame: HTMLVideoElement,
    timestamp: number,
  ): { detections: Det[] };
  close(): void;
};
type VisionModule = {
  FilesetResolver: { forVisionTasks(path: string): Promise<unknown> };
  ObjectDetector: {
    createFromOptions(
      fileset: unknown,
      options: Record<string, unknown>,
    ): Promise<ObjectDetector>;
  };
};

let loading: Promise<ObjectDetector> | null = null;

export function loadDetector() {
  loading ??= (async () => {
    const vision = (await import(
      /* webpackIgnore: true */ BUNDLE
    )) as VisionModule;
    const fileset = await vision.FilesetResolver.forVisionTasks(WASM);
    const options = (delegate: "GPU" | "CPU") => ({
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: "VIDEO",
      scoreThreshold: 0.4,
      maxResults: 5,
      categoryAllowlist: ["cell phone", "person"],
    });
    try {
      return await vision.ObjectDetector.createFromOptions(
        fileset,
        options("GPU"),
      );
    } catch {
      return await vision.ObjectDetector.createFromOptions(
        fileset,
        options("CPU"),
      );
    }
  })().catch((error) => {
    loading = null; // allow a retry later
    throw error;
  });
  return loading;
}
