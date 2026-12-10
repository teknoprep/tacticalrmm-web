<template>
  <div>
    <div class="row items-center q-gutter-sm q-mb-xs">
      <q-btn dense flat icon="refresh" @click="load"
        ><q-tooltip>Refresh</q-tooltip></q-btn
      >
      <q-space />
      <span class="text-caption bk-muted"
        >Restores requested from Backup Locations → Browse backups.</span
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
          </q-td>
        </template>
      </q-table>
    </div>
  </div>
</template>

<script>
import { fetchBackupRestores, cancelBackupRestore } from "@/api/backup";
import { humanBytes } from "@/components/backup/backupFormat";
import BackupRestoreLogDialog from "@/components/backup/BackupRestoreLogDialog.vue";

const ACTIVE = ["pending", "dispatched", "running"];
const COLORS = {
  pending: "grey-7",
  dispatched: "grey-7",
  running: "orange-9",
  ok: "positive",
  warn: "deep-orange-9",
  error: "negative",
  cancelled: "grey-7",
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
      rows: [],
      timer: null,
      columns: [
        col("status", "Status", { sortable: true }),
        col("host", "Host", { sortable: true }),
        col("snapshot", "Snapshot"),
        col("kind", "Kind"),
        col("paths", "Paths"),
        col("target_path", "Target"),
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
      if (this.rows.some((r) => ACTIVE.includes(r.status))) this.load(true);
    }, 5000);
  },
  beforeUnmount() {
    clearInterval(this.timer);
  },
  methods: {
    humanBytes,
    color: (s) => COLORS[s] || "grey-7",
    active: (s) => ACTIVE.includes(s),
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
          message: "Stop this restore? Files already written stay on the host.",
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
