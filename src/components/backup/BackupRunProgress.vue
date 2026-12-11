<template>
  <div v-if="active" class="bk-runprogress">
    <div class="text-caption text-weight-medium ellipsis">
      {{ view.action || waitingText }}
      <span v-if="pct != null" class="bk-muted">{{ pct }}%</span>
    </div>
    <div v-if="line" class="text-caption bk-muted ellipsis" :title="line">
      {{ line }}
    </div>
    <q-linear-progress
      v-if="pct != null"
      :value="pct / 100"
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
import { useThroughput } from "@/components/backup/backupThroughput";
import { ACTIVE_STATUSES } from "@/api/backup";
import { progressView, secondsAgoText } from "@/components/backup/backupFormat";

export default {
  name: "BackupRunProgress",
  props: { run: { type: Object, required: true } },
  setup(props) {
    const active = computed(() => ACTIVE_STATUSES.includes(props.run.status));
    const view = computed(() => progressView(props.run) || {});
    const now = ref(Date.now());
    const seenAt = ref(Date.now());
    let ticker = null;
    // target, speed now, average and ETA: from the runner's samples, moving between them (backupThroughput.js)
    const { tp, line } = useThroughput(() => props.run);
    const pct = computed(() => (tp.value ? tp.value.pct : view.value.pct));
    watch(
      () => [props.run.log_age_seconds, props.run.last_activity],
      () => {
        seenAt.value = Date.now();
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
    const waitingText = computed(() =>
      props.run.status === "pending" ? "Queued" : "Starting…",
    );
    onMounted(() => {
      ticker = setInterval(() => (now.value = Date.now()), 1000);
    });
    onBeforeUnmount(() => ticker && clearInterval(ticker));
    return { active, view, pct, line, ageText, waitingText };
  },
};
</script>

<style lang="sass">
.bk-runprogress
  min-width: 190px
  max-width: 280px
</style>
