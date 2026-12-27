<template>
  <div class="pi-agent" :class="[`pi-agent--${status}`, { 'pi-agent--open': open }]">
    <button type="button" class="pi-agent-head" :aria-expanded="open" @click="emit('toggle')">
      <span class="pi-agent-status" aria-hidden="true">
        <span v-if="running" class="pi-agent-spinner"></span>
        <svg v-else-if="failed" viewBox="0 0 16 16" width="13" height="13">
          <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
        <svg v-else viewBox="0 0 16 16" width="13" height="13">
          <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </span>
      <span class="pi-agent-role">{{ roleLabel }}</span>
      <span v-if="modelLabel" class="pi-agent-model">{{ modelLabel }}</span>
      <span class="pi-agent-task">{{ taskPreview }}</span>
      <span v-if="timeLabel" class="pi-agent-time">{{ timeLabel }}</span>
      <svg class="pi-agent-chevron" :class="{ 'pi-agent-chevron--open': open }" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
        <path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <div v-if="running && activity" class="pi-agent-activity">{{ activity }}</div>
    <div v-if="running && !activity && !steps.length" class="pi-agent-activity">Working&hellip;</div>

    <div v-if="open" class="pi-agent-body">
      <div v-if="worker.task" class="pi-agent-section">
        <div class="pi-agent-section-head">Task</div>
        <pre class="pi-agent-task-text">{{ worker.task }}</pre>
      </div>
      <div v-if="steps.length" class="pi-agent-section">
        <div class="pi-agent-section-head">Steps</div>
        <div class="pi-agent-steps">
          <div v-for="st in steps" :key="st.id" class="pi-agent-step" :class="{ 'pi-agent-step--failed': st.tool?.isError }">
            <span class="pi-agent-step-mark" aria-hidden="true">{{ st.tool?.done === false ? "\u2022" : st.tool?.isError ? "\u2717" : "\u2713" }}</span>
            <span class="pi-agent-step-tool">{{ st.tool?.name || "tool" }}</span>
            <span class="pi-agent-step-detail">{{ st.tool?.detail || firstArg(st.tool) }}</span>
          </div>
        </div>
      </div>
      <div v-if="failed && errorText" class="pi-agent-section pi-agent-section--error">
        <div class="pi-agent-section-head">Failed</div>
        <pre class="pi-agent-error">{{ errorText }}</pre>
      </div>
      <div v-if="outputText" class="pi-agent-section">
        <div class="pi-agent-section-head">Answer</div>
        <PiMarkdown :source="outputText" />
      </div>
      <div v-else-if="running" class="pi-agent-waiting">Waiting for the final answer&hellip;</div>
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";
import PiMarkdown from "./PiMarkdown.vue";
import { formatStepTime } from "@/utils/transcriptGroups";

const props = defineProps({
  worker: { type: Object, required: true },
  now: { type: Number, default: 0 },
  open: Boolean,
});
const emit = defineEmits(["toggle"]);

const worker = computed(() => props.worker || {});
const status = computed(() => {
  if (worker.value.status) return worker.value.status;
  return worker.value.done === false ? "running" : worker.value.error ? "error" : "done";
});
const running = computed(() => status.value === "running");
const failed = computed(() => status.value === "error");
const roleLabel = computed(() => String(worker.value.role || "specialist").toUpperCase());
const modelLabel = computed(() => worker.value.modelLabel || worker.value.model || "");
const taskPreview = computed(() => {
  const t = String(worker.value.task || "").split("\n")[0].trim();
  return t.length > 100 ? `${t.slice(0, 100)}\u2026` : t;
});
const steps = computed(() => (Array.isArray(worker.value.steps) ? worker.value.steps : []));
const lastStep = computed(() => steps.value.length ? steps.value[steps.value.length - 1] : null);
const activity = computed(() => {
  if (worker.value.activity) return worker.value.activity;
  const s = lastStep.value;
  if (!s) return "";
  const d = s.tool?.detail || firstArg(s.tool);
  return `${s.tool?.name || "tool"}${d ? ` \u00b7 ${d}` : ""}`;
});
const outputText = computed(() => String(worker.value.result || worker.value.text || "").trim());
const errorText = computed(() => String(worker.value.error || worker.value.result || "").trim());
const timeLabel = computed(() => {
  const start = Number(worker.value.startedAt || 0);
  if (!start) return "";
  const end = Number(worker.value.endedAt || 0);
  const ms = end > start ? end - start : (running.value && props.now > start ? props.now - start : 0);
  return formatStepTime(ms);
});

function firstArg(tool) {
  const raw = tool?.args;
  if (!raw) return "";
  let a = raw;
  if (typeof raw === "string") {
    try { a = JSON.parse(raw); } catch { return raw.split("\n")[0].slice(0, 90); }
  }
  if (!a || typeof a !== "object") return "";
  const v = a.command || a.path || a.pattern || a.query || a.url || a.task || "";
  return String(v).split("\n")[0].trim().slice(0, 90);
}
</script>

<style scoped>
.pi-agent {
  min-width: 0;
  margin: 2px 0;
  border: 1px solid var(--l1);
  border-radius: 9px;
  background: var(--bg-1);
}
.pi-agent--running {
  border-color: color-mix(in srgb, var(--accent) 35%, var(--l1));
}
.pi-agent--error {
  border-color: color-mix(in srgb, var(--bad) 40%, var(--l1));
}
.pi-agent-head {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  min-width: 0;
  padding: 6px 8px;
  background: none;
  border: 0;
  border-radius: 9px;
  color: var(--t2);
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  text-align: left;
  cursor: pointer;
}
.pi-agent-head:hover {
  background: var(--fill-1);
}
.pi-agent-status {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  flex: none;
  color: var(--t4);
}
.pi-agent--running .pi-agent-status {
  color: var(--accent);
}
.pi-agent--error .pi-agent-status {
  color: var(--bad);
}
.pi-agent-spinner {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1.5px solid var(--l4);
  border-top-color: var(--accent);
  animation: pi-agent-spin 0.7s linear infinite;
}
@keyframes pi-agent-spin {
  to { transform: rotate(360deg); }
}
.pi-agent-role {
  flex: none;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.045em;
  color: var(--t3);
  white-space: nowrap;
}
.pi-agent--running .pi-agent-role {
  color: var(--accent);
}
.pi-agent--error .pi-agent-role {
  color: var(--bad);
}
.pi-agent-model {
  flex: none;
  font-size: 11px;
  color: var(--t4);
  white-space: nowrap;
}
.pi-agent-task {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--t2);
}
.pi-agent-time {
  flex: none;
  font-size: 11px;
  color: var(--t4);
  font-variant-numeric: tabular-nums;
}
.pi-agent-chevron {
  flex: none;
  color: var(--t4);
  transition: transform 0.12s ease;
}
.pi-agent-chevron--open {
  transform: rotate(90deg);
}
.pi-agent-activity {
  padding: 0 8px 6px 29px;
  font-size: 11.5px;
  color: var(--t3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pi-agent-body {
  padding: 2px 10px 10px 29px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.pi-agent-section {
  min-width: 0;
}
.pi-agent-section-head {
  margin-bottom: 4px;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--t4);
}
.pi-agent-task-text,
.pi-agent-error {
  margin: 0;
  padding: 8px 10px;
  max-height: 220px;
  overflow: auto;
  border: 1px solid var(--l2);
  border-radius: 8px;
  background: var(--bg-2);
  color: var(--t2);
  font-family: var(--pi-font);
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.pi-agent-section--error .pi-agent-error {
  border-color: color-mix(in srgb, var(--bad) 45%, var(--l1));
  color: var(--bad);
}
.pi-agent-steps {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.pi-agent-step {
  display: flex;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
  color: var(--t3);
}
.pi-agent-step-mark {
  flex: none;
  width: 11px;
  color: var(--t4);
}
.pi-agent-step--failed .pi-agent-step-mark {
  color: var(--bad);
}
.pi-agent-step-tool {
  flex: none;
  color: var(--t2);
  font-family: var(--pi-mono);
  font-size: 11.5px;
}
.pi-agent-step-detail {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--pi-mono);
  font-size: 11.5px;
  color: var(--t3);
}
.pi-agent-waiting {
  font-size: 12px;
  color: var(--t4);
}
</style>
