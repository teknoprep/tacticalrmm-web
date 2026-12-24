<template>
  <div class="pi-step" :class="{ 'pi-step--open': isOpen, 'pi-step--failed': failed, 'pi-step--live': running }">
    <button type="button" class="pi-step-head" :aria-expanded="isOpen" @click="isOpen = !isOpen">
      <span class="pi-step-status" aria-hidden="true">
        <span v-if="running" class="pi-step-spinner"></span>
        <svg v-else-if="failed" viewBox="0 0 16 16" width="13" height="13">
          <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
        <svg v-else viewBox="0 0 16 16" width="13" height="13">
          <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </span>
      <span v-if="detail" class="pi-step-verb" :title="label">{{ verb }}</span>
      <span v-if="detail" class="pi-step-detail" :title="detail">{{ detail }}</span>
      <span v-else class="pi-step-label" :title="tool.name">{{ label }}</span>
      <span v-if="timeLabel" class="pi-step-time">{{ timeLabel }}</span>
      <svg class="pi-step-chevron" :class="{ 'pi-step-chevron--open': isOpen }" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
        <path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>

    <div v-if="isOpen" class="pi-step-body">
      <div v-if="commandText" class="pi-step-block">
        <div class="pi-step-block-head">
          <span>Command</span>
          <button type="button" class="pi-copy" @click="copy(commandText)">Copy</button>
        </div>
        <pre class="pi-step-code"><code class="hljs" v-html="shellHtml"></code></pre>
      </div>
      <div v-if="restArgs" class="pi-step-block">
        <div class="pi-step-block-head">
          <span>{{ commandText ? "Arguments" : "Input" }}</span>
          <button type="button" class="pi-copy" @click="copy(restArgs)">Copy</button>
        </div>
        <pre class="pi-step-code">{{ restArgs }}</pre>
      </div>
      <div v-if="resultText || running" class="pi-step-block">
        <div class="pi-step-block-head">
          <span>Output{{ failed ? " \u00b7 error" : "" }}</span>
          <button v-if="resultText" type="button" class="pi-copy" @click="copy(resultText)">Copy</button>
        </div>
        <pre v-if="resultText" class="pi-step-output" :class="{ 'pi-step-output--error': failed }">{{ resultText }}</pre>
        <div v-else class="pi-step-pending">Waiting for output&hellip;</div>
      </div>
      <div v-if="!commandText && !restArgs && !resultText && !running" class="pi-step-empty">
        No arguments or output recorded.
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import { highlightShell } from "@/utils/chatMarkdown";
import { formatStepTime } from "@/utils/transcriptGroups";
import { copyOutput } from "@/utils/helpers";

const props = defineProps({
  step: { type: Object, required: true },
  autoOpen: Boolean,
  now: { type: Number, default: 0 },
});

const tool = computed(() => props.step.tool || {});
const isOpen = ref(!!props.autoOpen);
watch(
  () => props.autoOpen,
  (v) => {
    isOpen.value = !!v;
  },
);

const running = computed(() => tool.value.done === false);
const failed = computed(() => !!tool.value.isError);
const label = computed(() => tool.value.label || tool.value.name || "Tool");

// A compact verb next to the command/detail. The old full sentence ("Running a command
// on the device") repeated the run header on every row; a short verb plus the actual
// command in --t2 makes what ran the first thing the eye lands on.
const SHORT_VERBS = {
  run_device_command: "Run",
  run_command_on_device: "Run",
  run_device_command_with_credential: "Run",
  get_device_hardware: "Hardware",
  helpdesk_call: "Ticket",
  delegate: "Delegate",
  pause_queue: "Question",
  read: "Read",
  write: "Write",
  edit: "Edit",
  grep: "Search",
  find: "Find",
  ls: "List",
  bash: "Run",
  web_fetch: "Fetch",
  web_search: "Search",
  save_device_note: "Note",
  attach_capture: "Attach",
  operator_desktop_open_url: "Open",
  get_ticket: "Ticket",
  update_ticket: "Update",
  resolve_ticket: "Resolve",
};
const verb = computed(
  () => SHORT_VERBS[tool.value.name] || String(label.value).split(" ")[0] || "Tool",
);

const argsObj = computed(() => {
  const raw = tool.value.args;
  if (raw == null || raw === "") return null;
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
});

const commandText = computed(() => {
  const a = argsObj.value;
  if (a && typeof a === "object" && !Array.isArray(a) && typeof a.command === "string") {
    const cmd = a.command.trim() ? a.command : "";
    return cmd;
  }
  return "";
});

const restArgs = computed(() => {
  const a = argsObj.value;
  const raw = tool.value.args;
  if (a && typeof a === "object" && !Array.isArray(a)) {
    if (commandText.value) {
      const rest = { ...a };
      delete rest.command;
      return Object.keys(rest).length ? JSON.stringify(rest, null, 2) : "";
    }
    return JSON.stringify(a, null, 2);
  }
  if (a != null) return JSON.stringify(a, null, 2);
  return typeof raw === "string" ? raw : "";
});

const shellHtml = computed(() => highlightShell(commandText.value));

const detail = computed(() => {
  const d = String(tool.value.detail || "").trim();
  if (d) return d;
  if (commandText.value) return commandText.value.split("\n")[0].trim().slice(0, 130);
  return "";
});

const resultText = computed(() => String(tool.value.result || ""));

const timeLabel = computed(() => {
  const started = Number(tool.value.startedAt || 0);
  if (!started) return "";
  const ended = Number(tool.value.endedAt || 0);
  if (ended > started) return formatStepTime(ended - started);
  if (running.value && props.now > started) return formatStepTime(props.now - started);
  return "";
});

function copy(text) {
  copyOutput(String(text || ""), { successMessage: "Copied" });
}
</script>

<style scoped>
.pi-step {
  min-width: 0;
}
.pi-step-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
  padding: 4px 6px;
  margin: 0;
  background: none;
  border: 0;
  border-radius: 8px;
  color: var(--t2);
  font: inherit;
  font-size: 12.5px;
  line-height: 1.45;
  text-align: left;
  cursor: pointer;
}
.pi-step-head:hover {
  background: var(--fill-1);
}
.pi-step-status {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  flex: none;
  color: var(--t4);
}
.pi-step--failed .pi-step-status {
  color: var(--bad);
}
.pi-step--live .pi-step-status {
  color: var(--accent);
}
.pi-step-spinner {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1.5px solid var(--l4);
  border-top-color: var(--accent);
  animation: pi-step-spin 0.7s linear infinite;
}
@keyframes pi-step-spin {
  to {
    transform: rotate(360deg);
  }
}
.pi-step-label {
  color: var(--t2);
  font-weight: 500;
  white-space: nowrap;
  flex: none;
}
.pi-step--failed .pi-step-label {
  color: var(--bad);
}
.pi-step-verb {
  flex: none;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.045em;
  text-transform: uppercase;
  color: var(--t4);
  white-space: nowrap;
}
.pi-step--failed .pi-step-verb {
  color: var(--bad);
}
.pi-step--live .pi-step-verb {
  color: var(--t3);
}
.pi-step-detail {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--pi-mono);
  font-size: 12px;
  color: var(--t2);
}
.pi-step-time {
  flex: none;
  font-size: 11px;
  color: var(--t4);
  font-variant-numeric: tabular-nums;
}
.pi-step-chevron {
  flex: none;
  color: var(--t4);
  transition: transform 0.12s ease;
}
.pi-step-chevron--open {
  transform: rotate(90deg);
}
.pi-step-body {
  margin: 2px 0 6px 26px;
  padding: 8px 10px;
  border-left: 1px solid var(--l2);
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.pi-step-block {
  min-width: 0;
}
.pi-step-block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 3px;
  font-size: 11px;
  color: var(--t4);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.pi-copy {
  background: none;
  border: 0;
  padding: 0 2px;
  color: var(--t3);
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.pi-copy:hover {
  color: var(--accent);
}
.pi-step-code,
.pi-step-output {
  margin: 0;
  padding: 10px 12px;
  background: var(--code-bg);
  border: 1px solid var(--l2);
  border-radius: 10px;
  font-family: var(--pi-mono);
  font-size: 12px;
  line-height: 1.55;
  color: var(--code-fg);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  overflow-x: auto;
  max-height: 360px;
  overflow-y: auto;
  tab-size: 2;
}
.pi-step-output {
  color: var(--t2);
}
.pi-step-output--error {
  border-color: color-mix(in srgb, var(--bad) 45%, var(--l1));
}
.pi-step-pending {
  font-size: 12px;
  color: var(--t4);
}
.pi-step-empty {
  font-size: 12px;
  color: var(--t4);
}
</style>
