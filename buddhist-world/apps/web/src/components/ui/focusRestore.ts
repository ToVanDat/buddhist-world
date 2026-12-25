type PendingFocusFrame = { current: number | null; target?: HTMLElement | null };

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
  // React StrictMode replays effect setup/cleanup in development. Preserve the
  // first opener across that replay instead of capturing the dialog's close
  // button during the second setup.
  if (frame.target === undefined) frame.target = target;
  cancelPendingFocusRestore(frame);
  frame.current = window.requestAnimationFrame(() => {
    frame.current = null;
    if (frame.target?.isConnected) frame.target.focus({ preventScroll: true });
    frame.target = undefined;
  });
}
