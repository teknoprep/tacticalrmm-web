<template>
  <div class="column no-wrap bk-logview">
    <div class="row items-center q-gutter-xs q-mb-xs">
      <q-btn
        dense
        flat
        no-caps
        size="sm"
        icon="content_copy"
        label="Copy"
        :disable="!shown"
        @click="copy"
      />
      <q-btn
        dense
        flat
        no-caps
        size="sm"
        icon="download"
        label="Download"
        :disable="!shown"
        @click="download"
      />
      <q-btn
        dense
        flat
        no-caps
        size="sm"
        icon="wrap_text"
        label="Wrap lines"
        :color="wrap ? 'primary' : undefined"
        :aria-pressed="wrap"
        @click="wrap = !wrap"
      />
      <q-chip
        v-if="state === 'live'"
        dense
        square
        color="negative"
        text-color="white"
        icon="fiber_manual_record"
        class="bk-live"
        >LIVE</q-chip
      >
      <q-chip
        v-else-if="state === 'finished'"
        dense
        square
        color="positive"
        text-color="white"
        icon="check"
        >Finished</q-chip
      >
      <q-chip
        v-else-if="state === 'stopped'"
        dense
        square
        color="grey-7"
        text-color="white"
        icon="pause"
        >{{ stoppedReason }}</q-chip
      >
      <q-space />
      <q-btn
        v-if="state === 'live' && !stick"
        dense
        unelevated
        no-caps
        size="sm"
        color="primary"
        icon="arrow_downward"
        label="Jump to live"
        @click="jumpToLive"
      />
    </div>
    <pre
      ref="bodyEl"
      class="q-ma-none bk-logbody"
      :style="{ whiteSpace: wrap ? 'pre-wrap' : 'pre' }"
      @scroll="onScroll"
      >{{ shown || empty }}</pre
    >
  </div>
</template>

<script>
import {
  ref,
  computed,
  watch,
  nextTick,
  onMounted,
  onBeforeUnmount,
} from "vue";
import { useQuasar, copyToClipboard } from "quasar";

const POLL_MS = 3000;
const MAX_LIVE_MS = 60 * 60 * 1000;
const TERMINAL = ["ok", "warn", "error", "cancelled"];

export default {
  name: "BackupLogView",
  props: {
    // static mode: the whole log as text
    text: { type: String, default: "" },
    empty: { type: String, default: "" },
    filename: { type: String, default: "backup" },
    // live mode: async (offset) => { offset, chunk, eof, status, ... }
    fetcher: { type: Function, default: null },
  },
  emits: ["update", "loaded"],
  setup(props, { emit }) {
    const $q = useQuasar();
    const wrap = ref(false);
    const bodyEl = ref(null);
    const live = ref("");
    const offset = ref(0);
    const state = ref(""); // "", live, finished, stopped
    const stoppedReason = ref("");
    const stick = ref(true);
    const shown = computed(() => (props.fetcher ? live.value : props.text));
    let timer = null;
    let closed = false;
    let startedAt = 0;
    let errors = 0;

    function scrollToEnd() {
      nextTick(() => {
        const el = bodyEl.value;
        if (el) el.scrollTop = el.scrollHeight;
      });
    }
    function onScroll() {
      const el = bodyEl.value;
      if (!el) return;
      stick.value = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    }
    function jumpToLive() {
      stick.value = true;
      scrollToEnd();
    }
    function stop(reason) {
      if (timer) clearTimeout(timer);
      timer = null;
      if (reason) {
        state.value = "stopped";
        stoppedReason.value = reason;
      }
    }

    async function poll(burst = 0) {
      if (closed) return;
      let d;
      try {
        d = await props.fetcher(offset.value);
        errors = 0;
      } catch (e) {
        const code = e?.response?.status;
        errors += 1;
        if (code === 403 || code === 404 || errors >= 5) {
          stop("Live updates lost");
          emit("loaded");
          return;
        }
        timer = setTimeout(poll, POLL_MS);
        return;
      }
      if (closed) return;
      if (d.chunk) {
        live.value += d.chunk;
        if (stick.value) scrollToEnd();
      }
      offset.value = d.offset;
      emit("update", d);
      emit("loaded");
      if (d.eof) {
        state.value = "finished";
        stop();
        return;
      }
      if (!TERMINAL.includes(d.status)) {
        state.value = "live";
      } else if (burst < 100) {
        // finished, but more of the tail is waiting (large log): fetch it now
        timer = setTimeout(() => poll(burst + 1), 0);
        return;
      }
      if (Date.now() - startedAt > MAX_LIVE_MS) {
        stop("Live updates stopped after 60 minutes");
        return;
      }
      timer = setTimeout(poll, POLL_MS);
    }

    onMounted(() => {
      if (!props.fetcher) return;
      startedAt = Date.now();
      poll();
    });
    onBeforeUnmount(() => {
      closed = true;
      stop();
    });
    watch(
      () => props.fetcher,
      (f, old) => {
        if (f && !old) {
          startedAt = Date.now();
          poll();
        }
      },
    );

    async function copy() {
      try {
        await copyToClipboard(shown.value);
        $q.notify({ type: "positive", message: "Copied", timeout: 1000 });
      } catch (e) {
        $q.notify({ type: "negative", message: "Copy failed" });
      }
    }
    function download() {
      const blob = new Blob([shown.value], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${props.filename}.log`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return {
      wrap,
      bodyEl,
      shown,
      state,
      stoppedReason,
      stick,
      onScroll,
      jumpToLive,
      copy,
      download,
    };
  },
};
</script>

<style lang="sass">
.bk-logview
  min-height: 0
.bk-logbody
  font-family: monospace
  font-size: 12px
  overflow: auto
  max-height: calc(85vh - 150px)
  user-select: text
.bk-live .q-icon
  animation: bk-pulse 1.2s ease-in-out infinite
@keyframes bk-pulse
  0%, 100%
    opacity: 1
  50%
    opacity: 0.25
@media (prefers-reduced-motion: reduce)
  .bk-live .q-icon
    animation: none
</style>
