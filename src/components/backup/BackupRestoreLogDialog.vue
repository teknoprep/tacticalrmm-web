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
          :fetcher="fetcher"
          :empty="loading ? '' : 'No log yet.'"
          :filename="`restore-${restoreId}`"
          @loaded="loading = false"
        />
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref } from "vue";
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
    const loading = ref(true);
    // live log while the restore runs: the view polls with the byte offset it holds
    const fetcher = (offset) => fetchBackupRestoreLog(props.restoreId, offset);
    return { dialogRef, onDialogHide, fetcher, loading };
  },
};
</script>
