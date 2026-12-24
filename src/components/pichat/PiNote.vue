<template>
  <div
    class="pi-note"
    :class="{
      'pi-note--collapsible': isCollapsible,
      'pi-note--open': isCollapsible && expanded,
      'pi-note--important': important,
    }"
  >
    <template v-if="isCollapsible">
      <button
        type="button"
        class="pi-note-head"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        <span class="pi-note-first">{{ firstLine }}</span>
        <span class="pi-note-more">{{ expanded ? "Show less" : moreLabel }}</span>
        <svg
          class="pi-note-chevron"
          :class="{ 'pi-note-chevron--open': expanded }"
          viewBox="0 0 16 16"
          width="13"
          height="13"
          aria-hidden="true"
        >
          <path
            d="M6 3.5L10.5 8 6 12.5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <div v-if="expanded" class="pi-note-expand">
        <div class="pi-note-body-tools">
          <button type="button" class="pi-note-copy" @click="copy">Copy</button>
        </div>
        <pre class="pi-note-body">{{ restText }}</pre>
      </div>
    </template>
    <template v-else>{{ text }}</template>
  </div>
</template>

<script setup>
import { ref, computed } from "vue";
import { copyOutput } from "@/utils/helpers";

const props = defineProps({
  text: { type: String, default: "" },
  collapsible: Boolean,
  important: Boolean,
});

// Collapsed by default, like the terminal's auto-mode report: the first line says what
// happened, the rest (decisions, what is left for a person) opens on click.
const expanded = ref(false);

const lines = computed(() => String(props.text || "").split(/\r?\n/));
const isCollapsible = computed(
  () =>
    !!props.collapsible &&
    lines.value.length > 1 &&
    lines.value.slice(1).some((l) => l.trim().length),
);
const firstLine = computed(() => lines.value[0] || "");
const restText = computed(() => lines.value.slice(1).join("\n").trim());
const moreLabel = computed(() => {
  const n = lines.value.slice(1).filter((l) => l.trim().length).length;
  return `${n} more line${n === 1 ? "" : "s"}`;
});

// Copy the whole note (first line included), not just the expanded tail, so a pasted
// report is complete.
function copy() {
  copyOutput(String(props.text || ""), { successMessage: "Copied" });
}
</script>

<style scoped>
.pi-note {
  min-width: 0;
}
.pi-note--collapsible {
  max-width: var(--pi-prose);
  text-align: left;
  color: var(--t2);
  font-size: 12.5px;
  line-height: 1.55;
}
.pi-note--important {
  color: var(--warn);
}
.pi-note-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
  padding: 2px 0;
  margin: 0;
  background: none;
  border: 0;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.pi-note-head:hover .pi-note-first {
  color: var(--t1);
}
.pi-note-first {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--t2);
  font-weight: 500;
}
.pi-note--open .pi-note-first {
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
}
.pi-note-more {
  flex: none;
  font-size: 11.5px;
  color: var(--t4);
  white-space: nowrap;
}
.pi-note-chevron {
  flex: none;
  color: var(--t4);
  transition: transform 0.12s ease;
}
.pi-note-chevron--open {
  transform: rotate(90deg);
}
.pi-note-expand {
  margin: 6px 0 2px;
}
.pi-note-body-tools {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 4px;
}
.pi-note-copy {
  padding: 2px 8px;
  background: none;
  border: 1px solid var(--l2);
  border-radius: 6px;
  color: var(--t4);
  font-size: 11.5px;
  cursor: pointer;
}
.pi-note-copy:hover {
  color: var(--t2);
  border-color: var(--l3);
  background: var(--bg-2);
}
.pi-note-body {
  margin: 0;
  padding: 10px 12px;
  background: var(--bg-2);
  border: 1px solid var(--l2);
  border-radius: 8px;
  color: var(--t2);
  font-family: var(--pi-font);
  font-size: 12.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 50vh;
  overflow-y: auto;
}
</style>
