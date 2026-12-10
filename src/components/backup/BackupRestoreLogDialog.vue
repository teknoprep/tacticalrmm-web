<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card
      class="q-dialog-plugin"
      style="width: 95vw; max-width: 1600px; max-height: 85vh"
    >
      <q-bar>
        Restore log — #{{ restoreId }}
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section>
        <q-inner-loading :showing="loading" />
        <BackupLogView
          :text="log"
          :empty="loading ? '' : 'No log yet.'"
          :filename="`restore-${restoreId}`"
        />
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, onMounted } from "vue";
import { useDialogPluginComponent } from "quasar";
import { fetchBackupRestoreLog } from "@/api/backup";
import BackupLogView from "@/components/backup/BackupLogView.vue";

export default {
  name: "BackupRestoreLogDialog",
  components: { BackupLogView },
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
