<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 900px; max-width: 95vw">
      <q-bar>
        Restore log — #{{ restoreId }}
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section>
        <q-inner-loading :showing="loading" />
        <pre
          class="q-ma-none"
          style="
            white-space: pre-wrap;
            font-family: monospace;
            font-size: 12px;
            max-height: 65vh;
            overflow: auto;
          "
          >{{ log || (loading ? "" : "No log yet.") }}</pre
        >
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, onMounted } from "vue";
import { useDialogPluginComponent } from "quasar";
import { fetchBackupRestoreLog } from "@/api/backup";

export default {
  name: "BackupRestoreLogDialog",
  props: { restoreId: { type: Number, required: true } },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const { dialogRef, onDialogHide } = useDialogPluginComponent();
    const log = ref("");
    const loading = ref(true);
    onMounted(async () => {
      try {
        const d = await fetchBackupRestoreLog(props.restoreId);
        log.value = typeof d === "string" ? d : d.log || "";
      } finally {
        loading.value = false;
      }
    });
    return { dialogRef, onDialogHide, log, loading };
  },
};
</script>
