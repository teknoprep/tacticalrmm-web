<template>
  <div>
    <div class="row q-col-gutter-md q-mb-md">
      <div class="col-12 col-md-3" v-for="c in cards" :key="c.label">
        <q-card flat bordered>
          <q-card-section class="q-py-sm">
            <div class="text-caption text-grey-7 text-uppercase">{{ c.label }}</div>
            <div class="text-h5" :class="c.cls">{{ c.value }}</div>
          </q-card-section>
        </q-card>
      </div>
    </div>

    <q-table
      dense
      flat
      :rows="filteredRows"
      :columns="columns"
      row-key="id"
      :loading="loading"
      :pagination="{ rowsPerPage: 25 }"
      no-data-label="No backup runs recorded yet — nothing has been scheduled for this scope"
    >
      <template v-slot:body-cell-host="props">
        <q-td :props="props">
          <div class="text-weight-medium">{{ props.row.host }}</div>
          <div class="text-caption text-grey-7" v-if="props.row.site_name">
            {{ props.row.site_name }}
          </div>
        </q-td>
      </template>

      <template v-slot:body-cell-client_name="props">
        <q-td :props="props">
          <div v-if="props.row.client_name">{{ props.row.client_name }}</div>
          <div v-else class="text-grey-7">all clients</div>
        </q-td>
      </template>

      <template v-slot:body-cell-status="props">
        <q-td :props="props">
          <q-badge :color="statusColor(props.row.status)" :label="props.row.status" />
        </q-td>
      </template>

      <template v-slot:body-cell-age="props">
        <q-td :props="props">
          <span v-if="props.row.age_hours === null" class="text-grey-7">never</span>
          <span v-else :class="props.row.age_hours > stale ? 'text-negative' : ''">
            {{ humanAge(props.row.age_hours) }}
          </span>
        </q-td>
      </template>

      <template v-slot:body-cell-bytes_added="props">
        <q-td :props="props">{{ humanBytes(props.row.bytes_added) }}</q-td>
      </template>

      <template v-slot:body-cell-backend_name="props">
        <q-td :props="props">
          <span v-if="props.row.backend_name">{{ props.row.backend_name }}</span>
          <span v-else class="text-grey-7">unassigned</span>
        </q-td>
      </template>

      <template v-slot:body-cell-message="props">
        <q-td :props="props">
          <span class="text-caption" :class="props.row.status === 'error' ? 'text-negative' : 'text-grey-8'">
            {{ props.row.message }}
          </span>
        </q-td>
      </template>
    </q-table>
  </div>
</template>

<script>
import { fetchBackupRuns, fetchBackupSummary } from "@/api/backup";

export default {
  name: "BackupTable",
  props: {
    client: { type: [String, Number], default: null },
    site: { type: [String, Number], default: null },
    search: { type: String, default: "" },
  },
  data() {
    return {
      loading: false,
      rows: [],
      summary: {
        hosts: 0,
        protected: 0,
        stale: 0,
        failing: 0,
        stale_after_hours: 50,
        policies: 0,
        backends: 0,
      },
      columns: [
        { name: "host", label: "Host", field: "host", align: "left", sortable: true },
        { name: "client_name", label: "Client", field: "client_name", align: "left", sortable: true },
        { name: "status", label: "Status", field: "status", align: "left", sortable: true },
        { name: "age", label: "Last run", field: "age_hours", align: "left", sortable: true },
        { name: "bytes_added", label: "Added", field: "bytes_added", align: "left", sortable: true },
        { name: "backend_name", label: "Destination", field: "backend_name", align: "left" },
        { name: "message", label: "Last result", field: "message", align: "left" },
      ],
    };
  },
  computed: {
    stale() {
      return this.summary.stale_after_hours || 50;
    },
    cards() {
      return [
        { label: "Hosts with history", value: this.summary.hosts, cls: "" },
        { label: "Protected", value: this.summary.protected, cls: "text-positive" },
        { label: "Stale", value: this.summary.stale, cls: this.summary.stale ? "text-warning" : "" },
        { label: "Failing", value: this.summary.failing, cls: this.summary.failing ? "text-negative" : "" },
      ];
    },
    filteredRows() {
      const q = (this.search || "").trim().toLowerCase();
      if (!q) return this.rows;
      return this.rows.filter((r) =>
        [r.host, r.client_name, r.status, r.backend_name, r.message]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q))
      );
    },
  },
  watch: {
    client() { this.load(); },
    site() { this.load(); },
  },
  mounted() {
    this.load();
  },
  methods: {
    params() {
      const p = {};
      if (this.site) p.site = this.site;
      else if (this.client) p.client = this.client;
      return p;
    },
    async load() {
      this.loading = true;
      try {
        const [runs, summary] = await Promise.all([
          fetchBackupRuns(this.params()),
          fetchBackupSummary(this.params()),
        ]);
        this.rows = runs;
        this.summary = summary;
      } catch (e) {
        this.rows = [];
      } finally {
        this.loading = false;
      }
    },
    statusColor(status) {
      return {
        ok: "positive",
        warn: "warning",
        error: "negative",
        running: "info",
        pending: "grey",
      }[status] || "grey";
    },
    humanBytes(n) {
      const v = Number(n) || 0;
      if (v < 1024) return `${v} B`;
      const units = ["KB", "MB", "GB", "TB"];
      let i = -1;
      let x = v;
      do { x /= 1024; i++; } while (x >= 1024 && i < units.length - 1);
      return `${x.toFixed(x >= 10 ? 0 : 1)} ${units[i]}`;
    },
    humanAge(h) {
      if (h === null || h === undefined) return "never";
      if (h < 1) return `${Math.round(h * 60)}m ago`;
      if (h < 48) return `${Math.round(h)}h ago`;
      return `${Math.round(h / 24)}d ago`;
    },
  },
};
</script>
