<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card
      class="q-dialog-plugin"
      style="width: 95vw; max-width: 1600px; max-height: 85vh"
    >
      <q-bar>
        Backup log — {{ title }} (run {{ runId }})
        <span v-if="timeout" class="q-ml-md text-caption bk-muted"
          >Timeout: {{ timeout }}</span
        >
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section v-if="message" class="q-pb-none text-weight-medium">{{
        message
      }}</q-card-section>
      <q-card-section v-if="summary" class="q-pb-none">
        <BackupRunSummary :summary="summary" />
      </q-card-section>
      <q-card-section>
        <q-inner-loading :showing="loading" />
        <BackupLogView
          :fetcher="fetcher"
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
import { timeoutText } from "@/components/backup/backupFormat";
import { fetchBackupRunLog } from "@/api/backup";
import BackupLogView from "@/components/backup/BackupLogView.vue";
import BackupRunSummary from "@/components/backup/BackupRunSummary.vue";

export default {
  name: "BackupLogDialog",
  components: { BackupLogView, BackupRunSummary },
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
    // live log: the view polls this with the byte offset it already holds
    const fetcher = (offset) => fetchBackupRunLog(props.runId, offset);
    function onUpdate(d) {
      message.value = d.message;
      if ("timeout_minutes" in d)
        timeout.value = timeoutText(d.timeout_minutes);
      summary.value = d.summary && d.summary.files ? d.summary : null;
    }
    return {
      dialogRef,
      onDialogHide,
      fetcher,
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
