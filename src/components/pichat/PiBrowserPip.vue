<template>
  <aside
    class="pi-browser-pip"
    :class="{ 'pi-browser-pip--expanded': expanded }"
    data-test="pi-browser-pip"
    aria-label="Live operator browser"
  >
    <div class="pi-browser-pip-head">
      <span class="pi-browser-pip-dot" :class="`pi-browser-pip-dot--${state}`" aria-hidden="true"></span>
      <span class="pi-browser-pip-title">Operator browser</span>
      <span class="pi-browser-pip-host" :title="hostname">{{ hostname || "operator" }}</span>
      <q-space />
      <button type="button" class="pi-browser-pip-btn" title="Open in a full window" @click="popOut">
        <q-icon name="open_in_new" size="15px" />
      </button>
      <button type="button" class="pi-browser-pip-btn" title="Refresh live view" @click="load">
        <q-icon name="refresh" size="15px" />
      </button>
      <button
        type="button"
        class="pi-browser-pip-btn"
        :title="expanded ? 'Restore size' : 'Expand'"
        @click="expanded = !expanded"
      >
        <q-icon :name="expanded ? 'fullscreen_exit' : 'fullscreen'" size="15px" />
      </button>
      <button type="button" class="pi-browser-pip-btn" title="Close live browser" @click="emit('close')">
        <q-icon name="close" size="16px" />
      </button>
    </div>

    <div class="pi-browser-pip-body">
      <div v-if="state === 'loading'" class="pi-browser-pip-msg">
        <q-spinner size="18px" />
        <span>Connecting to the operator screen&hellip;</span>
      </div>
      <div v-else-if="state === 'error'" class="pi-browser-pip-msg pi-browser-pip-msg--error">
        <div>{{ error }}</div>
        <div class="pi-browser-pip-actions">
          <button type="button" class="pi-browser-pip-action" @click="load">Try again</button>
          <button type="button" class="pi-browser-pip-action" @click="popOut">Open in window</button>
        </div>
      </div>
      <template v-else>
        <iframe
          :src="url"
          class="pi-browser-pip-frame"
          title="Operator browser"
          allow="clipboard-read; clipboard-write"
          allowfullscreen
          referrerpolicy="no-referrer"
          @load="frameLoaded = true"
        ></iframe>
        <div v-if="!frameLoaded" class="pi-browser-pip-msg pi-browser-pip-msg--over">
          <q-spinner size="18px" />
          <span>Loading live screen&hellip;</span>
        </div>
      </template>
    </div>
  </aside>
</template>

<script setup>
import { ref, onMounted, watch } from "vue";
import { fetchAgentMeshCentralURLs, runTakeControl } from "@/api/agents";

const props = defineProps({
  agentId: { type: String, required: true },
  hostname: { type: String, default: "" },
});
const emit = defineEmits(["close"]);

const state = ref("loading");
const url = ref("");
const error = ref("");
const expanded = ref(false);
const frameLoaded = ref(false);
let requestSeq = 0;

async function load() {
  const seq = ++requestSeq;
  state.value = "loading";
  error.value = "";
  frameLoaded.value = false;
  url.value = "";
  try {
    const data = await fetchAgentMeshCentralURLs(props.agentId);
    if (seq !== requestSeq) return;
    if (!data || !data.control) {
      throw new Error("Live operator browser URL is unavailable.");
    }
    url.value = data.control;
    state.value = "live";
  } catch (e) {
    if (seq !== requestSeq) return;
    state.value = "error";
    error.value =
      e?.message ||
      "Could not open the operator browser. Your role may not have MeshCentral access, or the workstation is offline.";
  }
}

function popOut() {
  runTakeControl(props.agentId);
}

onMounted(load);
watch(
  () => props.agentId,
  () => load(),
);
</script>

<style scoped>
.pi-browser-pip {
  position: absolute;
  right: 14px;
  bottom: 86px;
  z-index: 6;
  width: 460px;
  height: 340px;
  min-width: 300px;
  min-height: 210px;
  max-width: calc(100% - 28px);
  max-height: calc(100% - 104px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  resize: both;
  border: 1px solid var(--l3);
  border-radius: 12px;
  background: var(--bg-2);
  box-shadow: 0 14px 40px rgba(0, 0, 0, 0.58);
}
.pi-browser-pip--expanded {
  width: min(980px, calc(100% - 28px));
  height: min(74vh, 780px);
  resize: none;
}
.pi-browser-pip-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 5px 6px 5px 9px;
  background: var(--bg-3, var(--bg-2));
  border-bottom: 1px solid var(--l2);
  color: var(--t2);
  font-size: 11.5px;
  line-height: 1.4;
  user-select: none;
}
.pi-browser-pip-dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--t4);
}
.pi-browser-pip-dot--live {
  background: var(--ok);
  box-shadow: 0 0 0 2px var(--ok-fill);
}
.pi-browser-pip-dot--loading {
  background: var(--warn);
}
.pi-browser-pip-dot--error {
  background: var(--bad);
}
.pi-browser-pip-title {
  flex: none;
  font-weight: 600;
  color: var(--t1);
}
.pi-browser-pip-host {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--t4);
}
.pi-browser-pip-btn {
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
  cursor: pointer;
}
.pi-browser-pip-btn:hover {
  background: var(--fill-2, rgba(255, 255, 255, 0.08));
  color: var(--t1);
}
.pi-browser-pip-body {
  position: relative;
  flex: 1 1 0;
  min-height: 0;
  background: #0a0f14;
}
.pi-browser-pip-frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #fff;
}
.pi-browser-pip-msg {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 18px;
  color: var(--t3);
  font-size: 12.5px;
  text-align: center;
}
.pi-browser-pip-msg--error {
  color: var(--bad, #e25757);
}
.pi-browser-pip-msg--over {
  background: rgba(10, 15, 20, 0.82);
}
.pi-browser-pip-actions {
  display: flex;
  gap: 8px;
}
.pi-browser-pip-action {
  padding: 4px 10px;
  border: 1px solid var(--l3);
  border-radius: 7px;
  background: var(--bg-2);
  color: var(--t2);
  font: inherit;
  cursor: pointer;
}
.pi-browser-pip-action:hover {
  color: var(--t1);
  border-color: var(--accent);
}
@media (max-width: 600px) {
  .pi-browser-pip {
    right: 8px;
    bottom: 78px;
    width: calc(100% - 16px);
    height: 46vh;
    max-width: none;
    min-width: 0;
    resize: none;
  }
  .pi-browser-pip--expanded {
    width: calc(100% - 16px);
    height: 70vh;
  }
  .pi-browser-pip-host {
    display: none;
  }
}
</style>
