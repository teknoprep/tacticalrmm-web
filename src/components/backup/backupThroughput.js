// Live throughput for a running backup: what is being backed up, how fast right now, the average, the ETA.
// The runner sends `speed` / `avg` / `target` with every progress sample (about every 2 s). Between samples
// (and when the server sent none) the numbers keep moving: `done` is extrapolated from the last sample at the
// last known speed. A run that has been silent for STALE_AFTER_S shows "no update for N s" instead of a number.
import { ref, computed, watch, onMounted, onBeforeUnmount } from "vue";
import {
  progressView,
  humanBytes,
  etaText,
} from "@/components/backup/backupFormat";

export const STALE_AFTER_S = 30;
const TICK_MS = 1000;

const rate = (v) => (v == null || !isFinite(v) || v < 0 ? null : v);

// the state machine, kept apart from Vue so it can be reasoned about (and tested) alone
export function createThroughput() {
  let view = null; // the latest progressView
  let viewAt = 0; // when it arrived (ms)
  let last = null; // { done, at } the latest sample whose done changed
  let prev = null; // the one before it: the windowed estimate comes from the two

  function ingest(p, t = Date.now()) {
    const v = progressView(p);
    if (!v) return;
    if (v.done == null) {
      last = prev = null; // a phase without byte counts
    } else if (!last || v.done < last.done) {
      prev = null; // a new restic run / target: counting from 0 again
      last = { done: v.done, at: t };
    } else if (v.done > last.done) {
      prev = last;
      last = { done: v.done, at: t };
    }
    view = v;
    viewAt = t;
  }

  function compute(now = Date.now()) {
    if (!view) return null;
    const since = Math.max(0, (now - viewAt) / 1000);
    const age = view.age == null ? since : view.age + since;
    const stale = age >= STALE_AFTER_S;
    let speed = rate(view.speed);
    let windowed = false;
    if (speed == null && prev && last && last.at - prev.at >= 500) {
      speed = ((last.done - prev.done) / (last.at - prev.at)) * 1000;
      windowed = true;
    }
    let done = last ? last.done : null;
    if (done != null && speed && !stale)
      done += (speed * Math.max(0, now - last.at)) / 1000;
    if (done != null && view.total) done = Math.min(done, view.total);
    let pct = view.pct;
    if (done != null && view.total)
      pct = Math.round(Math.min(100, (done / view.total) * 100) * 10) / 10;
    let eta = null;
    if (!stale) {
      if (done != null && view.total && speed > 0)
        eta = (view.total - done) / speed;
      else if (view.eta != null) eta = Math.max(0, view.eta - since);
    }
    return {
      target: view.target || "",
      speed,
      avg: rate(view.avg),
      windowed,
      done,
      pct,
      eta,
      age,
      stale,
    };
  }
  return { ingest, compute };
}

// "<target> · <speed now>/s · avg <avg>/s · ETA <x>", or "<target> · no update for N s"
export function throughputLine(t) {
  if (!t) return "";
  const parts = [];
  if (t.target) parts.push(t.target);
  if (t.stale) {
    parts.push(`no update for ${Math.round(t.age)} s`);
  } else {
    if (t.speed != null) parts.push(`${humanBytes(t.speed)}/s`);
    if (t.avg != null) parts.push(`avg ${humanBytes(t.avg)}/s`);
    const e = etaText(t.eta);
    if (e) parts.push(`ETA ${e}`);
  }
  return parts.join(" · ");
}

// Vue side: `source` is a getter returning the progress fields (a run row, a stream event or a poll's `progress`).
// Re-evaluated every second so the numbers tick between samples.
export function useThroughput(source) {
  const core = createThroughput();
  const now = ref(Date.now());
  const rev = ref(0);
  let ticker = null;
  const fields = () => {
    const p = source() || {};
    return [
      p.progress_bytes_done,
      p.progress_bytes_total,
      p.progress_speed_bps,
      p.progress_avg_bps,
      p.progress_target,
      p.progress_pct,
      p.progress_eta_seconds,
      p.log_age_seconds,
      p.last_activity,
      p.current_action,
    ];
  };
  watch(
    fields,
    () => {
      const p = source();
      if (p) core.ingest(p, Date.now());
      rev.value++;
    },
    { immediate: true },
  );
  const tp = computed(() => {
    rev.value; // eslint-disable-line no-unused-expressions
    return core.compute(now.value);
  });
  const line = computed(() => throughputLine(tp.value));
  onMounted(() => {
    ticker = setInterval(() => (now.value = Date.now()), TICK_MS);
  });
  onBeforeUnmount(() => ticker && clearInterval(ticker));
  return { tp, line };
}
