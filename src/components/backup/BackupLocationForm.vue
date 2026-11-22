<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 640px; max-width: 90vw">
      <q-bar>
        {{
          location ? `Edit location — ${location.name}` : "Add backup location"
        }}
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-form @submit="submit">
        <q-card-section class="bk-form">
          <q-input
            outlined
            stack-label
            dense
            v-model="state.name"
            label="Name"
            hide-bottom-space
            :rules="[req]"
          />
          <q-select
            outlined
            stack-label
            dense
            v-model="state.client"
            :options="clientOptions"
            emit-value
            map-options
            label="Client"
            hint="Global locations can be used by every client's jobs (superusers only)"
          />
          <q-select
            outlined
            stack-label
            dense
            v-model="state.provider"
            :options="PROVIDERS"
            emit-value
            map-options
            label="Type"
          />

          <template v-if="state.provider === 's3'">
            <q-input
              outlined
              stack-label
              dense
              v-model="state.share"
              label="Bucket"
              hide-bottom-space
              :rules="[req]"
            />
            <q-input
              outlined
              stack-label
              dense
              v-model="state.path"
              label="Prefix (optional)"
            />
            <div class="row q-col-gutter-x-sm">
              <q-input
                class="col-4"
                outlined
                stack-label
                dense
                v-model="state.region"
                label="Region"
                placeholder="us-east-1"
              />
              <q-input
                class="col-8"
                outlined
                stack-label
                dense
                v-model="state.endpoint"
                label="Endpoint (non-AWS only)"
                placeholder="https://minio.example.com:9000"
              />
            </div>
            <q-input
              outlined
              stack-label
              dense
              v-model="state.username"
              label="Access key ID"
              autocomplete="off"
            />
          </template>

          <template
            v-else-if="['smb', 'nfs', 'ftp', 'sftp'].includes(state.provider)"
          >
            <div class="row q-col-gutter-x-sm">
              <q-input
                class="col-9"
                outlined
                stack-label
                dense
                v-model="state.host"
                label="Server (name or IP)"
                hide-bottom-space
                :rules="[req]"
              />
              <q-input
                class="col-3"
                outlined
                stack-label
                dense
                v-model.number="state.port"
                type="number"
                label="Port"
                :placeholder="defaultPort"
              />
            </div>
            <q-input
              outlined
              stack-label
              dense
              v-model="state.share"
              :label="shareLabel"
              hide-bottom-space
              :rules="
                state.provider === 'smb' || state.provider === 'nfs'
                  ? [req]
                  : []
              "
            />
            <q-input
              outlined
              stack-label
              dense
              v-model="state.path"
              label="Folder inside it (optional)"
              placeholder="backups"
            />
            <q-input
              v-if="state.provider !== 'nfs'"
              outlined
              stack-label
              dense
              v-model="state.username"
              :label="
                state.provider === 'smb'
                  ? 'User (DOMAIN\\user or user)'
                  : 'User'
              "
              autocomplete="off"
            />
            <div v-if="state.provider === 'nfs'" class="bk-note text-orange-9">
              NFS is for Linux hosts only (Windows needs the optional "Client
              for NFS"). Use an SMB location for Windows servers.
            </div>
          </template>

          <template v-else-if="state.provider === 'local'">
            <q-input
              outlined
              stack-label
              dense
              v-model="state.path"
              label="Path on the host"
              placeholder="/srv/backup or D:\Backup"
              hide-bottom-space
              :rules="[req]"
              hint="A second disk or a mounted share. Not off-site: pair with an off-site location."
            />
          </template>

          <q-input
            v-if="state.provider !== 'nfs' && state.provider !== 'local'"
            outlined
            stack-label
            dense
            v-model="state.secret"
            type="password"
            autocomplete="new-password"
            :label="secretLabel"
            :hint="
              location && location.has_secret
                ? 'Stored (encrypted). Leave blank to keep it.'
                : 'Stored encrypted; never shown again.'
            "
          />
          <q-checkbox
            v-if="location && location.has_secret"
            dense
            class="self-start"
            v-model="state.clear_secret"
            label="Remove the stored credential"
          />
          <q-toggle
            v-if="state.provider === 'ftp'"
            dense
            class="self-start"
            v-model="state.tls"
            label="Explicit TLS (FTPS) — leave on unless the server cannot do it"
          />

          <q-input
            outlined
            stack-label
            dense
            v-model.number="state.bandwidth_kbps"
            type="number"
            min="0"
            label="Upload limit, KiB/s (0 = unlimited)"
            hint="1250 KiB/s ≈ 10 Mbit/s. Protects the client's uplink during business hours."
          />
          <q-toggle
            dense
            class="self-start"
            v-model="state.enabled"
            label="Enabled"
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn dense flat label="Cancel" v-close-popup />
          <q-btn
            dense
            flat
            label="Save"
            color="primary"
            type="submit"
            :loading="saving"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, computed, onMounted } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import { saveBackupStorage } from "@/api/backup";
import { fetchClients } from "@/api/clients";
import { PROVIDERS } from "@/components/backup/backupFormat";

export default {
  name: "BackupLocationForm",
  props: {
    location: { type: Object, default: null },
    defaultClient: { type: Number, default: null },
  },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();
    const $q = useQuasar();
    const l = props.location || {};
    const state = ref({
      id: l.id,
      name: l.name || "",
      client: l.id ? l.client : props.defaultClient,
      provider: l.provider || "smb",
      host: l.host || "",
      port: l.port || null,
      share: l.share || "",
      path: l.path || "",
      region: l.region || "",
      endpoint: l.endpoint || "",
      username: l.username || "",
      tls: l.tls === undefined ? true : l.tls,
      bandwidth_kbps: l.bandwidth_kbps || 0,
      enabled: l.enabled === undefined ? true : l.enabled,
      secret: "",
      clear_secret: false,
    });
    const clients = ref([]);
    const saving = ref(false);

    const clientOptions = computed(() => [
      { label: "Global (all clients)", value: null },
      ...clients.value.map((c) => ({ label: c.name, value: c.id })),
    ]);
    const shareLabel = computed(
      () =>
        ({
          smb: "Share name",
          nfs: "Export path (e.g. /volume1/backup)",
          ftp: "Base directory (optional)",
          sftp: "Base directory (optional)",
        })[state.value.provider],
    );
    const secretLabel = computed(() =>
      state.value.provider === "s3" ? "Secret access key" : "Password",
    );
    const defaultPort = computed(
      () =>
        ({ smb: "445", nfs: "2049", ftp: "21", sftp: "22" })[
          state.value.provider
        ] || "",
    );

    onMounted(async () => {
      clients.value = (await fetchClients()) || [];
    });

    const req = (v) =>
      (v !== null && v !== undefined && String(v).trim().length > 0) ||
      "*Required";

    async function submit() {
      saving.value = true;
      const payload = { ...state.value };
      if (!payload.secret) delete payload.secret;
      if (!payload.port) payload.port = null;
      try {
        await saveBackupStorage(payload);
        $q.notify({ type: "positive", message: `${payload.name} saved` });
        onDialogOK();
      } catch (e) {
        /* interceptor notifies */
      } finally {
        saving.value = false;
      }
    }

    return {
      dialogRef,
      onDialogHide,
      state,
      clientOptions,
      shareLabel,
      secretLabel,
      defaultPort,
      saving,
      submit,
      req,
      PROVIDERS,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
