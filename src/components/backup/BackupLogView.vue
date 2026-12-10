<template>
  <div class="column no-wrap bk-logview" style="flex: 1 1 auto">
    <div class="row items-center q-gutter-xs q-mb-xs" style="flex: 0 0 auto">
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
        v-if="fetcher && mode === 'poll'"
        v-model="autoRefresh"
        dense
        size="sm"
        label="Auto-refresh (5 s)"
      />
      <span
        v-if="fetcher && updatedText"
        class="text-caption"
        :class="prog && prog.stalled ? 'text-negative' : 'bk-muted'"
        >{{ updatedText }}</span
      >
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
        >{{ mode === "stream" ? "LIVE" : "LIVE (polling)" }}</q-chip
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
    <div v-if="showProgress" class="q-mb-sm bk-progress" style="flex: 0 0 auto">
      <div class="row items-center no-wrap q-mb-xs">
        <span class="text-weight-medium">{{ prog.action || "Working…" }}</span>
        <q-space />
        <span
          class="text-caption"
          :class="prog.stalled ? 'text-negative text-weight-bold' : 'bk-muted'"
        >
          <q-icon v-if="prog.stalled" name="warning" size="16px" />
          {{ ageLine }}
        </span>
      </div>
      <q-linear-progress
        v-if="prog.pct != null"
        :value="prog.pct / 100"
        :color="prog.stalled ? 'negative' : 'primary'"
        track-color="grey-4"
        rounded
        size="10px"
      />
      <q-linear-progress
        v-else
        indeterminate
        :color="prog.stalled ? 'negative' : 'primary'"
        track-color="grey-4"
        size="6px"
      />
      <div class="row q-gutter-x-md text-caption bk-muted q-mt-xs">
        <span v-if="prog.pct != null">{{ prog.pct }}%</span>
        <span v-if="prog.done != null"
          >{{ humanBytes(prog.done)
          }}<template v-if="prog.total">
            / {{ humanBytes(prog.total) }}</template
          ></span
        >
        <span v-if="speedText">{{ speedText }}</span>
        <span v-if="etaLine">ETA {{ etaLine }}</span>
        <span v-if="prog.files != null">{{ prog.files }} files</span>
      </div>
    </div>
    <pre
      ref="bodyEl"
      class="q-ma-none bk-logbody"
      :class="wrap ? 'bk-wrap' : 'bk-nowrap'"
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
import {
  humanBytes,
  etaText,
  humanSpeed,
  progressView,
} from "@/components/backup/backupFormat";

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
    // live mode over SSE: async (offset, { onLog, onProgress, onDone }, signal) => "done" | "ended".
    // The view falls back to polling `fetcher` when the stream fails twice in a row.
    stream: { type: Function, default: null },
  },
  emits: ["update", "loaded"],
  setup(props, { emit }) {
    const $q = useQuasar();
    const WRAP_KEY = "backupLogWrap";
    let savedWrap = true; // default ON when nothing is stored
    try {
      savedWrap = window.localStorage.getItem(WRAP_KEY) !== "0";
    } catch (e) {
      // storage denied: keep the default
    }
    const wrap = ref(savedWrap);
    watch(wrap, (v) => {
      try {
        window.localStorage.setItem(WRAP_KEY, v ? "1" : "0");
      } catch (e) {
        // storage denied: the choice only lasts for this view
      }
    });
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
    const mode = ref(props.stream ? "stream" : "poll");
    const prog = ref(null);
    const progAt = ref(0);
    const speed = ref(null);
    let sample = null;
    let abort = null;
    let reconnectTimer = null;
    let streamFails = 0;
    // one poll timer, one in-flight request: polls never overlap
    let timer = null;
    let ticker = null;
    let closed = false;
    let startedAt = 0;
    let errors = 0;
    const showProgress = computed(
      () => !!props.stream && state.value === "live" && !!prog.value,
    );
    const progAge = computed(() => {
      if (!prog.value || prog.value.age == null) return null;
      return prog.value.age + Math.max(0, (now.value - progAt.value) / 1000);
    });
    const ageLine = computed(() => {
      if (progAge.value == null) return "waiting for the first update";
      const s = Math.round(progAge.value);
      return prog.value.stalled
        ? `no update for ${s} s`
        : `updated ${s < 2 ? "just now" : `${s} s ago`}`;
    });
    const speedText = computed(() => humanSpeed(speed.value));
    const etaLine = computed(() => {
      const p = prog.value;
      if (!p) return "";
      if (p.eta != null) return etaText(p.eta);
      if (speed.value && p.total && p.done != null)
        return etaText((p.total - p.done) / speed.value);
      return "";
    });
    const updatedText = computed(() => {
      if (mode.value === "stream" && prog.value && showProgress.value)
        return ageLine.value;
      if (!lastAt.value) return "";
      const s = Math.max(0, Math.round((now.value - lastAt.value) / 1000));
      return s < 2 ? "updated just now" : `updated ${s} s ago`;
    });
    const isHidden = () => document.visibilityState === "hidden";

    // progress: from a stream event or from the serializer fields of a poll
    function setProgress(p) {
      if (!p) return;
      const v = progressView(p);
      const t = Date.now();
      if (
        v.done != null &&
        sample &&
        v.done > sample.done &&
        t - sample.at >= 500
      ) {
        const inst = ((v.done - sample.done) / (t - sample.at)) * 1000;
        speed.value =
          speed.value == null ? inst : speed.value * 0.7 + inst * 0.3; // smoothed
      } else if (v.done == null || (sample && v.done < sample.done)) {
        speed.value = null; // a new phase
      }
      if (v.done != null && (!sample || v.done !== sample.done))
        sample = { done: v.done, at: t };
      if (v.done == null) sample = null;
      prog.value = v;
      progAt.value = t;
      now.value = t;
    }

    function stopStream() {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = null;
      if (abort) abort.abort();
      abort = null;
    }
    function startStream() {
      if (closed || !props.stream) return;
      stopStream();
      const ctrl = new AbortController();
      abort = ctrl;
      state.value = "live";
      let ended = false;
      const handlers = {
        onLog(d) {
          streamFails = 0;
          lastAt.value = Date.now();
          now.value = lastAt.value;
          if (d.chunk) {
            live.value += d.chunk;
            if (stick.value) scrollToEnd();
          }
          offset.value = d.offset;
          emit("loaded");
        },
        onProgress(p) {
          streamFails = 0;
          lastAt.value = Date.now();
          setProgress(p);
          emit("update", { status: p.status, progress: p });
          emit("loaded");
        },
        onDone(d) {
          ended = true;
          prog.value = null;
          emit("update", { status: d.status, message: d.message });
          // one last plain read: the summary, and any tail the stream did not carry
          autoRefresh.value = false;
          poll();
        },
      };
      props
        .stream(offset.value, handlers, ctrl.signal)
        .then(() => {
          if (ctrl !== abort || closed || ended) return;
          reconnectTimer = setTimeout(startStream, 500); // closed by the server: resume from the last offset
        })
        .catch((e) => {
          if (ctrl !== abort || closed || ended || e?.name === "AbortError")
            return;
          const code = e?.status;
          streamFails += 1;
          if (code === 403 || code === 404) streamFails = 2;
          if (streamFails >= 2) {
            // the stream does not work here (proxy buffering, old server): the old polling route
            mode.value = "poll";
            autoRefresh.value = true;
            poll();
            return;
          }
          reconnectTimer = setTimeout(startStream, 1500);
        });
    }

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
        prog.value = null;
        stop();
        return;
      }
      if (!TERMINAL.includes(d.status)) {
        state.value = "live";
        if (mode.value === "stream" && props.stream) {
          setProgress(d.progress);
          startStream(); // the stream continues from the offset just read; no timer
          return;
        }
      } else if (burst < 100) {
        // finished, but more of the tail is waiting (large log): fetch it now
        timer = setTimeout(() => poll(burst + 1), 0);
        return;
      }
      if (mode.value === "poll" && Date.now() - startedAt > MAX_LIVE_MS) {
        stop("Live updates stopped after 60 minutes");
        return;
      }
      schedule();
    }

    function refresh() {
      if (!props.fetcher || busy.value) return;
      errors = 0;
      streamFails = 0;
      stopStream(); // a stream restarts from the offset held now
      if (state.value === "stopped") state.value = "";
      startedAt = Date.now();
      poll();
    }
    watch(autoRefresh, (on) => {
      if (mode.value === "stream") return;
      if (!on) clearTimer();
      else refresh();
    });
    function onVisibility() {
      if (mode.value === "stream") return;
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
      stopStream();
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
      mode,
      prog,
      showProgress,
      ageLine,
      speedText,
      etaLine,
      humanBytes,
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
  width: 100%
  align-self: stretch
.bk-logbody
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace
  width: 100%
  box-sizing: border-box
  font-size: 12px
  flex: 1 1 auto
  min-height: 120px
  overflow-y: auto
  overflow-x: auto
  overscroll-behavior: contain
  -webkit-overflow-scrolling: touch
  user-select: text
.bk-wrap
  white-space: pre-wrap
  word-break: break-word
  overflow-x: hidden
.bk-nowrap
  white-space: pre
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
