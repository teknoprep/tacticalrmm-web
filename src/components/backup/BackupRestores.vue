<template>
  <div>
    <div class="row items-center q-gutter-sm q-mb-xs">
      <q-btn dense flat icon="refresh" @click="load"
        ><q-tooltip>Refresh</q-tooltip></q-btn
      >
      <q-btn
        dense
        no-caps
        color="primary"
        icon="add"
        label="New restore"
        :loading="starting"
        @click="newRestore"
      />
      <q-space />
      <span class="text-caption bk-muted"
        >Pick a location, host and snapshot to restore from.</span
      >
    </div>
    <div style="overflow-x: auto">
      <q-table
        dense
        flat
        class="bk-rows"
        :rows="filteredRows"
        :columns="columns"
        row-key="id"
        :loading="loading"
        :pagination="{ rowsPerPage: 50, sortBy: 'id', descending: true }"
        no-data-label="No restore jobs yet"
      >
        <template v-slot:body-cell-status="props">
          <q-td :props="props">
            <q-chip
              dense
              square
              :color="color(props.row.status)"
              text-color="white"
              >{{ props.row.status }}</q-chip
            >
            <q-tooltip v-if="props.row.message">{{
              props.row.message
            }}</q-tooltip>
          </q-td>
        </template>
        <template v-slot:body-cell-snapshot="props">
          <q-td :props="props"
            ><code>{{ (props.row.snapshot_id || "").slice(0, 8) }}</code>
            <span class="text-caption bk-muted">{{
              props.row.snapshot_time
            }}</span></q-td
          >
        </template>
        <template v-slot:body-cell-kind="props">
          <q-td :props="props">
            {{ kindLabel(props.row.kind) }}
            <span v-if="props.row.image_session" class="text-caption bk-muted">
              session #{{ props.row.image_session }}</span
            >
            <q-tooltip v-if="props.row.image_path"
              >Read from inside {{ props.row.image_path }} (read-only image,
              copied out on the Proxmox host)</q-tooltip
            >
          </q-td>
        </template>
        <template v-slot:body-cell-target="props">
          <q-td :props="props">
            <template v-if="props.row.target">
              {{ targetLabel(props.row.target) }}
              <q-chip
                v-if="targetChip(props.row.target)"
                dense
                square
                :color="color(props.row.target.status)"
                text-color="white"
                :label="props.row.target.status"
              />
              <a
                v-if="props.row.target.link"
                :href="props.row.target.link"
                target="_blank"
                rel="noopener"
                class="q-ml-xs"
                >open in AWS console</a
              >
              <q-tooltip v-if="props.row.target.error">{{
                props.row.target.error
              }}</q-tooltip>
            </template>
            <span v-else-if="props.row.target_path" class="text-caption">
              <code>{{ props.row.target_path }}</code>
            </span>
            <span v-else-if="props.row.overwrite" class="text-caption bk-muted"
              >original location</span
            >
          </q-td>
        </template>
        <template v-slot:body-cell-paths="props">
          <q-td :props="props">
            <code>{{ (props.row.paths || [])[0] || "(all)" }}</code>
            <span v-if="(props.row.paths || []).length > 1" class="bk-muted">
              +{{ props.row.paths.length - 1 }}</span
            >
          </q-td>
        </template>
        <template v-slot:body-cell-overwrite="props">
          <q-td :props="props">
            <q-chip
              v-if="props.row.overwrite"
              dense
              square
              color="negative"
              text-color="white"
              label="Overwrite"
            />
          </q-td>
        </template>
        <template v-slot:body-cell-bytes_restored="props">
          <q-td :props="props">{{ humanBytes(props.row.bytes_restored) }}</q-td>
        </template>
        <template v-slot:body-cell-actions="props">
          <q-td :props="props" class="bk-actions">
            <q-btn
              dense
              flat
              size="sm"
              icon="article"
              @click="showLog(props.row)"
              ><q-tooltip>Log</q-tooltip></q-btn
            >
            <q-btn
              v-if="active(props.row.status)"
              dense
              flat
              size="sm"
              icon="stop"
              color="negative"
              @click="cancel(props.row)"
              ><q-tooltip>Cancel</q-tooltip></q-btn
            >
            <q-btn
              v-if="props.row.target && props.row.target.can_destroy"
              dense
              flat
              size="sm"
              icon="delete_forever"
              color="negative"
              @click="destroy(props.row)"
              ><q-tooltip
                >Destroy the restored
                {{
                  props.row.target.kind === "aws" ? "AWS machine" : "VM"
                }}</q-tooltip
              ></q-btn
            >
          </q-td>
        </template>
      </q-table>
    </div>
  </div>
</template>

<script>
import {
  fetchBackupRestores,
  cancelBackupRestore,
  destroyBackupRestore,
  fetchBackupStorage,
  fetchBackupStorageHosts,
} from "@/api/backup";
import BackupBrowseDialog from "@/components/backup/BackupBrowseDialog.vue";
import { humanBytes } from "@/components/backup/backupFormat";
import BackupRestoreLogDialog from "@/components/backup/BackupRestoreLogDialog.vue";

const ACTIVE = ["extracting", "pending", "dispatched", "running"];
const KIND_LABELS = {
  files: "files",
  image: "image",
  imagefiles: "files from image",
  server: "whole server",
  systemstate: "system state",
};
const COLORS = {
  extracting: "blue-grey-6",
  pending: "grey-7",
  dispatched: "grey-7",
  running: "orange-9",
  ok: "positive",
  warn: "deep-orange-9",
  error: "negative",
  cancelled: "grey-7",
  destroying: "orange-9",
  destroyed: "grey-7",
};
const TARGET_LABELS = {
  "agent-original": "original agent",
  "agent-other": "another agent",
  proxmox: "Proxmox VM",
  aws: "AWS",
};
const col = (name, label, extra = {}) => ({
  name,
  label,
  field: name,
  align: "left",
  ...extra,
});

export default {
  name: "BackupRestores",
  props: {
    client: { type: [String, Number], default: null },
    search: { type: String, default: "" },
  },
  data() {
    return {
      loading: false,
      starting: false,
      rows: [],
      timer: null,
      columns: [
        col("status", "Status", { sortable: true }),
        col("host", "Host", { sortable: true }),
        col("snapshot", "Snapshot"),
        col("kind", "Kind"),
        col("paths", "Paths"),
        col("target", "Target"),
        col("overwrite", "Overwrite"),
        col("requested_by", "Requested by"),
        col("started_at", "Started", { sortable: true }),
        col("finished_at", "Finished", { sortable: true }),
        col("files_restored", "Files"),
        col("bytes_restored", "Bytes"),
        {
          name: "actions",
          label: "",
          field: "id",
          align: "right",
          style: "width: 96px; min-width: 96px",
          headerStyle: "width: 96px; min-width: 96px",
        },
      ],
    };
  },
  computed: {
    filteredRows() {
      const q = (this.search || "").trim().toLowerCase();
      if (!q) return this.rows;
      return this.rows.filter((r) =>
        [r.host, r.status, r.target_path, r.requested_by]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q)),
      );
    },
  },
  mounted() {
    this.load();
    this.timer = setInterval(() => {
      if (
        this.rows.some(
          (r) =>
            ACTIVE.includes(r.status) ||
            (r.target &&
              ["pending", "running", "destroying"].includes(r.target.status)),
        )
      )
        this.load(true);
    }, 5000);
  },
  beforeUnmount() {
    clearInterval(this.timer);
  },
  methods: {
    humanBytes,
    color: (s) => COLORS[s] || "grey-7",
    active: (s) => ACTIVE.includes(s),
    kindLabel: (k) => KIND_LABELS[k] || k,
    targetLabel(t) {
      const base = TARGET_LABELS[t.kind] || t.kind;
      if (t.kind === "proxmox")
        return `${base} ${t.vmid || ""} on ${t.host_name || "?"}`.replace(
          / +/g,
          " ",
        );
      if (t.kind === "aws")
        return `${base} ${(t.created_ids || {}).instance || ""}`.trim();
      if (t.kind === "agent-other") return `${base} ${t.target_agent_id}`;
      return base;
    },
    // the chip only says something for the machines that outlive the job (kept VM / instance, destroy in progress)
    targetChip: (t) => ["proxmox", "aws"].includes(t.kind),
    destroy(row) {
      const what =
        row.target.kind === "aws"
          ? "the AWS instance, its image, snapshots and volumes (everything tagged rmm-restore)"
          : `VM ${row.target.vmid}`;
      this.$q
        .dialog({
          title: "Destroy restored machine",
          message: `This permanently deletes ${what}. Type the host name (${row.host}) to confirm.`,
          prompt: { model: "", type: "text", isValid: (v) => v === row.host },
          cancel: true,
          ok: { label: "Destroy", color: "negative", flat: true },
        })
        .onOk(async (typed) => {
          try {
            await destroyBackupRestore(row.id, typed);
            this.load();
          } catch (e) {
            /* interceptor notifies */
          }
        });
    },
    async load(quiet = false) {
      if (quiet !== true) this.loading = true;
      try {
        this.rows = await fetchBackupRestores();
      } catch (e) {
        if (quiet !== true) this.rows = [];
      } finally {
        this.loading = false;
      }
    },
    async newRestore() {
      this.starting = true;
      const withHosts = [];
      try {
        const storages = (
          await fetchBackupStorage(this.client ? { client: this.client } : {})
        ).filter((s) => s.enabled);
        const counts = await Promise.all(
          storages.map((s) =>
            fetchBackupStorageHosts(s.id).then(
              (h) => h.length,
              () => 0,
            ),
          ),
        );
        storages.forEach((s, i) => {
          if (counts[i]) withHosts.push({ ...s, hostCount: counts[i] });
        });
      } catch (e) {
        /* interceptor notifies */
      } finally {
        this.starting = false;
      }
      if (!withHosts.length) {
        this.$q.dialog({
          title: "New restore",
          message: "No backups found yet",
        });
        return;
      }
      if (withHosts.length === 1) return this.openBrowse(withHosts[0]);
      this.$q
        .dialog({
          title: "New restore",
          message: "Restore from which backup location?",
          options: {
            type: "radio",
            model: withHosts[0].id,
            items: withHosts.map((s) => ({
              label: `${s.name} (${s.hostCount} host${s.hostCount === 1 ? "" : "s"})`,
              value: s.id,
            })),
          },
          cancel: true,
          persistent: true,
        })
        .onOk((id) => this.openBrowse(withHosts.find((s) => s.id === id)));
    },
    openBrowse(storage) {
      this.$q
        .dialog({
          component: BackupBrowseDialog,
          componentProps: {
            storageId: storage.id,
            storageName: storage.name,
            client: storage.client,
          },
        })
        .onDismiss(() => this.load());
    },
    showLog(row) {
      this.$q.dialog({
        component: BackupRestoreLogDialog,
        componentProps: { restoreId: row.id },
      });
    },
    cancel(row) {
      this.$q
        .dialog({
          title: "Cancel restore",
          message:
            row.kind === "server" &&
            ["proxmox", "aws"].includes(row.target_kind)
              ? "Stop this restore? The new VM / AWS resources are destroyed again."
              : "Stop this restore? Files already written stay on the host.",
          cancel: true,
          ok: { label: "Stop", color: "negative", flat: true },
        })
        .onOk(async () => {
          try {
            await cancelBackupRestore(row.id);
            this.load();
          } catch (e) {
            /* interceptor notifies */
          }
        });
    },
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
