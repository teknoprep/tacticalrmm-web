<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 640px; max-width: 95vw">
      <q-bar>
        Restore {{ title }} — {{ host }}
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section class="q-gutter-sm">
        <div class="text-caption bk-muted">
          Snapshot {{ snapshot.short_id }} ({{ snapshot.time }}) —
          {{ paths.length }} item(s):
          <code>{{ paths[0] }}</code>
        </div>
        <template v-if="kind === 'imagefiles'">
          <div class="text-caption bk-muted">
            Read-only image <code>{{ imagePath }}</code> — the files are copied
            out of the mounted image on the Proxmox host, then restored to the
            target host below.
          </div>
          <q-select
            v-model="targetAgent"
            dense
            outlined
            :options="targetAgents"
            option-label="host"
            label="Restore to host (same client)"
            :loading="agentsLoading"
            @update:model-value="onTargetAgent"
          />
          <q-banner dense class="bg-orange-2 text-black">
            Files are restored into a new empty folder, never over the
            originals. They appear below the folder under a staging path
            (<code>…/rmm-extract/r&lt;id&gt;/&lt;partition&gt;/…</code>).
            <template v-if="ntfs">
              <b
                >NTFS (Windows) images carry data and timestamps only: no ACLs,
                owners or alternate data streams.</b
              >
            </template>
          </q-banner>
        </template>
        <q-checkbox
          v-if="kind !== 'imagefiles'"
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
              : kind === 'imagefiles'
                ? 'Target folder on the host'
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
import { createBackupRestore, fetchBackupHosts } from "@/api/backup";

export default {
  name: "BackupRestoreForm",
  props: {
    backend: { type: [String, Number], required: true },
    agentId: { type: String, required: true },
    host: { type: String, required: true },
    snapshot: { type: Object, required: true },
    kind: { type: String, default: "files" },
    paths: { type: Array, default: () => [] },
    // kind "imagefiles": files from inside an image of a snapshot (read-only image session on a Proxmox host)
    imageSession: { type: Number, default: null },
    imagePath: { type: String, default: "" },
    clientName: { type: String, default: "" },
    ntfs: { type: Boolean, default: false },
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

    const title = computed(() =>
      props.kind === "image"
        ? "image"
        : props.kind === "imagefiles"
          ? "files from an image"
          : "files",
    );
    const targetAgent = ref(null);
    const targetAgents = ref([]);
    const agentsLoading = ref(false);
    function onTargetAgent(a) {
      if (!a) return;
      const win = a.os === "windows";
      target.value = win
        ? `C:\\RMMRestore\\${auto}`
        : `/var/tmp/rmm-restore/${auto}`;
    }
    async function loadTargets() {
      if (props.kind !== "imagefiles") return;
      agentsLoading.value = true;
      try {
        const all = await fetchBackupHosts({});
        targetAgents.value = all.filter(
          (h) => !props.clientName || h.client_name === props.clientName,
        );
        targetAgent.value =
          targetAgents.value.find((h) => h.agent_id === props.agentId) ||
          targetAgents.value[0] ||
          null;
        onTargetAgent(targetAgent.value);
      } catch (e) {
        targetAgents.value = [];
      } finally {
        agentsLoading.value = false;
      }
    }
    loadTargets();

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
      if (props.kind === "imagefiles")
        return !!targetAgent.value && !targetError.value;
      if (original.value) return confirm.value === props.host;
      return !targetError.value;
    });

    async function submit() {
      saving.value = true;
      try {
        const r = await createBackupRestore({
          backend: props.backend,
          agent_id:
            props.kind === "imagefiles" && targetAgent.value
              ? targetAgent.value.agent_id
              : props.agentId,
          image_session: props.imageSession,
          image_path: props.imagePath,
          snapshot_id: props.snapshot.id,
          snapshot_time: props.snapshot.time,
          kind: props.kind,
          paths: props.paths,
          target_path: original.value ? "" : target.value.trim(),
          overwrite: props.kind === "imagefiles" ? false : original.value,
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
      title,
      targetAgent,
      targetAgents,
      agentsLoading,
      onTargetAgent,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
