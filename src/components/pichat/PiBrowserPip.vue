<template>
  <aside
    ref="pipEl"
    class="pi-browser-pip"
    :class="{ 'pi-browser-pip--expanded': expanded, 'pi-browser-pip--dragging': dragging }"
    :style="pipStyle"
    data-test="pi-browser-pip"
    aria-label="Live shared browser"
    @pointerdown="onPointerDown"
  >
    <PiBrowserSurface
      :state="state"
      :frame="frame"
      show-popout
      show-expand
      show-close
      show-drag
      :expanded="expanded"
      @action="emit('action', $event)"
      @toggle-expand="toggleExpand"
      @close="emit('close')"
    />
  </aside>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import PiBrowserSurface from "./PiBrowserSurface.vue";

defineProps({
  state: { type: Object, default: () => ({}) },
  frame: { type: String, default: "" },
});
const emit = defineEmits(["action", "close"]);
const expanded = ref(false);
const pipEl = ref(null);
const pos = ref(null); // { left, top } relative to the chat panel; null = CSS bottom-right default
const anchor = ref("br"); // corner the panel stays pinned to while resizing: tl, tr, bl, br
const dragging = ref(false);
const restoreSize = ref(null); // pre-expand pixel size, including a technician's manual resize
const EDGE = 14;
let dragState = null;
let resizeObserver = null;

const pipStyle = computed(() => (
  pos.value
    ? { left: `${pos.value.left}px`, top: `${pos.value.top}px`, right: "auto", bottom: "auto" }
    : null
));

function parentMetrics() {
  const el = pipEl.value;
  const parent = el?.offsetParent || el?.parentElement;
  if (parent) {
    const r = parent.getBoundingClientRect();
    if (r && (r.width || r.height)) return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  return { left: 0, top: 0, width: window.innerWidth || 1024, height: window.innerHeight || 768 };
}

function boxSize() {
  const el = pipEl.value;
  if (!el) return { width: 620, height: 470 };
  const r = el.getBoundingClientRect();
  return {
    width: el.offsetWidth || r.width || 620,
    height: el.offsetHeight || r.height || 470,
  };
}

function clampToParent(left, top) {
  const p = parentMetrics();
  const { width, height } = boxSize();
  const maxLeft = Math.max(EDGE, p.width - width - EDGE);
  const maxTop = Math.max(EDGE, p.height - height - EDGE);
  return {
    left: Math.max(EDGE, Math.min(maxLeft, Math.round(left))),
    top: Math.max(EDGE, Math.min(maxTop, Math.round(top))),
  };
}

function snapToNearestCorner() {
  const p = parentMetrics();
  const { width, height } = boxSize();
  const maxLeft = Math.max(EDGE, p.width - width - EDGE);
  const maxTop = Math.max(EDGE, p.height - height - EDGE);
  const current = pos.value || { left: EDGE, top: EDGE };
  const corners = [
    { key: "tl", left: EDGE, top: EDGE },
    { key: "tr", left: maxLeft, top: EDGE },
    { key: "bl", left: EDGE, top: maxTop },
    { key: "br", left: maxLeft, top: maxTop },
  ];
  let best = corners[3];
  let bestDistance = Infinity;
  for (const corner of corners) {
    const distance = (corner.left - current.left) ** 2 + (corner.top - current.top) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = corner;
    }
  }
  anchor.value = best.key;
  pos.value = { left: best.left, top: best.top };
}

function anchorToCorner() {
  if (!pos.value) return;
  const p = parentMetrics();
  const { width, height } = boxSize();
  let left = pos.value.left;
  let top = pos.value.top;
  if (anchor.value.includes("r")) left = p.width - width - EDGE;
  if (anchor.value.includes("b")) top = p.height - height - EDGE;
  pos.value = clampToParent(left, top);
}

function onPointerDown(ev) {
  if (ev.button !== undefined && ev.button !== 0) return;
  const target = ev.target;
  if (!target || typeof target.closest !== "function") return;
  // Let the address field and window controls handle their own clicks; the rest of the
  // browser title/address bar is the drag handle.
  if (target.closest("button, input, textarea, select, a")) return;
  if (!target.closest(".pi-bv-bar")) return;
  const el = pipEl.value;
  if (!el) return;
  const parent = parentMetrics();
  const rect = el.getBoundingClientRect();
  pos.value = clampToParent(rect.left - parent.left, rect.top - parent.top);
  dragState = {
    pointerId: ev.pointerId,
    startX: ev.clientX,
    startY: ev.clientY,
    left: pos.value.left,
    top: pos.value.top,
    moved: false,
  };
  dragging.value = true;
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
  try { el.setPointerCapture?.(ev.pointerId); } catch { /* synthetic events */ }
  ev.preventDefault?.();
}

function onPointerMove(ev) {
  if (!dragState) return;
  if (dragState.pointerId != null && ev.pointerId != null && ev.pointerId !== dragState.pointerId) return;
  const dx = ev.clientX - dragState.startX;
  const dy = ev.clientY - dragState.startY;
  if (Math.abs(dx) + Math.abs(dy) >= 2) dragState.moved = true;
  pos.value = clampToParent(dragState.left + dx, dragState.top + dy);
  ev.preventDefault?.();
}

function onPointerUp(ev) {
  if (!dragState) return;
  if (dragState.pointerId != null && ev?.pointerId != null && ev.pointerId !== dragState.pointerId) return;
  const moved = dragState.moved;
  dragState = null;
  dragging.value = false;
  window.removeEventListener("pointermove", onPointerMove);
  window.removeEventListener("pointerup", onPointerUp);
  window.removeEventListener("pointercancel", onPointerUp);
  if (moved) snapToNearestCorner();
}

function clampOnParentResize() {
  if (!pos.value) return;
  anchorToCorner();
}

function readPixelSize() {
  const el = pipEl.value;
  if (!el) return { width: 620, height: 470 };
  const rect = el.getBoundingClientRect();
  return {
    width: el.offsetWidth || rect.width || 620,
    height: el.offsetHeight || rect.height || 470,
  };
}

async function toggleExpand() {
  const el = pipEl.value;
  if (!expanded.value) {
    // Native CSS resize writes inline width/height; those override the expanded class.
    // Save the user's size (only if they manually resized) and clear the inline size so
    // the expanded layout can apply.
    if (el) {
      const manuallySized = !!(el.style.width || el.style.height);
      restoreSize.value = manuallySized ? readPixelSize() : null;
      el.style.width = "";
      el.style.height = "";
    }
    expanded.value = true;
    await nextTick();
    clampOnParentResize();
    return;
  }
  expanded.value = false;
  await nextTick();
  if (el && restoreSize.value) {
    el.style.width = `${restoreSize.value.width}px`;
    el.style.height = `${restoreSize.value.height}px`;
  }
  await nextTick();
  clampOnParentResize();
}

watch(expanded, async () => {
  await nextTick();
  clampOnParentResize();
});

onMounted(() => {
  window.addEventListener("resize", clampOnParentResize);
  const parent = pipEl.value?.offsetParent || pipEl.value?.parentElement;
  if (parent && typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(clampOnParentResize);
    resizeObserver.observe(parent);
    if (pipEl.value) resizeObserver.observe(pipEl.value);
  }
});

onBeforeUnmount(() => {
  window.removeEventListener("resize", clampOnParentResize);
  window.removeEventListener("pointermove", onPointerMove);
  window.removeEventListener("pointerup", onPointerUp);
  window.removeEventListener("pointercancel", onPointerUp);
  dragState = null;
  if (resizeObserver) {
    try { resizeObserver.disconnect(); } catch { /* noop */ }
    resizeObserver = null;
  }
});
</script>

<style scoped>
.pi-browser-pip {
  position: absolute;
  right: 14px;
  bottom: 86px;
  z-index: 6;
  width: 620px;
  height: 470px;
  min-width: 320px;
  min-height: 240px;
  max-width: calc(100% - 28px);
  max-height: calc(100% - 104px);
  display: flex;
  overflow: hidden;
  resize: both;
  border: 1px solid var(--l3);
  border-radius: 12px;
  background: var(--bg-2);
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.58);
}
.pi-browser-pip :deep(.pi-bv-bar) {
  cursor: grab;
}
.pi-browser-pip--dragging {
  user-select: none;
}
.pi-browser-pip--dragging :deep(.pi-bv-bar) {
  cursor: grabbing;
}
.pi-browser-pip :deep(.pi-bv-bar input) {
  cursor: text;
}
.pi-browser-pip--expanded {
  width: min(1100px, calc(100% - 28px));
  height: min(78vh, 820px);
  resize: none;
}
@media (max-width: 600px) {
  .pi-browser-pip {
    right: 8px;
    bottom: 78px;
    width: calc(100% - 16px);
    height: 48vh;
    max-width: none;
    min-width: 0;
    resize: none;
  }
  .pi-browser-pip--expanded {
    width: calc(100% - 16px);
    height: 72vh;
  }
}
</style>
