<template>
  <div class="pi-run" :class="{ 'pi-run--live': live, 'pi-run--single': single }">
    <button
      v-if="showHeader"
      type="button"
      class="pi-run-head"
      :aria-expanded="isOpen"
      @click="toggle"
    >
      <span class="pi-run-mark" aria-hidden="true">
        <span v-if="live" class="pi-run-spinner"></span>
        <svg v-else-if="failedCount" viewBox="0 0 16 16" width="13" height="13">
          <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
        <svg v-else viewBox="0 0 16 16" width="13" height="13">
          <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </span>
      <span class="pi-run-title">{{ title }}</span>
      <span class="pi-run-meta">{{ meta }}</span>
      <svg class="pi-run-chevron" :class="{ 'pi-run-chevron--open': isOpen }" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
        <path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>

    <div v-if="visibleItems.length" class="pi-run-items">
      <template v-for="it in visibleItems" :key="it.key">
        <div v-if="it.type === 'thinking'" class="pi-run-think">
          <PiThinking :seconds="it.seconds" :active="it.active" :started-at="it.startedAt" :now="now" />
        </div>
        <div
          v-else-if="it.type === 'note'"
          class="pi-run-note"
          :class="{ 'pi-run-note--important': it.important, 'pi-run-note--raw': it.raw }"
        >
          <PiMarkdown v-if="!it.raw" :source="it.text" />
          <PiNote
            v-else
            :text="it.text"
            :collapsible="!!it.collapsible"
            :important="it.important"
          />
        </div>
        <div v-else-if="isDelegateStep(it)" class="pi-run-agents">
          <div v-if="workersForTool(it.tool).length > 1" class="pi-run-agents-head">
            {{ workersForTool(it.tool).length }} parallel jobs
          </div>
          <PiAgentCard
            v-for="w in workersForTool(it.tool)"
            :key="w.id"
            :worker="w"
            :now="now"
            :open="isWorkerOpen(w.id)"
            @toggle="toggleWorker(w.id)"
          />
        </div>
        <PiStepRow
          v-else
          :step="it"
          :open="isStepOpen(it)"
          :now="now"
          @toggle="toggleStep(it.key)"
        />
      </template>
    </div>

    <div v-if="hasFootControls" class="pi-run-foot">
      <button
        v-if="!isOpen && hiddenCount > 0"
        type="button"
        class="pi-run-more"
        @click="showAllSteps"
      >
        Show {{ hiddenCount }} more {{ hiddenCount === 1 ? "step" : "steps" }}
      </button>
      <button
        v-if="isOpen && live && earlierCount > 0 && !showAll"
        type="button"
        class="pi-run-more"
        @click="showAllSteps"
      >
        Show {{ earlierCount }} earlier {{ earlierCount === 1 ? "step" : "steps" }}
      </button>
      <button
        v-if="isOpen && live && showAll && !single"
        type="button"
        class="pi-run-more"
        @click="showAll = false"
      >
        Show fewer steps
      </button>
      <button
        v-if="isOpen && live && userOpen === true && !single"
        type="button"
        class="pi-run-more"
        @click="hideRun"
      >
        Hide steps
      </button>
      <button
        v-if="isOpen && !live && !single"
        type="button"
        class="pi-run-more"
        @click="hideRun"
      >
        Show fewer steps
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from "vue";
import PiMarkdown from "./PiMarkdown.vue";
import PiThinking from "./PiThinking.vue";
import PiStepRow from "./PiStepRow.vue";
import PiNote from "./PiNote.vue";
import PiAgentCard from "./PiAgentCard.vue";
import { formatDuration, LIVE_STEPS } from "@/utils/transcriptGroups";

const props = defineProps({
  run: { type: Object, required: true },
  now: { type: Number, default: 0 },
});

// null = default (open while live, folded when done); true/false = the technician's
// explicit choice. Once they open or collapse a run, it stays that way until they
// revert it - a new step or the run finishing never snaps it back.
const userOpen = ref(null);
const showAll = ref(false);
const live = computed(() => !!props.run.running);
const single = computed(() => (props.run.steps || []).length <= 1);
const showHeader = computed(() => !single.value);
const isOpen = computed(() => (userOpen.value === null ? live.value : userOpen.value));

function toggle() {
  userOpen.value = !isOpen.value;
  if (!userOpen.value) showAll.value = false;
}

function showAllSteps() {
  userOpen.value = true;
  showAll.value = true;
}

function hideRun() {
  userOpen.value = false;
  showAll.value = false;
}

// Step disclosures are stored here, not inside the row, so a step keeps its open state
// when the run folds/unfolds or the newest step auto-opens as another call starts.
const stepOpen = ref({});
function isStepOpen(it) {
  const explicit = stepOpen.value[it.key];
  if (explicit !== undefined) return explicit;
  return autoOpenFor(it);
}
function toggleStep(key) {
  const item = (props.run.items || []).find((it) => it.key === key);
  if (!item) return;
  stepOpen.value = { ...stepOpen.value, [key]: !isStepOpen(item) };
}

// Delegate tool calls are shown as agent cards: one card per specialist job, all live at
// once when the orchestrator forks several. Open state lives here so it survives a run
// fold and new steps arriving.
const workerOpen = ref({});
function isWorkerOpen(id) {
  return !!workerOpen.value[id];
}
function toggleWorker(id) {
  workerOpen.value = { ...workerOpen.value, [id]: !workerOpen.value[id] };
}
function isDelegateStep(it) {
  return it.type === "step" && it.tool?.name === "delegate";
}
function parseToolArgs(tool) {
  const raw = tool?.args;
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  try { return JSON.parse(raw); } catch { return {}; }
}
function splitJobResults(text) {
  const s = String(text || "");
  const re = /^--- delegate job (\d+): (.+?) ---$/gm;
  const matches = [...s.matchAll(re)];
  if (!matches.length) return [];
  return matches.map((m, i) => ({
    role: m[2],
    text: s.slice(m.index + m[0].length, matches[i + 1]?.index ?? s.length).trim(),
  }));
}
function workersForTool(tool) {
  if (!tool) return [];
  if (Array.isArray(tool.workers) && tool.workers.length) return tool.workers;
  if (tool.name !== "delegate") return [];
  const a = parseToolArgs(tool);
  const jobs = Array.isArray(a?.tasks) && a.tasks.length
    ? a.tasks.map((t) => ({ role: t?.role || "", task: t?.task || "" }))
    : [{ role: a?.role || "", task: a?.task || "" }];
  const status = tool.done === false ? "running" : tool.isError ? "error" : "done";
  const sections = jobs.length > 1 ? splitJobResults(tool.result) : [];
  const startedAt = Number(tool.startedAt || 0);
  const endedAt = Number(tool.endedAt || 0);
  return jobs.map((j, i) => {
    const answer = jobs.length > 1
      ? (sections[i]?.text || "")
      : String(tool.result || "");
    return {
      id: `hist:${tool.id || "delegate"}:${i}`,
      role: j.role || "specialist",
      model: "",
      modelLabel: "",
      task: j.task || "",
      status,
      startedAt,
      endedAt,
      done: status !== "running",
      steps: [],
      text: "",
      result: tool.isError ? "" : answer,
      error: tool.isError ? String(tool.result || "Specialist failed") : "",
    };
  });
}

const failedSteps = computed(() => (props.run.steps || []).filter((s) => s.tool?.isError));
const failedCount = computed(() => failedSteps.value.length);

const lastStepKey = computed(() => {
  const steps = props.run.steps || [];
  return steps.length ? steps[steps.length - 1].key : "";
});

const visibleItems = computed(() => {
  const items = props.run.items || [];
  if (single.value) return items;
  if (isOpen.value) {
    if (!live.value || showAll.value) return items;
    const stepPositions = [];
    items.forEach((it, idx) => {
      if (it.type === "step") stepPositions.push(idx);
    });
    if (stepPositions.length <= LIVE_STEPS) return items;
    const cut = stepPositions[stepPositions.length - LIVE_STEPS];
    return items.filter((it, idx) => idx >= cut || (it.type === "note" && it.important));
  }
  // Folded, finished run: only what the technician must not miss stays visible.
  return items.filter(
    (it) =>
      (it.type === "step" && it.tool?.isError) || (it.type === "note" && it.important),
  );
});

const hiddenCount = computed(() => {
  if (isOpen.value || single.value) return 0;
  const total = (props.run.steps || []).length;
  return Math.max(0, total - failedSteps.value.length);
});

const earlierCount = computed(() => {
  if (!live.value || !isOpen.value || single.value) return 0;
  return Math.max(0, (props.run.steps || []).length - LIVE_STEPS);
});

const hasFootControls = computed(() => {
  if (!isOpen.value) return hiddenCount.value > 0;
  if (live.value) return (earlierCount.value > 0 && !showAll.value) || showAll.value || userOpen.value === true;
  return !single.value;
});

function autoOpenFor(it) {
  if (it.type !== "step") return false;
  if (live.value) return it.key === lastStepKey.value;
  return !isOpen.value && !!it.tool?.isError;
}

const elapsedMs = computed(() => {
  if (!live.value || !props.run.startAt) return 0;
  return Math.max(0, props.now - props.run.startAt);
});

const title = computed(() => {
  if (live.value) {
    const t = formatDuration(elapsedMs.value);
    return t ? `Working\u2026 ${t}` : "Working\u2026";
  }
  const t = formatDuration(props.run.ms);
  return t ? `Worked for ${t}` : "Worked";
});

const meta = computed(() => {
  const n = (props.run.steps || []).length;
  const parts = [`${n} ${n === 1 ? "step" : "steps"}`];
  if (failedCount.value) parts.push(`${failedCount.value} failed`);
  return parts.join(" \u00b7 ");
});
</script>

<style scoped>
.pi-run {
  min-width: 0;
  margin: 2px 0 6px;
}
.pi-run-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 4px 6px;
  margin: 0 0 2px;
  background: none;
  border: 0;
  border-radius: 8px;
  color: var(--t3);
  font: inherit;
  font-size: 12.5px;
  line-height: 1.45;
  text-align: left;
  cursor: pointer;
}
.pi-run-head:hover {
  background: var(--fill-1);
  color: var(--t2);
}
.pi-run-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  flex: none;
  color: var(--t4);
}
.pi-run--live .pi-run-mark {
  color: var(--accent);
}
.pi-run-spinner {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1.5px solid var(--l4);
  border-top-color: var(--accent);
  animation: pi-run-spin 0.7s linear infinite;
}
@keyframes pi-run-spin {
  to {
    transform: rotate(360deg);
  }
}
.pi-run-title {
  color: var(--t2);
  font-weight: 500;
  white-space: nowrap;
}
.pi-run-meta {
  font-size: 11.5px;
  font-weight: 400;
  color: var(--t4);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.pi-run-chevron {
  margin-left: auto;
  flex: none;
  color: var(--t4);
  transition: transform 0.12s ease;
}
.pi-run-chevron--open {
  transform: rotate(90deg);
}
.pi-run-items {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-left: 2px;
  border-left: 1px solid var(--l1);
  margin-left: 7px;
  padding-left: 10px;
  min-width: 0;
}
.pi-run--single .pi-run-items {
  border-left: 0;
  margin-left: 0;
  padding-left: 0;
  gap: 4px;
}
.pi-run-think {
  padding: 2px 6px;
}
.pi-run-note {
  padding: 2px 6px;
  color: var(--t2);
  font-size: 13.5px;
  line-height: 1.55;
  min-width: 0;
}
.pi-run-note--raw {
  color: var(--t3);
  font-size: 12px;
}
.pi-run-note--important {
  color: var(--warn);
}
.pi-run-agents {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 2px 0;
}
.pi-run-agents-head {
  font-size: 11px;
  color: var(--t3);
  padding-left: 2px;
}
.pi-run-foot {
  display: flex;
  align-items: center;
  gap: 14px;
  margin: 2px 0 0 16px;
}
.pi-run-more {
  padding: 0;
  background: none;
  border: 0;
  color: var(--t3);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.pi-run-more:hover {
  color: var(--accent);
  text-decoration: underline;
}
</style>
