<template>
  <aside
    class="pi-browser-pip"
    :class="{ 'pi-browser-pip--expanded': expanded }"
    data-test="pi-browser-pip"
    aria-label="Live shared browser"
  >
    <PiBrowserSurface
      :state="state"
      :frame="frame"
      show-popout
      show-expand
      show-close
      :expanded="expanded"
      @action="emit('action', $event)"
      @toggle-expand="expanded = !expanded"
      @close="emit('close')"
    />
  </aside>
</template>

<script setup>
import { ref } from "vue";
import PiBrowserSurface from "./PiBrowserSurface.vue";

defineProps({
  state: { type: Object, default: () => ({}) },
  frame: { type: String, default: "" },
});
const emit = defineEmits(["action", "close"]);
const expanded = ref(false);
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
