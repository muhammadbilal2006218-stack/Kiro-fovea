/** Scanlines and vignette over the whole app. Decorative: hidden from assistive tech, no pointer events. */
export function CrtOverlay() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-30">
      <div className="crt-scanlines crt-flicker absolute inset-0" />
      <div className="crt-vignette absolute inset-0" />
    </div>
  );
}
