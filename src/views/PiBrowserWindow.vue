<template>
  <div class="pi-bw-page">
    <PiBrowserSurface
      :state="state"
      :frame="frame"
      show-close
      full
      @action="send"
      @close="closeWindow"
    />
    <div v-if="connectionError" class="pi-bw-lost">{{ connectionError }}</div>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from "vue";
import { useRoute } from "vue-router";
import { getBaseUrl } from "@/boot/axios";
import PiBrowserSurface from "@/components/pichat/PiBrowserSurface.vue";

const route = useRoute();
const state = ref({ url: "", title: "", loading: true, error: "", width: 1280, height: 1024 });
const frame = ref("");
const connectionError = ref("");
let ws = null;

function wsBase() {
  return getBaseUrl().replace(/^http/, "ws");
}
function send(action) {
  if (!ws || ws.readyState !== 1) return;
  ws.send(JSON.stringify(action));
}
function closeWindow() {
  try { window.close(); } catch { /* noop */ }
}
function connect() {
  const token = route.params.token;
  ws = new WebSocket(`${wsBase()}/pi/browser/${token}/`);
  ws.onmessage = (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.type === "browser_frame" && m.data) frame.value = `data:image/jpeg;base64,${m.data}`;
    else if (m.type === "browser_state") state.value = { ...state.value, ...m };
  };
  ws.onopen = () => { connectionError.value = ""; };
  ws.onclose = () => { connectionError.value = "Browser session closed. Close this window and use Browser again."; };
  ws.onerror = () => { connectionError.value = "Could not connect to the shared browser."; };
}
onMounted(connect);
onBeforeUnmount(() => { try { ws?.close(); } catch { /* noop */ } });
</script>

<style scoped>
.pi-bw-page {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  background: var(--bg-1, #111);
  color: var(--t2);
}
.pi-bw-page > :first-child { flex: 1 1 0; min-height: 0; }
.pi-bw-lost {
  position: fixed;
  left: 12px;
  bottom: 12px;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(10, 15, 20, 0.9);
  color: var(--bad, #e25757);
  font-size: 12px;
}
</style>
