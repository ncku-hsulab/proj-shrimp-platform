// Keep the browser's user activation. Embedded browsers can ignore print()
// without throwing, while others enter print mode after the call returns.
export function requestPrint(onBlocked: () => void) {
  const timer = window.setTimeout(() => {
    window.removeEventListener("beforeprint", started);
    onBlocked();
  }, 2400);
  function started() {
    window.clearTimeout(timer);
  }
  window.addEventListener("beforeprint", started, { once: true });
  try {
    window.print();
  } catch {
    window.clearTimeout(timer);
    window.removeEventListener("beforeprint", started);
    onBlocked();
  }
}
