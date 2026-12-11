<template>
  <q-dialog
    ref="dialogRef"
    class="bk-wide-dialog"
    :maximized="$q.screen.lt.lg"
    @hide="onDialogHide"
  >
    <q-card class="bk-logcard column no-wrap">
      <q-bar style="flex: 0 0 auto">
        Backup log — {{ title }} (run {{ runId }})
        <span v-if="timeout" class="q-ml-md text-caption bk-muted"
          >Timeout: {{ timeout }}</span
        >
        <q-badge
          v-if="run.status"
          class="q-ml-md"
          :color="runColor(run.status)"
          text-color="white"
          :label="run.status"
        />
        <span
          v-if="liveLine && isActive"
          class="q-ml-md text-caption bk-muted ellipsis"
          :title="liveLine"
          >{{ liveLine }}</span
        >
        <q-space />
        <BackupStopButton :run="run" class="q-mr-sm" @stopped="onStopped" />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section
        v-if="message"
        class="q-pb-none text-weight-medium bk-logsec"
        >{{ message }}</q-card-section
      >
      <q-card-section v-if="summary" class="q-pb-none bk-logsec">
        <BackupRunSummary :summary="summary" />
      </q-card-section>
      <q-card-section class="column no-wrap bk-logsec bk-logsec--fill">
        <q-inner-loading :showing="loading" />
        <BackupLogView
          :fetcher="fetcher"
          :stream="stream"
          :empty="loading ? '' : 'No log was reported for this run.'"
          :filename="`backup-run-${runId}`"
          @update="onUpdate"
          @loaded="loading = false"
        />
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, computed } from "vue";
import { useThroughput } from "@/components/backup/backupThroughput";
import { useDialogPluginComponent } from "quasar";
import { timeoutText, runColor } from "@/components/backup/backupFormat";
import { fetchBackupRunLog, streamBackupRunLog } from "@/api/backup";
import BackupLogView from "@/components/backup/BackupLogView.vue";
import BackupStopButton from "@/components/backup/BackupStopButton.vue";
import BackupRunSummary from "@/components/backup/BackupRunSummary.vue";

export default {
  name: "BackupLogDialog",
  components: { BackupLogView, BackupRunSummary, BackupStopButton },
  props: {
    runId: { type: Number, required: true },
    title: { type: String, default: "" },
  },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const { dialogRef, onDialogHide } = useDialogPluginComponent();
    const message = ref("");
    const summary = ref(null);
    const loading = ref(true);
    const timeout = ref("");
    // what the Stop button needs: status follows the log view's updates (stream events or polls)
    const run = ref({ id: props.runId, status: "", cancel_requested: false });
    // live log: the view polls this with the byte offset it already holds
    const fetcher = (offset) => fetchBackupRunLog(props.runId, offset);
    // live log: server-sent events (the view falls back to the fetcher when the stream fails)
    const stream = (offset, handlers, signal) =>
      streamBackupRunLog(props.runId, offset, handlers, signal);
    // target · speed now · average · ETA in the header; ticks between the runner's samples
    const progress = ref(null);
    const { line: liveLine } = useThroughput(() => progress.value);
    const isActive = computed(() =>
      ["pending", "dispatched", "running"].includes(run.value.status),
    );
    function onUpdate(d) {
      if (d.progress) progress.value = d.progress;
      if ("message" in d) message.value = d.message;
      if ("timeout_minutes" in d)
        timeout.value = timeoutText(d.timeout_minutes);
      if ("summary" in d)
        summary.value = d.summary && d.summary.files ? d.summary : null;
      if (d.status) run.value = { ...run.value, status: d.status };
      if (d.progress && "cancel_requested" in d.progress)
        run.value = {
          ...run.value,
          cancel_requested: !!d.progress.cancel_requested,
        };
    }
    function onStopped(r) {
      if (r)
        run.value = {
          ...run.value,
          status: r.status,
          cancel_requested: !!r.cancel_requested,
        };
    }
    return {
      dialogRef,
      onDialogHide,
      fetcher,
      stream,
      run,
      runColor,
      onStopped,
      onUpdate,
      liveLine,
      isActive,
      message,
      summary,
      timeout,
      loading,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
<style lang="sass">
// The dialog is sized here, not inline: Quasar's `.q-dialog__inner--minimized > div`
// (max-width 560px) and `.q-dialog-plugin` would otherwise win and leave a narrow box.
.bk-logcard
  box-sizing: border-box
  // fill the viewport: no max-width cap, only the dialog's own 24px padding is left
  width: calc(100vw - 48px) !important
  max-width: none !important
  height: calc(100vh - 48px) !important
  max-height: calc(100vh - 48px) !important
  overflow: hidden
  border: 1px solid rgba(128, 128, 128, 0.35)
  .bk-logsec
    flex: 0 0 auto
    width: 100%
    max-width: none
    box-sizing: border-box
  .bk-logsec--fill
    flex: 1 1 auto
    min-height: 0
    padding: 8px 12px
  .bk-logview
    width: 100%
    max-width: none
    align-self: stretch
  .bk-logbody
    width: 100%
    box-sizing: border-box
    line-height: 1.5
    padding: 8px 12px
    background: rgba(128, 128, 128, 0.08)
    border: 1px solid rgba(128, 128, 128, 0.25)
    border-radius: 4px
// maximized (viewport < 1200px): the whole screen
.q-dialog__inner--maximized > .bk-logcard
  width: 100vw !important
  max-width: none !important
  height: 100vh !important
  max-height: 100vh !important
  border: 0
</style>
