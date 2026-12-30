<template>
  <div>
    <div
      ref="body"
      class="pi-user-text"
      :class="{
        'pi-user-text--clamped': !expanded,
        'pi-user-text--fade': overflowing && !expanded,
      }"
    >{{ text }}</div>
    <button
      v-if="overflowing || expanded"
      type="button"
      class="pi-show-all"
      @click="expanded = !expanded"
    >
      {{ expanded ? "Show less" : "Show all" }}
    </button>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount, nextTick } from "vue";

const props = defineProps({
  text: { type: String, default: "" },
});

const body = ref(null);
const expanded = ref(false);
const overflowing = ref(false);
let ro = null;

function measure() {
  const el = body.value;
  if (!el || expanded.value) return;
  overflowing.value = el.scrollHeight > el.clientHeight + 2;
}

onMounted(() => {
  measure();
  if (typeof ResizeObserver !== "undefined" && body.value) {
    ro = new ResizeObserver(measure);
    ro.observe(body.value);
  }
});

onBeforeUnmount(() => {
  if (ro) ro.disconnect();
});

watch(
  () => props.text,
  () => {
    // Only the measurement is refreshed; an expanded message stays expanded until
    // the technician clicks Show less.
    nextTick(measure);
  },
);

watch(expanded, (open) => {
  if (!open) nextTick(measure);
});
</script>

<style scoped>
.pi-user-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.5;
}
.pi-user-text--clamped {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 12;
  line-clamp: 12;
  overflow: hidden;
}
/* The cut line fades rather than stopping mid-word, so "Show all" reads as "there's more". */
.pi-user-text--fade {
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 34px), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - 34px), transparent);
}
.pi-show-all {
  margin-top: 5px;
  padding: 0;
  background: none;
  border: 0;
  color: var(--accent);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.pi-show-all:hover {
  text-decoration: underline;
}
</style>
