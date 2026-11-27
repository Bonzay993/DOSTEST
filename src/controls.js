const keys = {
  Escape: 256, Enter: 257, Tab: 258, Backspace: 259, Insert: 260, Delete: 261,
  ArrowRight: 262, ArrowLeft: 263, ArrowDown: 264, ArrowUp: 265, PageUp: 266, PageDown: 267,
  Home: 268, End: 269, CapsLock: 280, ScrollLock: 281, NumLock: 282, PrintScreen: 283,
  Pause: 284, ShiftLeft: 340, ControlLeft: 341, AltLeft: 342, ShiftRight: 344,
  ControlRight: 345, AltRight: 346, Space: 32, Minus: 45, Equal: 61, BracketLeft: 91,
  BracketRight: 93, Backslash: 92, Semicolon: 59, Quote: 39, Backquote: 96, Comma: 44,
  Period: 46, Slash: 47, NumpadDecimal: 330, NumpadDivide: 331, NumpadMultiply: 332,
  NumpadSubtract: 333, NumpadAdd: 334, NumpadEnter: 335, NumpadEqual: 336,
};
for (let i = 0; i < 26; i++) keys[`Key${String.fromCharCode(65 + i)}`] = 65 + i;
for (let i = 0; i < 10; i++) {
  keys[`Digit${i}`] = 48 + i;
  keys[`Numpad${i}`] = 320 + i;
}
for (let i = 1; i <= 12; i++) keys[`F${i}`] = 289 + i;

export function connectControls(game, canvas, getPlayer, announce) {
  const element = id => document.getElementById(id);
  const held = new Map();
  const gestures = new Map();
  const touchPanel = element('touch-panel');
  const toggle = element('touch-toggle');
  const mode = element('mouse-mode');
  const extra = element('extra-keys');
  const moreKeys = element('keyboard-toggle');
  const capture = element('capture');
  let trackpad = game.mouse === 'trackpad';

  function emit(type, code, pressed) {
    const ci = getPlayer();
    if (type === 'key') ci?.sendKeyEvent(code, pressed);
    else ci?.sendMouseButton(code, pressed);
  }

  function hold(source, type, code) {
    if (held.has(source) || !getPlayer()) return;
    const alreadyHeld = [...held.values()].some(input => input.type === type && input.code === code);
    held.set(source, { type, code, startedAt: performance.now() });
    if (!alreadyHeld) emit(type, code, true);
  }

  function release(source) {
    const input = held.get(source);
    if (!input) return;
    held.delete(source);
    if (![...held.values()].some(other => other.type === input.type && other.code === input.code)) {
      emit(input.type, input.code, false);
    }
  }

  function releaseTap(source) {
    const input = held.get(source);
    if (!input) return;
    const remaining = 70 - (performance.now() - input.startedAt);
    if (remaining <= 0) release(source);
    else setTimeout(() => { if (held.get(source) === input) release(source); }, remaining);
  }

  function releaseAll() {
    for (const source of held.keys()) release(source);
    gestures.clear();
    touchPanel.querySelectorAll('.held').forEach(button => button.classList.remove('held'));
  }

  function addKeys(parent, entries) {
    for (const [key, name] of entries) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.dataset.key = key;
      parent.append(button);
    }
  }
  addKeys(element('touch-keys'), game.touch);
  addKeys(extra, [
    ...'1234567890'.split('').map(key => [`Digit${key}`, key]),
    ...'QWERTYUIOPASDFGHJKLZXCVBNM'.split('').map(key => [`Key${key}`, key]),
    ...Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, `F${i + 1}`]),
    ['Space', 'Space'], ['Backspace', 'Backspace'], ['Enter', 'Enter'], ['Escape', 'Esc'], ['Tab', 'Tab'],
  ]);

  function showTouch(visible) {
    if (!visible) releaseAll();
    touchPanel.hidden = !visible;
    toggle.setAttribute('aria-pressed', visible);
  }
  showTouch(matchMedia('(any-pointer: coarse)').matches);
  toggle.addEventListener('click', () => showTouch(touchPanel.hidden));
  moreKeys.addEventListener('click', () => {
    extra.hidden = !extra.hidden;
    moreKeys.setAttribute('aria-expanded', !extra.hidden);
  });
  function updateMode() {
    mode.textContent = trackpad ? 'Trackpad' : 'Direct tap';
    mode.setAttribute('aria-pressed', trackpad);
  }
  updateMode();
  mode.addEventListener('click', () => {
    releaseAll();
    trackpad = !trackpad;
    updateMode();
  });

  for (const button of touchPanel.querySelectorAll('[data-key], [data-mouse]')) {
    const type = button.hasAttribute('data-key') ? 'key' : 'mouse';
    const code = type === 'key' ? keys[button.dataset.key] : Number(button.dataset.mouse);
    button.addEventListener('pointerdown', event => {
      if (!getPlayer()) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      button.classList.add('held');
      hold(`touch:${event.pointerId}`, type, code);
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(name, event => {
        const source = `touch:${event.pointerId}`;
        if (name === 'pointercancel') release(source);
        else releaseTap(source);
        button.classList.remove('held');
      });
    }
    button.addEventListener('click', event => {
      if (event.detail === 0) {
        hold(button, type, code);
        setTimeout(() => release(button), 90);
      }
    });
  }

  canvas.addEventListener('keydown', event => {
    const code = keys[event.code];
    if (!getPlayer() || code === undefined || (event.code === 'Tab' && event.shiftKey)) return;
    if (event.code === 'Tab' && event.ctrlKey) return;
    event.preventDefault();
    hold(`key:${event.code}`, 'key', code);
  });
  window.addEventListener('keyup', event => release(`key:${event.code}`));
  canvas.addEventListener('blur', releaseAll);
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });

  function absolute(event) {
    const rect = canvas.getBoundingClientRect();
    const clamp = value => Math.min(1, Math.max(0, value));
    getPlayer()?.sendMouseMotion(clamp((event.clientX - rect.left) / rect.width), clamp((event.clientY - rect.top) / rect.height));
  }

  canvas.addEventListener('pointerdown', event => {
    if (!getPlayer() || event.button > 2) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    const touch = event.pointerType !== 'mouse';
    const direct = touch ? !trackpad : document.pointerLockElement !== canvas;
    gestures.set(event.pointerId, { x: event.clientX, y: event.clientY, touch, direct });
    if (direct) absolute(event);
    if (!touch || direct) hold(`canvas:${event.pointerId}`, 'mouse', [0, 2, 1][event.button]);
  });
  canvas.addEventListener('pointermove', event => {
    const ci = getPlayer();
    if (!ci) return;
    const gesture = gestures.get(event.pointerId);
    if (document.pointerLockElement === canvas) ci.sendMouseRelativeMotion(event.movementX, event.movementY);
    else if (gesture?.touch && !gesture.direct) {
      ci.sendMouseRelativeMotion(event.clientX - gesture.x, event.clientY - gesture.y);
      gesture.x = event.clientX;
      gesture.y = event.clientY;
    } else if (gesture?.direct || event.pointerType === 'mouse') absolute(event);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, event => {
      const source = `canvas:${event.pointerId}`;
      if (event.pointerType === 'mouse' || name === 'pointercancel') release(source);
      else releaseTap(source);
      gestures.delete(event.pointerId);
    });
  }
  canvas.addEventListener('contextmenu', event => event.preventDefault());

  capture.hidden = !canvas.requestPointerLock || !matchMedia('(any-pointer: fine)').matches;
  capture.disabled = true;
  capture.addEventListener('click', async () => {
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    else {
      try { await canvas.requestPointerLock(); canvas.focus(); }
      catch { announce('This browser could not capture the mouse.', true); }
    }
  });
  document.addEventListener('pointerlockchange', () => {
    capture.textContent = document.pointerLockElement === canvas ? 'Release mouse' : 'Capture mouse';
  });

  return {
    setActive(active) {
      capture.disabled = !active;
      if (active) canvas.focus({ preventScroll: true });
      else if (document.pointerLockElement === canvas) document.exitPointerLock();
    },
    releaseAll,
  };
}
