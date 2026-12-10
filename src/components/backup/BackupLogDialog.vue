<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card
      class="q-dialog-plugin"
      style="width: 95vw; max-width: 1600px; max-height: 85vh"
    >
      <q-bar>
        Backup log — {{ title }} (run {{ runId }})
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
          :text="log"
          :empty="loading ? '' : 'No log was reported for this run.'"
          :filename="`backup-run-${runId}`"
        />
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, onMounted } from "vue";
import { useDialogPluginComponent } from "quasar";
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
    const log = ref("");
    const message = ref("");
    const summary = ref(null);
    const loading = ref(true);
    onMounted(async () => {
      try {
        const d = await fetchBackupRunLog(props.runId);
        log.value = d.log;
        message.value = d.message;
        summary.value = d.summary && d.summary.files ? d.summary : null;
      } finally {
        loading.value = false;
      }
    });
    return { dialogRef, onDialogHide, log, message, summary, loading };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
