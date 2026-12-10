<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card
      class="q-dialog-plugin column no-wrap"
      style="width: 95vw; max-width: 1600px; max-height: 85vh; overflow: auto"
    >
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
        <q-space />
        <BackupStopButton :run="run" class="q-mr-sm" @stopped="onStopped" />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section
        v-if="message"
        class="q-pb-none text-weight-medium"
        style="flex: 0 0 auto"
        >{{ message }}</q-card-section
      >
      <q-card-section v-if="summary" class="q-pb-none" style="flex: 0 0 auto">
        <BackupRunSummary :summary="summary" />
      </q-card-section>
      <q-card-section
        class="column no-wrap"
        style="flex: 1 1 auto; min-height: 0"
      >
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
import { ref } from "vue";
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
    function onUpdate(d) {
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
      message,
      summary,
      timeout,
      loading,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
