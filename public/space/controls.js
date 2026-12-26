// Keyboard, mouse and touch, all turned into "which way" and "look where".
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function controls(canvas, stick, { onAct, onSecond }) {
  const keys = new Set();
  const pointers = new Map();
  const view = { yaw: 0, pitch: 0.42, distance: 13 };
  let push = { x: 0, y: 0 };
  let pinch = 0;
  const typing = (event) => event.target.closest?.('input, textarea, dialog');

  window.addEventListener('keydown', (event) => {
    if (typing(event) || event.ctrlKey || event.metaKey) return;
    if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'KeyE' || event.code === 'Space') onAct();
    if (event.code === 'KeyF') onSecond();
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pinch = 0;
  });
  canvas.addEventListener('pointermove', (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const now = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, now);
    if (pointers.size === 1) {
      view.yaw -= (now.x - last.x) * 0.006;
      view.pitch = clamp(view.pitch + (now.y - last.y) * 0.005, 0.08, 1.35);
    } else {
      const [a, b] = [...pointers.values()];
      const gap = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) view.distance = clamp(view.distance * (pinch / gap), 5, 34);
      pinch = gap;
    }
  });
  const lift = (event) => { pointers.delete(event.pointerId); pinch = 0; };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    view.distance = clamp(view.distance + event.deltaY * 0.015, 5, 34);
  }, { passive: false });

  // The thumb stick.
  const knob = stick.firstElementChild;
  let thumb = null;
  const tilt = (event) => {
    const box = stick.getBoundingClientRect();
    const half = box.width / 2;
    const dx = event.clientX - box.left - half;
    const dy = event.clientY - box.top - half;
    const length = Math.max(half, Math.hypot(dx, dy));
    push = { x: dx / length, y: -dy / length };
    knob.style.translate = `${push.x * half * 0.6}px ${-push.y * half * 0.6}px`;
  };
  const release = (event) => {
    if (event.pointerId !== thumb) return;
    thumb = null;
    push = { x: 0, y: 0 };
    knob.style.translate = '0 0';
  };
  stick.addEventListener('pointerdown', (event) => { thumb = event.pointerId; stick.setPointerCapture(thumb); tilt(event); });
  stick.addEventListener('pointermove', (event) => { if (event.pointerId === thumb) tilt(event); });
  stick.addEventListener('pointerup', release);
  stick.addEventListener('pointercancel', release);

  const held = (...codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);
  return {
    view,
    move() {
      const side = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + push.x;
      const forward = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') + push.y;
      const length = Math.hypot(side, forward);
      const run = held('ShiftLeft', 'ShiftRight') === 1 || Math.hypot(push.x, push.y) > 0.92;
      return length < 0.08 ? null : { side: side / Math.max(1, length), forward: forward / Math.max(1, length), run };
    },
  };
}
