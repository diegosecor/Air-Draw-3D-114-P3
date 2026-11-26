import { Vector3 } from 'three';

const FONT = '11px ui-monospace, "Cascadia Mono", Consolas, Menlo, monospace';
const LINE_HEIGHT = 13;

/**
 * Technical annotations drawn on a 2D canvas over the 3D scene: each label
 * sits at a fixed screen offset from a 3D anchor point and is connected to it
 * by a thin leader line, like the captions on a scanned museum piece.
 */
export function createHud(canvas) {
  const ctx = canvas.getContext('2d');
  const projected = new Vector3();
  // The interface colour is fixed (see style.css), so read it once.
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff6a1f';
  let width = 0;
  let height = 0;

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); // draw in CSS pixels
  }
  window.addEventListener('resize', resize);
  resize();

  /** 3D world point -> screen pixels, or null if it is behind the camera. */
  function toScreen(point, camera) {
    projected.set(point.x, point.y, point.z).project(camera);
    if (projected.z > 1) return null;
    return { x: ((projected.x + 1) / 2) * width, y: ((1 - projected.y) / 2) * height };
  }

  /**
   * Vertical NEAR / FAR meter on the left edge with one marker per tracked
   * thing, so you can read how far each one is without orbiting the camera.
   * @param {Array<{label: string, value: number}>} entries  value in [min, max]
   */
  function drawDepthGauge(entries, min, max) {
    if (entries.length === 0) return;
    const x = 28;
    const top = height * 0.35;
    const bottom = height * 0.65;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    for (let i = 0; i <= 4; i++) {
      const y = top + ((bottom - top) * i) / 4;
      ctx.moveTo(x - 4, y);
      ctx.lineTo(x + 4, y);
    }
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.textAlign = 'center';
    ctx.fillText('NEAR', x, top - 6);
    ctx.textBaseline = 'top';
    ctx.fillText('FAR', x, bottom + 6);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    // Markers sit at their exact depth; labels are nudged apart so two things
    // at the same depth don't print on top of each other.
    const markers = entries
      .map(({ label, value }) => {
        const t = (Math.min(max, Math.max(min, value)) - min) / (max - min); // 0 far, 1 near
        return { label, y: bottom - t * (bottom - top) };
      })
      .sort((a, b) => a.y - b.y);
    let lastLabelY = -Infinity;
    for (const { label, y } of markers) {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(x + 6, y);
      ctx.lineTo(x + 13, y - 4);
      ctx.lineTo(x + 13, y + 4);
      ctx.fill();
      const labelY = Math.max(y, lastLabelY + LINE_HEIGHT);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(label, x + 17, labelY);
      lastLabelY = labelY;
    }
    ctx.textBaseline = 'bottom';
  }

  /**
   * @param {import('three').Camera} camera
   * @param {Array<{anchor: {x,y,z}, offset: {x: number, y: number}, lines: string[], accent?: boolean}>} annotations
   * @param {{entries: Array<{label: string, value: number}>, min: number, max: number}} [gauge]
   * @param {{right: number}} [safe]  pixels on the right covered by other UI (the menu)
   */
  function draw(camera, annotations, gauge, safe = { right: 16 }) {
    ctx.clearRect(0, 0, width, height);
    ctx.font = FONT;
    ctx.textBaseline = 'bottom';
    if (gauge) drawDepthGauge(gauge.entries, gauge.min, gauge.max);

    for (const { anchor, offset, lines, accent } of annotations) {
      const start = toScreen(anchor, camera);
      if (!start) continue;

      const textWidth = Math.max(...lines.map((line) => ctx.measureText(line).width));
      // Put the label on its preferred side, unless it would run off the
      // screen or under the menu; then flip it to the other side.
      let toLeft = offset.x < 0;
      const reach = Math.abs(offset.x) + textWidth;
      if (!toLeft && start.x + reach > width - safe.right) toLeft = true;
      else if (toLeft && start.x - reach < 16) toLeft = false;
      const elbow = { x: start.x + (toLeft ? -1 : 1) * Math.abs(offset.x), y: start.y + offset.y };
      const end = { x: elbow.x + (toLeft ? -textWidth : textWidth), y: elbow.y };

      ctx.strokeStyle = accent ? 'rgba(255,140,70,0.85)' : 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(elbow.x, elbow.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(start.x, start.y, 1.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = toLeft ? 'right' : 'left';
      lines.forEach((line, i) => {
        const y = elbow.y - 3 - (lines.length - 1 - i) * LINE_HEIGHT;
        ctx.fillText(line, elbow.x, y);
      });
    }
  }

  return { draw };
}
