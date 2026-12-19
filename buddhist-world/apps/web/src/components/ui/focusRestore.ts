type PendingFocusFrame = { current: number | null };

/**
 * Defer focus restoration until React has finished committing an unmount.
 * A pending frame is cancelled when StrictMode replays an effect, so the
 * development-only cleanup cannot steal focus from a still-mounted dialog.
 */
export function cancelPendingFocusRestore(frame: PendingFocusFrame): void {
  if (frame.current !== null) {
    window.cancelAnimationFrame(frame.current);
    frame.current = null;
  }
}

export function restoreFocusAfterCommit(
  target: HTMLElement | null,
  frame: PendingFocusFrame,
): void {
  cancelPendingFocusRestore(frame);
  frame.current = window.requestAnimationFrame(() => {
    frame.current = null;
    if (target?.isConnected) target.focus({ preventScroll: true });
  });
}
