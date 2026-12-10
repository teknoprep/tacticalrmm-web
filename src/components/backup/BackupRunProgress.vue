<template>
  <div v-if="active" class="bk-runprogress">
    <div class="text-caption text-weight-medium ellipsis">
      {{ view.action || waitingText }}
      <span v-if="view.pct != null" class="bk-muted">{{ view.pct }}%</span>
      <span v-if="speedText" class="bk-muted"> · {{ speedText }}</span>
      <span v-if="etaTextValue" class="bk-muted">
        · ETA {{ etaTextValue }}</span
      >
    </div>
    <q-linear-progress
      v-if="view.pct != null"
      :value="view.pct / 100"
      :color="view.stalled ? 'negative' : 'primary'"
      track-color="grey-4"
      rounded
      size="6px"
      class="q-my-xs"
    />
    <q-linear-progress
      v-else
      indeterminate
      :color="view.stalled ? 'negative' : 'primary'"
      track-color="grey-4"
      size="4px"
      class="q-my-xs"
    />
    <div
      class="text-caption"
      :class="view.stalled ? 'text-negative text-weight-medium' : 'bk-muted'"
    >
      <q-icon v-if="view.stalled" name="warning" size="14px" />
      {{ ageText }}
    </div>
  </div>
</template>

<script>
import { ref, computed, watch, onMounted, onBeforeUnmount } from "vue";
import { ACTIVE_STATUSES } from "@/api/backup";
import {
  progressView,
  humanBytes,
  etaText,
  secondsAgoText,
} from "@/components/backup/backupFormat";

export default {
  name: "BackupRunProgress",
  props: { run: { type: Object, required: true } },
  setup(props) {
    const active = computed(() => ACTIVE_STATUSES.includes(props.run.status));
    const view = computed(() => progressView(props.run) || {});
    const now = ref(Date.now());
    const seenAt = ref(Date.now());
    let ticker = null;
    // speed from consecutive row refreshes (smoothed)
    const speed = ref(null);
    let last = null;
    watch(
      () => [
        props.run.progress_bytes_done,
        props.run.log_age_seconds,
        props.run.last_activity,
      ],
      () => {
        seenAt.value = Date.now();
        const d = props.run.progress_bytes_done;
        if (d != null && last && d >= last.done && seenAt.value > last.at) {
          const inst = ((d - last.done) / (seenAt.value - last.at)) * 1000;
          if (d > last.done)
            speed.value =
              speed.value == null ? inst : speed.value * 0.7 + inst * 0.3;
        } else if (d == null || (last && d < last.done)) {
          speed.value = null;
        }
        last = d == null ? null : { done: d, at: seenAt.value };
      },
      { immediate: true },
    );
    const age = computed(() => {
      const a = view.value.age;
      if (a == null) return null;
      return a + Math.max(0, (now.value - seenAt.value) / 1000);
    });
    const ageText = computed(() => {
      if (age.value == null) return "waiting for the first update";
      return view.value.stalled
        ? `no update for ${Math.round(age.value)} s`
        : `updated ${secondsAgoText(age.value)}`;
    });
    const speedText = computed(() =>
      speed.value ? `${humanBytes(speed.value)}/s` : "",
    );
    const etaTextValue = computed(() => etaText(view.value.eta));
    const waitingText = computed(() =>
      props.run.status === "pending" ? "Queued" : "Starting…",
    );
    onMounted(() => {
      ticker = setInterval(() => (now.value = Date.now()), 1000);
    });
    onBeforeUnmount(() => ticker && clearInterval(ticker));
    return { active, view, ageText, speedText, etaTextValue, waitingText };
  },
};
</script>

<style lang="sass">
.bk-runprogress
  min-width: 190px
  max-width: 280px
</style>
