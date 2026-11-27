"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import type { Emotion } from "@/components/face/emotions";
export function useEmotion(initial: Emotion = "happy") {
  const [emotion, setEmotion] = useState<Emotion>(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const interact = useCallback((next: Emotion = "happy") => {
    setEmotion(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setEmotion("sleepy"), 120000);
  }, []);
  useEffect(() => {
    timer.current = setTimeout(() => setEmotion("sleepy"), 120000);
    return () => clearTimeout(timer.current);
  }, []);
  return { emotion, interact };
}
