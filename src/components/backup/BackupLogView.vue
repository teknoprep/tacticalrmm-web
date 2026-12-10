<template>
  <div class="column no-wrap bk-logview">
    <div class="row items-center q-gutter-xs q-mb-xs">
      <q-btn
        v-if="fetcher"
        dense
        flat
        no-caps
        size="sm"
        icon="refresh"
        label="Refresh"
        :loading="busy"
        @click="refresh"
      />
      <q-toggle
        v-if="fetcher"
        v-model="autoRefresh"
        dense
        size="sm"
        label="Auto-refresh (5 s)"
      />
      <span v-if="fetcher && updatedText" class="text-caption bk-muted">{{
        updatedText
      }}</span>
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

const POLL_MS = 5000;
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
    const autoRefresh = ref(true);
    const lastAt = ref(0);
    const now = ref(Date.now());
    const busy = ref(false);
    // one poll timer, one in-flight request: polls never overlap
    let timer = null;
    let ticker = null;
    let closed = false;
    let startedAt = 0;
    let errors = 0;
    const updatedText = computed(() => {
      if (!lastAt.value) return "";
      const s = Math.max(0, Math.round((now.value - lastAt.value) / 1000));
      return s < 2 ? "updated just now" : `updated ${s} s ago`;
    });
    const isHidden = () => document.visibilityState === "hidden";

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
    function clearTimer() {
      if (timer) clearTimeout(timer);
      timer = null;
    }
    function stop(reason) {
      clearTimer();
      if (reason) {
        state.value = "stopped";
        stoppedReason.value = reason;
      }
    }
    function schedule(ms = POLL_MS) {
      clearTimer();
      if (closed || !autoRefresh.value || isHidden()) return;
      if (state.value === "finished" || state.value === "stopped") return;
      timer = setTimeout(() => poll(), ms);
    }

    async function poll(burst = 0) {
      if (closed || busy.value) return;
      clearTimer();
      busy.value = true;
      let d;
      try {
        d = await props.fetcher(offset.value);
        errors = 0;
      } catch (e) {
        busy.value = false;
        const code = e?.response?.status;
        errors += 1;
        if (code === 403 || code === 404 || errors >= 5) {
          stop("Live updates lost");
          emit("loaded");
          return;
        }
        schedule();
        return;
      }
      busy.value = false;
      if (closed) return;
      lastAt.value = Date.now();
      now.value = lastAt.value;
      if (d.chunk) {
        live.value += d.chunk;
        if (stick.value) scrollToEnd();
      }
      offset.value = d.offset;
      emit("update", d);
      emit("loaded");
      if (d.eof) {
        state.value = "finished";
        autoRefresh.value = false;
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
      schedule();
    }

    function refresh() {
      if (!props.fetcher || busy.value) return;
      errors = 0;
      if (state.value === "stopped") state.value = "";
      startedAt = Date.now();
      poll();
    }
    watch(autoRefresh, (on) => {
      if (!on) clearTimer();
      else refresh();
    });
    function onVisibility() {
      if (isHidden()) clearTimer();
      else if (autoRefresh.value && !busy.value && !timer) refresh();
    }

    onMounted(() => {
      if (!props.fetcher) return;
      startedAt = Date.now();
      document.addEventListener("visibilitychange", onVisibility);
      ticker = setInterval(() => {
        if (!isHidden()) now.value = Date.now();
      }, 1000);
      poll();
    });
    onBeforeUnmount(() => {
      closed = true;
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      if (ticker) clearInterval(ticker);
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
      autoRefresh,
      busy,
      updatedText,
      refresh,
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
