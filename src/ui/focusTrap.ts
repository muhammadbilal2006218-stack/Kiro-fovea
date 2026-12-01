/**
 * Where Tab should go inside a modal dialog that holds `count` focusable controls.
 *
 * `index` is the position of the control that has focus now, or -1 when focus is outside the list.
 * Returns the position to focus, or null when the browser's own Tab step is right and nothing needs doing.
 * Focus outside the list is pulled back in, so Tab can never leave the dialog.
 */
export function nextTabTarget(count: number, index: number, shift: boolean): number | null {
  if (count <= 0) return null;
  if (index < 0) return shift ? count - 1 : 0;
  if (shift && index === 0) return count - 1;
  if (!shift && index === count - 1) return 0;
  return null;
}

/** The part of an element that decides whether it can take focus. */
export interface FocusCandidate {
  isConnected: boolean;
  disabled?: boolean;
  getAttribute?: (name: string) => string | null;
}

/** True when the element is still on the page, not disabled, and not marked aria-disabled. */
export function canTakeFocus(el: FocusCandidate | null | undefined): el is FocusCandidate {
  if (!el || !el.isConnected) return false;
  if (el.disabled) return false;
  if (el.getAttribute?.('aria-disabled') === 'true') return false;
  return true;
}

/**
 * The first element in the list that can take focus. Used when a dialog closes: the control that had focus
 * before it opened comes first, then fallbacks. The first control can be disabled by then (for example the
 * End session button once the session has ended), and focus would otherwise fall to the page body.
 */
export function pickReturnFocus<T extends FocusCandidate>(candidates: ReadonlyArray<T | null | undefined>): T | null {
  for (const c of candidates) if (canTakeFocus(c)) return c as T;
  return null;
}
