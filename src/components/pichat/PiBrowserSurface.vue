<template>
  <section class="pi-bv" :class="{ 'pi-bv--full': full }" data-test="pi-browser-surface">
    <div class="pi-bv-bar">
      <button type="button" class="pi-bv-btn" title="Back" aria-label="Back" @click="goBack">←</button>
      <button type="button" class="pi-bv-btn" title="Forward" aria-label="Forward" @click="goForward">→</button>
      <button type="button" class="pi-bv-btn" :title="state.loading ? 'Loading' : 'Reload'" aria-label="Reload" @click="reload">
        <span class="pi-bv-dot" :class="{ 'pi-bv-dot--load': state.loading, 'pi-bv-dot--err': state.error }"></span>⟳
      </button>
      <input
        ref="addressEl"
        v-model="address"
        class="pi-bv-url"
        type="text"
        spellcheck="false"
        autocomplete="off"
        aria-label="Address"
        placeholder="https://"
        @focus="addressFocused = true"
        @blur="addressFocused = false"
        @keydown.enter.prevent="go"
        @keydown.stop
      />
      <span
        v-if="showDrag"
        class="pi-bv-btn pi-bv-handle"
        title="Drag browser window"
        aria-label="Drag browser window"
        role="img"
      >✋</span>
      <button
        v-if="showPopout"
        type="button"
        class="pi-bv-btn"
        title="Open in a pop-out window"
        aria-label="Open in a pop-out window"
        @click="emit('action', { type: 'browser_popout' })"
      >↗</button>
      <button
        v-if="showExpand"
        type="button"
        class="pi-bv-btn"
        :title="expanded ? 'Restore size' : 'Expand'"
        :aria-label="expanded ? 'Restore size' : 'Expand'"
        @click="emit('toggle-expand')"
      >{{ expanded ? "⇲" : "⤢" }}</button>
      <button
        v-if="showClose"
        type="button"
        class="pi-bv-btn pi-bv-btn--close"
        title="Close browser"
        aria-label="Close browser"
        @click="emit('close')"
      >✕</button>
    </div>
    <div class="pi-bv-body">
      <div v-if="state.error && !frame" class="pi-bv-msg pi-bv-msg--err" data-test="pi-browser-error">
        <div>{{ state.error }}</div>
        <button type="button" class="pi-bv-retry" @click="reload">Try again</button>
      </div>
      <div v-else-if="!frame" class="pi-bv-msg">
        <span class="pi-bv-spinner"></span>
        <span>{{ state.open === false ? "Opening browser…" : "Loading live page…" }}</span>
      </div>
      <div
        v-show="frame"
        ref="viewportEl"
        class="pi-bv-viewport"
        tabindex="0"
        data-test="pi-browser-viewport"
        aria-label="Live shared browser viewport"
        @click="onClick"
        @mousedown="onMouseDown"
        @contextmenu.prevent
        @wheel.prevent="onWheel"
        @keydown="onKeydown"
      >
        <img ref="frameEl" :src="frame" class="pi-bv-frame" alt="Live shared browser" draggable="false" />
      </div>
      <div v-if="state.error && frame" class="pi-bv-banner">{{ state.error }}</div>
    </div>
  </section>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from "vue";

const props = defineProps({
  state: { type: Object, default: () => ({}) },
  frame: { type: String, default: "" },
  showPopout: Boolean,
  showExpand: Boolean,
  expanded: Boolean,
  showClose: Boolean,
  showDrag: Boolean,
  full: Boolean,
});
const emit = defineEmits(["action", "toggle-expand", "close"]);

const address = ref(props.state?.url || "");
const addressFocused = ref(false);
const viewportEl = ref(null);
const frameEl = ref(null);
let ro = null;
let resizeTimer = null;

watch(
  () => props.state?.url,
  (u) => {
    if (!addressFocused.value && u) address.value = u;
  },
);

function go() {
  let u = String(address.value || "").trim();
  if (!u) return;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = `https://${u}`;
  emit("action", { type: "browser_navigate", url: u });
}
function goBack() { emit("action", { type: "browser_back" }); }
function goForward() { emit("action", { type: "browser_forward" }); }
function reload() { emit("action", { type: "browser_reload" }); }

function pointAt(ev) {
  const img = frameEl.value;
  const rect = (img || viewportEl.value)?.getBoundingClientRect();
  if (!rect || !rect.width || !rect.height) return null;
  const w = Number(props.state?.width || img?.naturalWidth || 1280);
  const h = Number(props.state?.height || img?.naturalHeight || 1024);
  if (!w || !h) return null;
  // The bridge matches the page viewport to this box's aspect ratio (scaled up to at
  // least 1280x1024), so the image fills the entire box and this is a direct mapping.
  const px = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
  const py = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
  return { x: Math.min(w - 1, Math.round(px * w)), y: Math.min(h - 1, Math.round(py * h)) };
}

let suppressClickUntil = 0;

function onClick(ev) {
  try { viewportEl.value?.focus({ preventScroll: true }); } catch { viewportEl.value?.focus(); }
  if (ev.target !== frameEl.value) return;
  if (ev.button === 1) return;
  if (Date.now() < suppressClickUntil) {
    suppressClickUntil = 0;
    return;
  }
  const p = pointAt(ev);
  if (!p) return;
  emit("action", {
    type: "browser_click",
    x: p.x,
    y: p.y,
    button: ev.button === 2 ? "right" : "left",
    clickCount: ev.detail || 1,
  });
}

let mouseDrag = null;
let pendingMove = null;
let moveRaf = 0;

function mouseButtonName(button) {
  return button === 1 ? "middle" : "left";
}

function mouseButtonMask(button) {
  return button === 1 ? 4 : 1;
}

function stopMouseListeners() {
  window.removeEventListener("mousemove", onMouseMove);
  window.removeEventListener("mouseup", onMouseUp);
  window.removeEventListener("blur", onMouseCancel);
}

function flushPendingMove() {
  if (moveRaf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(moveRaf);
  moveRaf = 0;
  if (!mouseDrag || !mouseDrag.active || !pendingMove) return;
  const p = pendingMove;
  pendingMove = null;
  emit("action", {
    type: "browser_mouse_move",
    x: p.x,
    y: p.y,
    button: mouseDrag.button,
    buttons: mouseDrag.buttons,
  });
}

function endMouseDrag() {
  mouseDrag = null;
  pendingMove = null;
  if (moveRaf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(moveRaf);
  moveRaf = 0;
  stopMouseListeners();
}

function finishMouseDrag(ev) {
  if (!mouseDrag) return;
  const drag = mouseDrag;
  if (!drag.active) {
    endMouseDrag();
    return;
  }
  const p = (ev ? pointAt(ev) : null) || drag.last || { x: drag.x, y: drag.y };
  flushPendingMove();
  emit("action", {
    type: "browser_mouse_up",
    x: p.x,
    y: p.y,
    button: drag.button,
    clickCount: 1,
  });
  if (drag.button === "left") suppressClickUntil = Date.now() + 250;
  endMouseDrag();
}

function onMouseDown(ev) {
  // Middle-button drags (and left-button drags after a small threshold) forward as real
  // mouse down/move/up events, so canvas editors like pbx3 can pan/move nodes. A plain
  // left click still takes the normal browser_click path.
  if (ev.button !== 0 && ev.button !== 1) return;
  if (ev.target !== frameEl.value) return;
  if (mouseDrag) return;
  const p = pointAt(ev);
  if (!p) return;
  const button = mouseButtonName(ev.button);
  const middle = ev.button === 1;
  if (middle) ev.preventDefault();
  try { viewportEl.value?.focus({ preventScroll: true }); } catch { viewportEl.value?.focus(); }
  mouseDrag = {
    button,
    buttons: mouseButtonMask(ev.button),
    active: middle,
    startX: p.x,
    startY: p.y,
    startClientX: ev.clientX,
    startClientY: ev.clientY,
    x: p.x,
    y: p.y,
    last: p,
  };
  pendingMove = null;
  if (middle) {
    emit("action", {
      type: "browser_mouse_down",
      x: p.x,
      y: p.y,
      button,
      buttons: mouseDrag.buttons,
      clickCount: 1,
    });
  }
  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);
  window.addEventListener("blur", onMouseCancel);
}

function onMouseMove(ev) {
  if (!mouseDrag) return;
  const p = pointAt(ev);
  if (!p) return;
  if (!mouseDrag.active) {
    const dx = ev.clientX - mouseDrag.startClientX;
    const dy = ev.clientY - mouseDrag.startClientY;
    if (Math.abs(dx) + Math.abs(dy) < 4) return;
    mouseDrag.active = true;
    emit("action", {
      type: "browser_mouse_down",
      x: mouseDrag.startX,
      y: mouseDrag.startY,
      button: mouseDrag.button,
      buttons: mouseDrag.buttons,
      clickCount: 1,
    });
  }
  ev.preventDefault();
  mouseDrag.last = p;
  pendingMove = p;
  if (!moveRaf && typeof requestAnimationFrame === "function") {
    moveRaf = requestAnimationFrame(() => {
      moveRaf = 0;
      flushPendingMove();
    });
  } else if (!moveRaf) {
    flushPendingMove();
  }
}

function onMouseUp(ev) {
  if (!mouseDrag) return;
  const expected = mouseDrag.button === "middle" ? 1 : 0;
  if (ev.button !== undefined && ev.button !== expected) return;
  if (mouseDrag.active) ev.preventDefault();
  finishMouseDrag(ev);
}

function onMouseCancel() {
  if (!mouseDrag) return;
  finishMouseDrag(null);
}

 function onWheel(ev) {
  const p = pointAt(ev);
  if (!p) return;
  emit("action", {
    type: "browser_wheel",
    x: p.x,
    y: p.y,
    deltaX: Math.round(ev.deltaX || 0),
    deltaY: Math.round(ev.deltaY || 0),
  });
}

const SPECIAL = new Set([
  "Enter", "Escape", "Tab", "Backspace", "Delete", "ArrowLeft", "ArrowUp",
  "ArrowRight", "ArrowDown", "Home", "End", "PageUp", "PageDown",
]);

function onKeydown(ev) {
  if (ev.isComposing) return;
  const mods = (ev.altKey ? 1 : 0) | (ev.ctrlKey ? 2 : 0) | (ev.metaKey ? 4 : 0) | (ev.shiftKey ? 8 : 0);
  const printable = ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
  if (printable) {
    ev.preventDefault();
    emit("action", { type: "browser_insert", text: ev.key });
    return;
  }
  if (SPECIAL.has(ev.key) || (ev.key.length === 1 && mods)) {
    ev.preventDefault();
    emit("action", {
      type: "browser_key",
      key: ev.key === " " ? "Space" : ev.key,
      code: ev.code || "",
      modifiers: mods,
    });
  }
}

function measure() {
  const el = viewportEl.value;
  if (!el) return;
  const r = el.getBoundingClientRect();
  // Keep a desktop-sized page matched to the panel box aspect so the page fills the whole
  // box with no letterbox bars. Small panels use a 1280x1024-class view; larger
  // expanded/pop-out boxes use a 1600px-wide desktop view.
  const boxW = Math.max(1, Math.round(r.width));
  const boxH = Math.max(1, Math.round(r.height));
  const large = boxW >= 900;
  const minW = large ? 1600 : 1280;
  const minH = large ? 0 : 1024;
  const scale = Math.max(1, minW / boxW, minH ? minH / boxH : 0);
  const width = Math.min(4096, Math.round(boxW * scale));
  const height = Math.min(4096, Math.round(boxH * scale));
  if (Math.abs(width - Number(props.state?.width || 0)) <= 2 && Math.abs(height - Number(props.state?.height || 0)) <= 2) return;
  emit("action", { type: "browser_resize", width, height });
}

onMounted(() => {
  if (typeof ResizeObserver === "function") {
    ro = new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(measure, 160);
    });
    if (viewportEl.value) ro.observe(viewportEl.value);
  }
  requestAnimationFrame(measure);
});
 onBeforeUnmount(() => {
   clearTimeout(resizeTimer);
   if (moveRaf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(moveRaf);
   moveRaf = 0;
   pendingMove = null;
   mouseDrag = null;
   window.removeEventListener("mousemove", onMouseMove);
   window.removeEventListener("mouseup", onMouseUp);
   window.removeEventListener("blur", onMouseCancel);
   if (ro) { try { ro.disconnect(); } catch { /* noop */ } ro = null; }
 });
</script>

<style scoped>
.pi-bv {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  color: var(--t2);
  background: var(--bg-2);
  font-family: var(--pi-font, inherit);
}
.pi-bv-bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 5px 6px;
  background: var(--bg-3, var(--bg-2));
  border-bottom: 1px solid var(--l2);
  user-select: none;
}
.pi-bv-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--t3);
  font: inherit;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}
.pi-bv-btn:hover {
  background: var(--fill-2, rgba(255, 255, 255, 0.08));
  color: var(--t1);
}
 .pi-bv-btn--close:hover { color: var(--bad, #e25757); }
.pi-bv-handle {
  cursor: grab;
  touch-action: none;
}
.pi-bv-handle:active { cursor: grabbing; }
.pi-bv-dot {
  display: inline-block;
  width: 5px;
  height: 5px;
  margin-right: 2px;
  border-radius: 50%;
  background: transparent;
}
.pi-bv-dot--load { background: var(--warn, #e2a93b); }
.pi-bv-dot--err { background: var(--bad, #e25757); }
.pi-bv-url {
  flex: 1 1 auto;
  min-width: 0;
  height: 24px;
  padding: 0 8px;
  border: 1px solid var(--l2);
  border-radius: 6px;
  outline: none;
  background: var(--bg-1, var(--bg-2));
  color: var(--t1);
  font: inherit;
  font-size: 12px;
}
.pi-bv-url:focus { border-color: var(--accent); }
.pi-bv-body {
  position: relative;
  flex: 1 1 0;
  min-height: 0;
  background: #fff;
}
.pi-bv-viewport {
  position: absolute;
  inset: 0;
  overflow: hidden;
  outline: none;
  cursor: default;
  background: var(--bg-1, #111);
  user-select: none;
}
.pi-bv-frame {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: fill;
  user-select: none;
  pointer-events: auto;
}
.pi-bv-msg {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 18px;
  background: var(--bg-2);
  color: var(--t3);
  font-size: 12.5px;
  text-align: center;
}
.pi-bv-msg--err { color: var(--bad, #e25757); }
.pi-bv-retry {
  padding: 4px 10px;
  border: 1px solid var(--l3);
  border-radius: 7px;
  background: var(--bg-2);
  color: var(--t2);
  font: inherit;
  cursor: pointer;
}
.pi-bv-spinner {
  width: 18px;
  height: 18px;
  border: 2px solid var(--l3);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: pi-bv-spin 0.8s linear infinite;
}
@keyframes pi-bv-spin { to { transform: rotate(360deg); } }
.pi-bv-banner {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 8px;
  padding: 5px 9px;
  border-radius: 7px;
  background: rgba(10, 15, 20, 0.88);
  color: var(--bad, #e25757);
  font-size: 11.5px;
  pointer-events: none;
}
</style>
