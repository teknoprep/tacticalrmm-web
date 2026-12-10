<template>
  <q-btn
    v-if="active"
    :dense="dense"
    :size="size"
    unelevated
    no-caps
    color="negative"
    text-color="white"
    icon="stop_circle"
    :label="stopping ? 'Stopping…' : 'Stop'"
    :loading="busy"
    :disable="busy || stopping"
    @click.stop="confirm"
  >
    <q-tooltip>{{
      stopping
        ? "Stop requested; the agent stops restic within about 10 seconds"
        : "Stop this backup"
    }}</q-tooltip>
  </q-btn>
</template>

<script>
import { ref, computed } from "vue";
import { useQuasar } from "quasar";
import { cancelBackupRun, ACTIVE_STATUSES } from "@/api/backup";

export default {
  name: "BackupStopButton",
  props: {
    // a run row: { id, status, cancel_requested }
    run: { type: Object, required: true },
    dense: { type: Boolean, default: true },
    size: { type: String, default: "sm" },
  },
  // stopped: the API's answer (the run with cancel_requested / status cancelled)
  emits: ["stopped"],
  setup(props, { emit }) {
    const $q = useQuasar();
    const busy = ref(false);
    const active = computed(() => ACTIVE_STATUSES.includes(props.run?.status));
    const stopping = computed(
      () => !!props.run?.cancel_requested && props.run?.status !== "pending",
    );

    function confirm() {
      $q.dialog({
        title: "Stop running backup?",
        message:
          "Stop running backup? The current snapshot is discarded; the repository is left consistent. Type STOP to confirm.",
        prompt: {
          model: "",
          type: "text",
          label: "Type STOP",
          isValid: (v) => String(v).trim().toUpperCase() === "STOP",
        },
        cancel: { label: "Keep running", flat: true },
        persistent: true,
        ok: { label: "Stop backup", color: "negative", flat: true },
      }).onOk(async () => {
        busy.value = true;
        try {
          const run = await cancelBackupRun(props.run.id);
          emit("stopped", run);
          $q.notify({
            type: "positive",
            message:
              run.status === "cancelled"
                ? "Run cancelled"
                : "Stop requested; the agent stops within about 10 seconds",
          });
        } catch (e) {
          const code = e?.response?.status;
          $q.notify({
            type: code === 409 ? "warning" : "negative",
            message: e?.response?.data?.detail || "Could not stop the run",
          });
          // 409: it already finished; let the owner of the row refresh it
          emit("stopped", null);
        } finally {
          busy.value = false;
        }
      });
    }
    return { busy, active, stopping, confirm };
  },
};
</script>
