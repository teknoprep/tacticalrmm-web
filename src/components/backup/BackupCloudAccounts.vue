<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 900px; max-width: 95vw">
      <q-bar>
        Whole-server restore — cloud accounts
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section class="q-pb-none text-caption bk-muted">
        An AWS account lets a restore create an EC2 instance. Only superusers
        can see or change these. The keys are stored encrypted, are never shown
        again, and are used by the RMM server alone: they are never sent to an
        agent, to a helper machine or to a restored server. Give the key only
        the permissions a restore needs (EC2, EBS snapshots, AMIs, and S3 for
        Windows imports).
      </q-card-section>
      <q-card-section style="max-height: 70vh; overflow: auto">
        <div class="row items-center q-gutter-sm q-mb-xs">
          <q-btn dense flat icon="refresh" @click="load"
            ><q-tooltip>Refresh</q-tooltip></q-btn
          >
          <q-btn
            dense
            flat
            no-caps
            color="primary"
            icon="add"
            label="Add account"
            @click="edit(null)"
          />
        </div>
        <q-table
          dense
          flat
          :rows="rows"
          :columns="columns"
          row-key="id"
          :loading="loading"
          :pagination="{ rowsPerPage: 0 }"
          hide-bottom
          no-data-label="No cloud accounts yet"
          @row-dblclick="(e, row) => edit(row)"
        >
          <template v-slot:body-cell-has_keys="props">
            <q-td :props="props">
              <q-chip
                dense
                square
                :color="props.row.has_keys ? 'positive' : 'orange-9'"
                text-color="white"
                :label="props.row.has_keys ? 'keys stored' : 'no keys'"
              />
            </q-td>
          </template>
          <template v-slot:body-cell-enabled="props">
            <q-td :props="props">
              <q-chip
                dense
                square
                :color="props.row.enabled ? 'positive' : 'grey-7'"
                text-color="white"
                :label="props.row.enabled ? 'on' : 'off'"
              />
            </q-td>
          </template>
          <template v-slot:body-cell-actions="props">
            <q-td :props="props" class="bk-actions">
              <q-btn
                dense
                flat
                size="sm"
                icon="edit"
                @click="edit(props.row)"
              />
              <q-btn
                dense
                flat
                size="sm"
                icon="delete"
                color="negative"
                @click="remove(props.row)"
              />
            </q-td>
          </template>
        </q-table>
      </q-card-section>
    </q-card>

    <q-dialog v-model="open" persistent>
      <q-card style="width: 560px; max-width: 95vw">
        <q-bar>
          {{ form.id ? "Edit" : "Add" }} AWS account<q-space /><q-btn
            dense
            flat
            icon="close"
            v-close-popup
          />
        </q-bar>
        <q-form @submit.prevent="save">
          <q-card-section class="bk-form">
            <q-input
              outlined
              stack-label
              dense
              v-model="form.name"
              label="Name"
              hide-bottom-space
              :rules="[req]"
            />
            <q-input
              outlined
              stack-label
              dense
              v-model="form.region"
              label="Region"
              hint="e.g. us-east-1"
              hide-bottom-space
              :rules="[req]"
            />
            <q-input
              outlined
              stack-label
              dense
              v-model="form.access_key"
              label="Access key ID"
              autocomplete="off"
              :hint="
                form.id && form.has_keys
                  ? 'Leave blank to keep the stored key'
                  : ''
              "
              :rules="[keyReq]"
            />
            <q-input
              outlined
              stack-label
              dense
              type="password"
              v-model="form.secret_key"
              label="Secret access key"
              autocomplete="new-password"
              :hint="
                form.id && form.has_keys
                  ? 'Leave blank to keep the stored key'
                  : 'Write-only: it cannot be read back'
              "
              :rules="[keyReq]"
            />
            <q-input
              outlined
              stack-label
              dense
              v-model="form.assume_role_arn"
              label="Role to assume (optional)"
              hint="arn:aws:iam::123456789012:role/rmm-restore"
            />
            <q-toggle v-model="form.enabled" label="Enabled" />
          </q-card-section>
          <q-card-actions align="right">
            <q-btn flat no-caps label="Cancel" v-close-popup />
            <q-btn
              no-caps
              color="primary"
              label="Save"
              type="submit"
              :loading="saving"
            />
          </q-card-actions>
        </q-form>
      </q-card>
    </q-dialog>
  </q-dialog>
</template>

<script>
import { ref, onMounted } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import {
  fetchCloudAccounts,
  saveCloudAccount,
  deleteCloudAccount,
} from "@/api/backup";

const col = (name, label, extra = {}) => ({
  name,
  label,
  field: name,
  align: "left",
  ...extra,
});

export default {
  name: "BackupCloudAccounts",
  emits: [...useDialogPluginComponent.emits],
  setup() {
    const { dialogRef, onDialogHide } = useDialogPluginComponent();
    const $q = useQuasar();
    const rows = ref([]);
    const loading = ref(false);
    const saving = ref(false);
    const open = ref(false);
    const form = ref({});
    const columns = [
      col("name", "Name", { sortable: true }),
      col("provider", "Provider"),
      col("region", "Region"),
      col("has_keys", "Keys"),
      col("enabled", "Enabled"),
      col("assume_role_arn", "Role"),
      { name: "actions", label: "", field: "id", align: "right" },
    ];

    async function load() {
      loading.value = true;
      try {
        rows.value = await fetchCloudAccounts();
      } catch (e) {
        rows.value = [];
      } finally {
        loading.value = false;
      }
    }
    function edit(row) {
      form.value = row
        ? { ...row, access_key: "", secret_key: "" }
        : {
            name: "",
            provider: "aws",
            region: "us-east-1",
            access_key: "",
            secret_key: "",
            assume_role_arn: "",
            enabled: true,
          };
      open.value = true;
    }
    const req = (v) => !!String(v || "").trim() || "Required";
    // keys are required for a new account, optional when editing one that has them
    const keyReq = (v) =>
      (form.value.id && form.value.has_keys) ||
      !!String(v || "").trim() ||
      "Required";
    async function save() {
      saving.value = true;
      try {
        const payload = { ...form.value };
        delete payload.has_keys;
        delete payload.instance_types;
        await saveCloudAccount(payload);
        open.value = false;
        $q.notify({ type: "positive", message: "Account saved" });
        load();
      } catch (e) {
        /* interceptor notifies */
      } finally {
        saving.value = false;
      }
    }
    function remove(row) {
      $q.dialog({
        title: "Delete account",
        message: `Delete "${row.name}"? Its stored keys are erased.`,
        cancel: true,
        ok: { label: "Delete", color: "negative", flat: true },
      }).onOk(async () => {
        try {
          await deleteCloudAccount(row.id);
          load();
        } catch (e) {
          /* interceptor notifies */
        }
      });
    }
    onMounted(load);
    return {
      dialogRef,
      onDialogHide,
      rows,
      columns,
      loading,
      saving,
      open,
      form,
      load,
      edit,
      save,
      remove,
      req,
      keyReq,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
