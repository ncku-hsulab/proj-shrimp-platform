import type { KeyboardEvent } from "react";

// Numeric entry in a field sheet is sequential. Enter must never implicitly
// save the whole observation or open a folded section.
export function advanceField(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
  event.preventDefault();
  const field = event.currentTarget;
  if (!field.form || !field.reportValidity()) return;
  const series = field.closest("[data-entry-series]");
  const stops = field.form.querySelectorAll<HTMLElement>(
    "input:enabled:not([type=hidden], [type=radio], [type=checkbox]),textarea:enabled,button.choice-trigger:enabled,button.material-key:enabled",
  );
  for (const el of stops) {
    if (!(field.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
    // Inline modifiers (such as single/range) stay on the Tab order.
    // The next Enter goes straight to the next measurement.
    if (series?.contains(el) && el instanceof HTMLButtonElement) continue;
    if (!el.getClientRects().length || el.closest("[inert],[hidden]")) continue;
    el.focus();
    if (el instanceof HTMLInputElement && el.type === "number") el.select();
    return;
  }
  field.blur();
}
