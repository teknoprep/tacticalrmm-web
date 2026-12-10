<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 640px; max-width: 95vw">
      <q-bar>
        Restore {{ kind === "image" ? "image" : "files" }} — {{ host }}
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section class="q-gutter-sm">
        <div class="text-caption bk-muted">
          Snapshot {{ snapshot.short_id }} ({{ snapshot.time }}) —
          {{ paths.length }} item(s):
          <code>{{ paths[0] }}</code>
        </div>
        <q-checkbox
          v-model="original"
          dense
          label="Restore to original location"
        />
        <div v-if="original" class="text-negative text-weight-medium">
          This overwrites files on the live machine
        </div>
        <q-input
          v-if="original"
          v-model="confirm"
          dense
          outlined
          :label="`Type the hostname (${host}) to confirm`"
        />
        <q-input
          v-else
          v-model="target"
          dense
          outlined
          :label="
            kind === 'image'
              ? 'Target file path on the host'
              : 'Alternate target path on the host'
          "
          :error="!!targetError"
          :error-message="targetError"
        />
      </q-card-section>
      <q-card-actions align="right">
        <q-btn flat no-caps label="Cancel" v-close-popup />
        <q-btn
          no-caps
          color="primary"
          label="Restore"
          :disable="!valid"
          :loading="saving"
          @click="submit"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, computed } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import { createBackupRestore } from "@/api/backup";

export default {
  name: "BackupRestoreForm",
  props: {
    backend: { type: [String, Number], required: true },
    agentId: { type: String, required: true },
    host: { type: String, required: true },
    snapshot: { type: Object, required: true },
    kind: { type: String, default: "files" },
    paths: { type: Array, default: () => [] },
  },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const $q = useQuasar();
    const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();
    const original = ref(false);
    const confirm = ref("");
    const saving = ref(false);
    const auto = Date.now().toString(36);
    const target = ref(
      props.kind === "image"
        ? `/var/tmp/rmm-restore/${auto}/image.img`
        : `/var/tmp/rmm-restore/${auto}`,
    );

    const targetError = computed(() => {
      if (original.value) return "";
      const t = target.value.trim();
      if (!t) return "Target path is required";
      if (props.kind === "image") {
        if (/^\/(dev|proc|sys)(\/|$)/.test(t))
          return "Block devices and /dev, /proc, /sys are not allowed";
        if (t.endsWith("/")) return "Image restore needs a file path";
      }
      return "";
    });
    const valid = computed(() => {
      if (!props.paths.length && props.kind !== "image") return false;
      if (original.value) return confirm.value === props.host;
      return !targetError.value;
    });

    async function submit() {
      saving.value = true;
      try {
        const r = await createBackupRestore({
          backend: props.backend,
          agent_id: props.agentId,
          snapshot_id: props.snapshot.id,
          snapshot_time: props.snapshot.time,
          kind: props.kind,
          paths: props.paths,
          target_path: original.value ? "" : target.value.trim(),
          overwrite: original.value,
          confirm: original.value ? confirm.value : "",
        });
        $q.notify({
          type: "positive",
          message: `Restore #${r.id} requested`,
        });
        onDialogOK(r);
      } catch (e) {
        /* interceptor notifies */
      } finally {
        saving.value = false;
      }
    }

    return {
      dialogRef,
      onDialogHide,
      original,
      confirm,
      target,
      targetError,
      valid,
      saving,
      submit,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
