<template>
  <div>
    <div class="row items-center q-gutter-sm q-mb-xs">
      <q-btn dense flat no-caps icon="refresh" label="Refresh" @click="load" />
      <q-space />
      <span class="text-caption sec-muted">One report per finished run. Click one to read it.</span>
    </div>
    <q-table
      dense
      flat
      :rows="filteredRows"
      :columns="columns"
      row-key="id"
      :loading="loading"
      :pagination="{ rowsPerPage: 50, sortBy: 'created', descending: true }"
      no-data-label="No reports for this selection yet"
      class="cursor-pointer"
      @row-click="(e, row) => open(row)"
    >
      <template v-slot:body-cell-plan="props">
        <q-td :props="props">
          <span class="text-weight-medium">{{ props.row.plan_name || "(deleted plan)" }}</span>
          <div class="text-caption sec-muted">{{ props.row.client_name }} / {{ props.row.site_name }}</div>
        </q-td>
      </template>
      <template v-slot:body-cell-created="props">
        <q-td :props="props">{{ fmtDate(props.row.created) }}</q-td>
      </template>
      <template v-slot:body-cell-trigger="props">
        <q-td :props="props">{{ props.row.trigger || "—" }}</q-td>
      </template>
      <template v-slot:body-cell-counts="props">
        <q-td :props="props">
          <template v-for="sev in severities" :key="sev">
            <q-badge v-if="(props.row.counts || {})[sev]" :color="severityColor(sev)" class="q-mr-xs"
                     :label="`${props.row.counts[sev]} ${sev}`" />
          </template>
          <span v-if="!(props.row.counts || {}).total" class="sec-dim">none</span>
        </q-td>
      </template>
      <template v-slot:body-cell-diff="props">
        <q-td :props="props">
          <span class="text-negative">+{{ diffN(props.row, "new") }}</span> /
          <span class="text-positive">−{{ diffN(props.row, "fixed") }}</span> /
          <span class="text-orange-9">↺{{ diffN(props.row, "regressed") }}</span>
        </q-td>
      </template>
      <template v-slot:body-cell-ai="props">
        <q-td :props="props">
          <q-badge :color="aiColor(props.row.ai_status)" :label="aiLabel(props.row.ai_status)">
            <q-tooltip v-if="props.row.ai_model || props.row.ai_error">
              {{ props.row.ai_error || props.row.ai_model }}
            </q-tooltip>
          </q-badge>
        </q-td>
      </template>
    </q-table>

    <q-dialog v-model="detailOpen">
      <q-card class="sec-card" style="width: 900px; max-width: 96vw">
        <q-card-section class="row items-center q-py-sm">
          <div class="text-subtitle1 ellipsis">{{ detail.title || `Report #${detail.id}` }}</div>
          <q-space />
          <q-btn dense flat no-caps icon="download" label="Download .md" class="q-mr-xs" :loading="busy"
                 @click="download" />
          <q-btn dense flat no-caps icon="content_copy" label="Copy ticket text" class="q-mr-xs" :loading="busy"
                 @click="copyText" />
          <q-btn dense flat round icon="close" v-close-popup />
        </q-card-section>
        <q-separator />
        <q-card-section>
          <div class="text-caption sec-muted q-mb-xs">
            {{ detail.client_name }} / {{ detail.site_name }} · {{ fmtDate(detail.created) }} ·
            {{ aiLabel(detail.ai_status) }}<span v-if="detail.ai_model"> ({{ detail.ai_model }})</span>
          </div>
          <q-banner v-if="detail.ai_error" dense class="bg-orange-1 text-orange-10 q-mb-sm">
            {{ detail.ai_error }}
          </q-banner>
          <!-- plain text only: the report is never rendered as HTML -->
          <pre class="sec-pre text-caption q-pa-sm rounded-borders"
               style="white-space: pre-wrap; max-height: 60vh; overflow: auto; color: inherit;
                      border: 1px solid rgba(128, 128, 128, 0.45)">{{ detail.body_md }}</pre>
        </q-card-section>
      </q-card>
    </q-dialog>
  </div>
</template>

<script>
import { downloadReportMarkdown, fetchPlanRuns, fetchReport, fetchReports } from "@/api/security";
import { SEVERITIES, errMsg, fmtDate, scopeParams, severityColor } from "@/components/security/securityFormat";

export default {
  name: "SecurityReports",
  props: {
    client: { type: [String, Number], default: null },
    site: { type: [String, Number], default: null },
    search: { type: String, default: "" },
  },
  data() {
    return {
      loading: false,
      busy: false,
      rows: [],
      detailOpen: false,
      detail: {},
      severities: SEVERITIES,
      columns: [
        { name: "created", label: "Date", field: "created", align: "left", sortable: true },
        { name: "plan", label: "Plan", field: "plan_name", align: "left", sortable: true },
        { name: "trigger", label: "Trigger", field: "trigger", align: "left", sortable: true },
        { name: "counts", label: "Findings", field: (r) => (r.counts || {}).total || 0, align: "left", sortable: true },
        { name: "diff", label: "New / fixed / regressed", field: (r) => this.diffN(r, "new"), align: "left" },
        { name: "ai", label: "Summary", field: "ai_status", align: "left", sortable: true },
      ],
    };
  },
  computed: {
    filteredRows() {
      const q = (this.search || "").toLowerCase().trim();
      if (!q) return this.rows;
      return this.rows.filter((r) =>
        [r.title, r.plan_name, r.client_name, r.site_name].join(" ").toLowerCase().includes(q)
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
  activated() {
    this.load();
  },
  methods: {
    fmtDate,
    severityColor,
    diffN(r, key) {
      const v = (r.diff || {})[key];
      return Array.isArray(v) ? v.length : v || 0;
    },
    aiLabel(s) {
      return s === "ai" ? "AI" : s === "ai_failed" ? "deterministic (AI failed)" : "deterministic";
    },
    aiColor(s) {
      return s === "ai" ? "deep-purple-7" : s === "ai_failed" ? "orange-8" : "teal-7";
    },
    async load() {
      this.loading = true;
      try {
        const params = scopeParams(this.client, this.site);
        const [reports, runs] = await Promise.all([
          fetchReports(params),
          fetchPlanRuns(params).catch(() => ({ runs: [] })),
        ]);
        const trig = Object.fromEntries((runs.runs || []).map((r) => [r.id, r.trigger]));
        this.rows = (reports.reports || []).map((r) => ({ ...r, trigger: r.trigger || trig[r.run_id] || "" }));
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      } finally {
        this.loading = false;
      }
    },
    async open(row) {
      try {
        this.detail = { ...row, ...(await fetchReport(row.id)).report };
        this.detailOpen = true;
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      }
    },
    async download() {
      this.busy = true;
      try {
        await downloadReportMarkdown(this.detail.id);
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      } finally {
        this.busy = false;
      }
    },
    async copyText() {
      try {
        await navigator.clipboard.writeText(this.detail.body_text || "");
        this.$q.notify({ type: "positive", message: "Ticket text copied" });
      } catch (e) {
        this.$q.notify({ type: "negative", message: "Could not copy — clipboard not available" });
      }
    },
  },
};
</script>
