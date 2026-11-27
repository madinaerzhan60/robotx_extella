"use client";
import { useI18n } from "@/lib/i18n/provider";
export function EmergencyStop({
  locked,
  onStop,
  onUnlock,
}: {
  locked: boolean;
  onStop: () => void;
  onUnlock: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="stop-controls">
      <button className="stop" onClick={onStop} aria-label={t.emergency}>
        ■ <span>{locked ? t.stopped : t.stop}</span>
      </button>
      {locked && (
        <button className="unlock" onClick={onUnlock}>
          {t.unlock}
        </button>
      )}
    </div>
  );
}
