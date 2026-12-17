import { Html } from "@react-three/drei";

/**
 * Indeterminate loading UI. Drei's useProgress store can publish loader events
 * synchronously while a Suspense child is rendering, which causes React's
 * cross-component setState warning. The world can still show a truthful
 * loading state without subscribing to that store.
 */
export function WorldLoading() {
  return (
    <Html center zIndexRange={[100, 0]}>
      <div className="bw-world-loading" role="status" aria-live="polite" aria-label="Đang tải thế giới">
        <span className="bw-world-loading-mark" aria-hidden="true">禅</span>
        <div className="bw-world-loading-copy">
          <strong>Đang khai mở thế giới</strong>
          <span>Đang tải cảnh quan, nhân vật và các chi tiết của ngôi chùa…</span>
        </div>
        <div className="bw-world-loading-track" role="progressbar" aria-label="Đang tải tài nguyên" aria-valuemin={0} aria-valuemax={100}>
          <span />
        </div>
        <span className="bw-world-loading-meta">Vui lòng chờ trong giây lát</span>
      </div>
    </Html>
  );
}
