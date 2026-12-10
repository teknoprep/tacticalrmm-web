<template>
  <div>
    <div class="row items-center q-gutter-sm q-mb-xs">
      <q-btn dense flat icon="refresh" @click="load"
        ><q-tooltip>Refresh</q-tooltip></q-btn
      >
      <q-btn-toggle
        v-model="status"
        dense
        no-caps
        flat
        toggle-color="primary"
        :options="[
          { label: 'All', value: '' },
          { label: 'Errors', value: 'error' },
          { label: 'Warnings', value: 'warn' },
          { label: 'Running', value: 'running' },
          { label: 'Queued', value: 'pending' },
        ]"
        @update:model-value="load"
      />
    </div>
    <div style="overflow-x: auto">
      <q-table
        dense
        flat
        :rows="filteredRows"
        :columns="columns"
        row-key="id"
        class="bk-rows"
        @row-dblclick="(e, row) => rowDblClickTarget(e) && showLog(row)"
        :loading="loading"
        :pagination="{ rowsPerPage: 50 }"
        no-data-label="No backup runs recorded for this scope"
      >
        <template v-slot:body-cell-host="props">
          <q-td :props="props">
            <div class="text-weight-medium">{{ props.row.host }}</div>
            <div class="text-caption bk-muted">
              {{ props.row.client_name }} / {{ props.row.site_name }}
            </div>
          </q-td>
        </template>
        <template v-slot:body-cell-status="props">
          <q-td :props="props">
            <q-badge
              :color="runColor(props.row.status)"
              :label="props.row.status"
            />
            <q-badge
              v-if="props.row.trigger !== 'schedule'"
              outline
              color="grey"
              class="q-ml-xs"
              :label="props.row.trigger"
            />
          </q-td>
        </template>
        <template v-slot:body-cell-when="props">
          <q-td :props="props">
            <span :class="props.row.age_hours > stale ? 'text-orange' : ''">{{
              humanAge(props.row.age_hours)
            }}</span>
          </q-td>
        </template>
        <template v-slot:body-cell-changes="props">
          <q-td :props="props">
            <span
              :class="changesText(props.row.summary) === '—' ? 'bk-muted' : ''"
              >{{ changesText(props.row.summary) }}</span
            >
            <q-badge
              v-if="(props.row.warnings || []).length"
              color="orange-9"
              text-color="white"
              class="q-ml-xs cursor-pointer"
              :label="`${props.row.warnings.length} warning${props.row.warnings.length === 1 ? '' : 's'}`"
              @click="showLog(props.row)"
            >
              <q-tooltip>Open the run to read the warnings</q-tooltip>
            </q-badge>
            <q-badge
              v-if="(props.row.skipped || []).length"
              color="orange-9"
              text-color="white"
              class="q-ml-xs cursor-pointer"
              :label="`${props.row.skipped.length} skipped`"
              @click="showLog(props.row)"
            >
              <q-tooltip>Open the run to see the skipped paths</q-tooltip>
            </q-badge>
          </q-td>
        </template>
        <template v-slot:body-cell-duration="props">
          <q-td :props="props">
            <span
              :class="
                props.row.summary?.duration_seconds == null ? 'bk-muted' : ''
              "
              >{{ formatDuration(props.row.summary?.duration_seconds) }}</span
            >
          </q-td>
        </template>
        <template v-slot:body-cell-data="props">
          <q-td :props="props">
            {{ humanBytes(props.row.bytes_added) }}
            <span class="text-caption bk-muted"
              >of {{ humanBytes(props.row.total_bytes) }}</span
            >
            <div class="text-caption bk-muted" v-if="props.row.snapshots">
              {{ props.row.snapshots }} restore points
            </div>
          </q-td>
        </template>
        <template v-slot:body-cell-message="props">
          <q-td :props="props">
            <div
              class="text-caption ellipsis"
              style="max-width: 420px"
              :class="
                props.row.status === 'error' ? 'text-negative' : 'bk-muted'
              "
            >
              {{ props.row.message }}
            </div>
          </q-td>
        </template>
        <template v-slot:body-cell-actions="props">
          <q-td :props="props">
            <q-btn
              v-if="
                ['pending', 'dispatched', 'running'].includes(props.row.status)
              "
              dense
              flat
              size="sm"
              color="negative"
              icon="stop_circle"
              :loading="stopping === props.row.id"
              @click="cancelRun(props.row)"
            >
              <q-tooltip>Cancel this run</q-tooltip>
            </q-btn>
            <q-btn
              dense
              flat
              size="sm"
              icon="article"
              @click="showLog(props.row)"
            >
              <q-tooltip>Log</q-tooltip>
            </q-btn>
          </q-td>
        </template>
      </q-table>
    </div>
  </div>
</template>

<script>
import { cancelBackupRun, fetchBackupRuns } from "@/api/backup";
import {
  humanAge,
  humanBytes,
  formatDuration,
  changesText,
  runColor,
  rowDblClickTarget,
} from "@/components/backup/backupFormat";
import BackupLogDialog from "@/components/backup/BackupLogDialog.vue";

export default {
  name: "BackupRuns",
  props: {
    client: { type: [String, Number], default: null },
    site: { type: [String, Number], default: null },
    search: { type: String, default: "" },
    stale: { type: Number, default: 50 },
  },
  data() {
    return {
      loading: false,
      stopping: null,
      status: "",
      rows: [],
      columns: [
        {
          name: "host",
          label: "Host",
          field: "host",
          align: "left",
          sortable: true,
        },
        {
          name: "policy_name",
          label: "Job",
          field: "policy_name",
          align: "left",
          sortable: true,
        },
        {
          name: "status",
          label: "Status",
          field: "status",
          align: "left",
          sortable: true,
        },
        {
          name: "when",
          label: "When",
          field: "age_hours",
          align: "left",
          sortable: true,
        },
        {
          name: "data",
          label: "Added",
          field: "bytes_added",
          align: "left",
          sortable: true,
        },
        {
          name: "changes",
          label: "Changes",
          field: (r) => r.files_changed,
          align: "left",
        },
        {
          name: "duration",
          label: "Duration",
          field: "duration_seconds",
          align: "left",
          sortable: true,
        },
        {
          name: "backend_name",
          label: "Location",
          field: "backend_name",
          align: "left",
          sortable: true,
        },
        { name: "message", label: "Result", field: "message", align: "left" },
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
        [
          r.host,
          r.client_name,
          r.site_name,
          r.policy_name,
          r.status,
          r.backend_name,
          r.message,
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q)),
      );
    },
  },
  watch: {
    client() {
      this.load();
    },
    site() {
      this.load();
    },
  },
  mounted() {
    this.load();
  },
  methods: {
    rowDblClickTarget,
    humanAge,
    humanBytes,
    formatDuration,
    changesText,
    runColor,
    async load() {
      this.loading = true;
      const p = {};
      if (this.site) p.site = this.site;
      else if (this.client) p.client = this.client;
      if (this.status) p.status = this.status;
      try {
        this.rows = await fetchBackupRuns(p);
      } catch (e) {
        this.rows = [];
      } finally {
        this.loading = false;
      }
    },
    cancelRun(row) {
      this.$q
        .dialog({
          title: "Cancel backup run",
          message:
            "Stop this backup run? The agent stops restic and cleans up. Data already uploaded stays in the repository.",
          cancel: true,
          persistent: true,
          ok: { label: "Stop run", color: "negative", flat: true },
        })
        .onOk(async () => {
          this.stopping = row.id;
          try {
            const run = await cancelBackupRun(row.id);
            const i = this.rows.findIndex((r) => r.id === row.id);
            if (i >= 0) this.rows.splice(i, 1, { ...this.rows[i], ...run });
            this.$q.notify({
              type: "positive",
              message:
                run.status === "cancelled"
                  ? "Run cancelled"
                  : "Stop requested; the agent stops within about 15 seconds",
            });
          } catch (e) {
            this.$q.notify({
              type: "negative",
              message: e?.response?.data?.detail || "Could not cancel the run",
            });
            this.load();
          } finally {
            this.stopping = null;
          }
        });
    },
    showLog(row) {
      this.$q.dialog({
        component: BackupLogDialog,
        componentProps: { runId: row.id, title: row.host },
      });
    },
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
