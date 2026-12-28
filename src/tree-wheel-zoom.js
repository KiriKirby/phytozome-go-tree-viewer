export const TREE_ZOOM_MIN_PERCENT = 25;
export const TREE_ZOOM_MAX_PERCENT = 400;

export function wheelDeltaPixels(event, pageHeight = 800) {
  const delta = Number(event?.deltaY) || 0;
  switch (event?.deltaMode) {
    case 1:
      return delta * 16;
    case 2:
      return delta * Math.max(1, Number(pageHeight) || 800);
    default:
      return delta;
  }
}

export function nextTreeZoomPercent(currentPercent, deltaPixels) {
  const current = Math.max(
    TREE_ZOOM_MIN_PERCENT,
    Math.min(TREE_ZOOM_MAX_PERCENT, Number(currentPercent) || 100),
  );
  // An exponential curve mirrors native browser zoom while preserving the
  // fine-grained deltas emitted by precision touchpads. A conventional
  // 100-pixel wheel notch changes the tree by about 7.7%, not 50-100%.
  const next = current * Math.exp(-(Number(deltaPixels) || 0) * 0.0008);
  return Math.round(Math.max(TREE_ZOOM_MIN_PERCENT, Math.min(TREE_ZOOM_MAX_PERCENT, next)) * 10) / 10;
}

export function treeZoomPercentForKey(currentPercent, key) {
  if (key === '0') return 100;
  if (key === '+' || key === '=') return nextTreeZoomPercent(currentPercent, -120);
  if (key === '-' || key === '_') return nextTreeZoomPercent(currentPercent, 120);
  return null;
}

export function setNativeRangeValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (setter) setter.call(input, String(value));
  else input.value = String(value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
