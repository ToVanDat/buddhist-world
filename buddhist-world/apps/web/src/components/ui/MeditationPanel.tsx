import { useEffect, useRef, useState } from "react";
import { cancelPendingFocusRestore, restoreFocusAfterCommit } from "./focusRestore";
import { motion } from "framer-motion";
import { api } from "../../services/api";

interface MeditationPanelProps { onClose: () => void; userId: string }
interface MeditationSnapshot {
  version?: 1;
  minutes: number;
  remainingMs: number;
  endAt: number | null;
  completed: boolean;
  completedSessions: number;
  lastCompletedAt: string | null;
}
const DURATIONS = [1, 3, 5, 10, 15];
const STORAGE_KEY = "bw.meditation.local.v1";

function readSnapshot(storageKey: string): MeditationSnapshot {
  const fallback: MeditationSnapshot = {
    version: 1, minutes: 5, remainingMs: 5 * 60_000, endAt: null,
    completed: false, completedSessions: 0, lastCompletedAt: null,
  };
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return fallback;
    const value = JSON.parse(raw) as Partial<MeditationSnapshot>;
    if (value.version !== 1 || !DURATIONS.includes(Number(value.minutes)) ||
        !Number.isFinite(value.remainingMs) || Number(value.remainingMs) < 0 ||
        !(value.endAt === null || (typeof value.endAt === "number" && Number.isFinite(value.endAt))) ||
        !Number.isSafeInteger(value.completedSessions) || Number(value.completedSessions) < 0 ||
        typeof value.completed !== "boolean") return fallback;
    return {
      version: 1,
      minutes: Number(value.minutes),
      remainingMs: Math.min(Number(value.remainingMs), Number(value.minutes) * 60_000),
      endAt: value.endAt ?? null,
      completed: value.completed,
      completedSessions: Number(value.completedSessions),
      lastCompletedAt: typeof value.lastCompletedAt === "string" ? value.lastCompletedAt : null,
    };
  } catch {
    return fallback;
  }
}

export function MeditationPanel({ onClose, userId }: MeditationPanelProps) {
  const dialogRef = useRef<HTMLElement | null>(null);
  const focusRestoreFrame = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const storageKey = STORAGE_KEY + ":" + userId;
  const [initial] = useState(() => readSnapshot(storageKey));
  const [syncReady, setSyncReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState("Đang tải tiến độ thiền định…");
  const lastSynced = useRef("");
  // Prevent a previous account\u2019s state from being persisted under a newly selected account.
  const hydratedStorageKey = useRef<string | null>(null);
  const [minutes, setMinutes] = useState(initial.minutes);
  const [remainingMs, setRemainingMs] = useState(initial.remainingMs);
  const [endAt, setEndAt] = useState<number | null>(initial.endAt);
  const [completed, setCompleted] = useState(initial.completed);
  const [completedSessions, setCompletedSessions] = useState(initial.completedSessions);
  const [lastCompletedAt, setLastCompletedAt] = useState<string | null>(initial.lastCompletedAt);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    hydratedStorageKey.current = null;
    lastSynced.current = "";
    setSyncReady(false);
    const localSnapshot = readSnapshot(storageKey);
    setMinutes(localSnapshot.minutes);
    setRemainingMs(localSnapshot.remainingMs);
    setEndAt(localSnapshot.endAt);
    setCompleted(localSnapshot.completed);
    setCompletedSessions(localSnapshot.completedSessions);
    setLastCompletedAt(localSnapshot.lastCompletedAt);
    void api<{ progress: MeditationSnapshot | null }>("/me/meditation-progress", { signal: controller.signal })
      .then(({ progress }) => {
        if (!active || controller.signal.aborted) return;
        if (progress) {
          setMinutes(progress.minutes);
          setRemainingMs(progress.endAt === null ? progress.remainingMs : Math.max(0, progress.endAt - Date.now()));
          setEndAt(progress.endAt);
          setCompleted(progress.completed);
          setCompletedSessions(progress.completedSessions);
          setLastCompletedAt(progress.lastCompletedAt);
        }
        hydratedStorageKey.current = storageKey;
        setSyncStatus("Đã tải tiến độ từ tài khoản.");
        setSyncReady(true);
      })
      .catch((cause: unknown) => {
        if (!active || controller.signal.aborted || (cause instanceof Error && cause.name === "AbortError")) return;
        hydratedStorageKey.current = storageKey;
        setSyncStatus("Máy chủ chưa sẵn sàng; tiến độ vẫn được lưu trên thiết bị này.");
        setSyncReady(true);
      });
    return () => { active = false; controller.abort(); };
  }, [userId]);

  useEffect(() => {
    if (endAt === null) return;
    let finished = false;
    const tick = () => {
      const next = Math.max(0, endAt - Date.now());
      setRemainingMs(next);
      if (next === 0 && !finished) {
        finished = true;
        window.clearInterval(timer);
        setEndAt(null);
        setCompleted(true);
        setCompletedSessions((count) => count + 1);
        setLastCompletedAt(new Date().toISOString());
      }
    };
    // The visible clock has one-second precision; avoid four state/storage writes per second.
    const timer = window.setInterval(tick, 1000);
    tick();
    return () => window.clearInterval(timer);
  }, [endAt]);

  useEffect(() => {
    cancelPendingFocusRestore(focusRestoreFrame);
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLElement>(".bw-feature-close")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && dialogRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.getAttribute("aria-hidden") !== "true");
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (!dialogRef.current.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      restoreFocusAfterCommit(previousFocus, focusRestoreFrame);
    };
  }, []);

  useEffect(() => {
    if (!syncReady || hydratedStorageKey.current !== storageKey) return;
    const snapshot: MeditationSnapshot = {
      version: 1, minutes, remainingMs, endAt, completed,
      completedSessions, lastCompletedAt,
    };
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(snapshot));
    } catch {
      // Private browsing / storage quota: the timer remains usable for this visit.
    }
  }, [minutes, remainingMs, endAt, completed, completedSessions, lastCompletedAt, storageKey, syncReady]);

  useEffect(() => {
    if (!syncReady || hydratedStorageKey.current !== storageKey) return;
    const snapshot = {
      minutes,
      remainingMs: endAt === null ? remainingMs : Math.max(0, endAt - Date.now()),
      endAt,
      completed,
      completedSessions,
      lastCompletedAt,
    };
    // While running, the end timestamp is authoritative; avoid a network write every clock tick.
    const fingerprint = JSON.stringify({
      minutes, pausedRemainingMs: endAt === null ? remainingMs : null,
      endAt, completed, completedSessions, lastCompletedAt,
    });
    if (fingerprint === lastSynced.current) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void api("/me/meditation-progress", {
        method: "PUT", body: JSON.stringify(snapshot), signal: controller.signal,
      })
        .then(() => {
          if (controller.signal.aborted) return;
          lastSynced.current = fingerprint;
          setSyncStatus("Đã đồng bộ tiến độ với tài khoản.");
        })
        .catch((cause: unknown) => {
          if (controller.signal.aborted || (cause instanceof Error && cause.name === "AbortError")) return;
          setSyncStatus("Chưa thể đồng bộ máy chủ. Bản lưu trên thiết bị vẫn được giữ.");
        });
    }, 450);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [minutes, remainingMs, endAt, completed, completedSessions, lastCompletedAt, syncReady]);

  function chooseDuration(value: number) {
    if (endAt !== null) return;
    setMinutes(value);
    setRemainingMs(value * 60_000);
    setCompleted(false);
  }
  function startOrResume() {
    const duration = remainingMs > 0 ? remainingMs : minutes * 60_000;
    setRemainingMs(duration);
    setCompleted(false);
    setEndAt(Date.now() + duration);
  }
  function pause() {
    if (endAt !== null) setRemainingMs(Math.max(0, endAt - Date.now()));
    setEndAt(null);
  }
  function reset() {
    setEndAt(null);
    setRemainingMs(minutes * 60_000);
    setCompleted(false);
  }

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const timeLabel = `${String(Math.floor(totalSeconds / 60)).padStart(2, "0")}:${String(totalSeconds % 60).padStart(2, "0")}`;
  const running = endAt !== null;

  return (
    <motion.div className="bw-feature-backdrop" data-ui role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section ref={dialogRef} className="bw-feature-panel bw-meditation-panel" role="dialog" aria-modal="true" aria-labelledby="bw-meditation-title"
        initial={{ opacity: 0, y: 16, scale: .985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }}>
        <header className="bw-feature-heading">
          <div><span>KHOẢNG LẶNG · THỰC HÀNH CÁ NHÂN</span><h2 id="bw-meditation-title">Trở về với hơi thở</h2><p>Không cần vội vàng. Hãy dành một chút thời gian cho hiện tại.</p></div>
          <button type="button" className="bw-feature-close" onClick={onClose} aria-label="Đóng thiền định">×</button>
        </header>
        <div className={`bw-breath-stage${running ? " is-running" : ""}`} aria-hidden="true"><div className="bw-breath-orbit"><span /><i>AN</i></div></div>
        <p className="bw-meditation-guidance" aria-live="polite">{completed ? "Buổi thực hành đã hoàn tất. Cảm ơn bạn đã dành thời gian cho chính mình." : running ? "Hít vào nhẹ nhàng… thở ra chậm rãi…" : "Ngồi thoải mái, thả lỏng vai và quan sát hơi thở tự nhiên."}</p>
        <div className="bw-meditation-clock" role="timer" aria-label={`Thời gian còn lại ${timeLabel}`}>{timeLabel}</div>
        <div className="bw-meditation-durations" aria-label="Chọn thời lượng">
          {DURATIONS.map((duration) => <button key={duration} type="button" disabled={running} aria-pressed={minutes === duration} onClick={() => chooseDuration(duration)}>{duration} phút</button>)}
        </div>
        <div className="bw-meditation-actions">
          {running ? <button type="button" className="bw-feature-action" onClick={pause}>TẠM DỪNG</button> : <button type="button" className="bw-feature-action" onClick={startOrResume}>{completed ? "THỰC HÀNH LẠI" : remainingMs < minutes * 60_000 ? "TIẾP TỤC" : "BẮT ĐẦU"}</button>}
          <button type="button" className="bw-feature-secondary" onClick={reset}>ĐẶT LẠI</button>
        </div>
        <p className="bw-meditation-history" aria-live="polite">Đã hoàn tất {completedSessions} buổi{lastCompletedAt ? ` · Gần nhất ${new Date(lastCompletedAt).toLocaleString("vi-VN")}` : ""}.</p>
        <p className="bw-meditation-history" role="status">{syncStatus}</p>
        <p className="bw-meditation-disclaimer">Tiến độ được lưu trên tài khoản và bản sao cục bộ của thiết bị này. Đây là ghi nhận thực hành cá nhân, không tự động cấp phần thưởng trong game.</p>
      </motion.section>
    </motion.div>
  );
}
