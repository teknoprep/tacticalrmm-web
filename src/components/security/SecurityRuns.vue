<template>
  <div>
    <div class="row items-center q-gutter-sm q-mb-xs">
      <q-btn dense flat no-caps icon="refresh" label="Refresh" @click="load" />
      <q-toggle v-model="auto" dense label="Auto-refresh" />
      <q-spinner v-if="polling" size="16px" color="primary" />
      <q-space />
      <span class="text-caption sec-muted">Every scan that ran, newest first. Click one for its log and findings.</span>
    </div>
    <q-table
      dense
      flat
      :rows="filteredRows"
      :columns="columns"
      row-key="id"
      :loading="loading"
      :pagination="{ rowsPerPage: 50, sortBy: 'id', descending: true }"
      no-data-label="No scans have run for this selection"
      class="cursor-pointer"
      @row-dblclick="(e, row) => open(row)"
      @row-click="(e, row) => open(row)"
    >
      <template v-slot:body-cell-plan="props">
        <q-td :props="props">
          <span class="text-weight-medium">{{ props.row.plan_name || "(deleted plan)" }}</span>
          <div class="text-caption sec-muted">{{ props.row.client_name }} / {{ props.row.site_name }}</div>
        </q-td>
      </template>
      <template v-slot:body-cell-kind="props">
        <q-td :props="props">
          <q-badge :color="props.row.kind === 'ai' ? 'deep-purple-7' : 'teal-7'"
                   :label="props.row.kind === 'ai' ? 'AI' : props.row.profile" />
        </q-td>
      </template>
      <template v-slot:body-cell-trigger="props">
        <q-td :props="props">
          <q-badge :color="props.row.trigger === 'schedule' ? 'indigo-6' : 'blue-grey-5'"
                   :label="props.row.trigger === 'schedule' ? 'scheduled' : 'manual'" />
        </q-td>
      </template>
      <template v-slot:body-cell-state="props">
        <q-td :props="props">
          <q-badge :color="stateColor(props.row.state)" :label="props.row.state" />
          <div v-if="props.row.error" class="text-caption text-negative ellipsis" style="max-width: 280px">
            {{ props.row.error }}
          </div>
        </q-td>
      </template>
      <template v-slot:body-cell-started="props">
        <q-td :props="props">{{ fmtDate(props.row.started) }}</q-td>
      </template>
      <template v-slot:body-cell-findings="props">
        <q-td :props="props">
          <template v-for="sev in severities" :key="sev">
            <q-badge v-if="(props.row.summary || {})[sev]" :color="severityColor(sev)" class="q-mr-xs"
                     :label="`${props.row.summary[sev]} ${sev}`" />
          </template>
          <span v-if="props.row.kind === 'ai' && (props.row.summary || {}).model" class="text-caption sec-muted">
            {{ props.row.summary.ai }} via {{ props.row.summary.model }}
          </span>
        </q-td>
      </template>
    </q-table>

    <q-dialog v-model="detailOpen">
      <q-card class="sec-card" style="width: 900px; max-width: 96vw">
        <q-card-section class="row items-center q-py-sm">
          <div class="text-subtitle1">Run #{{ detail.id }} · {{ detail.plan_name }} · {{ detail.kind === "ai" ? "AI" : detail.profile }}</div>
          <q-space />
          <q-badge :color="stateColor(detail.state)" :label="detail.state" class="q-mr-sm" />
          <q-btn dense flat icon="refresh" @click="open(detail)"><q-tooltip>Refresh this run</q-tooltip></q-btn>
          <q-btn dense flat round icon="close" v-close-popup />
        </q-card-section>
        <q-separator />
        <q-card-section>
          <template v-if="hasLongTargets">
            <div class="text-caption sec-muted">Targets</div>
            <div class="row items-center no-wrap q-gutter-sm">
              <div class="text-body2">{{ targetsSummary }}</div>
              <q-btn
                flat
                dense
                size="sm"
                no-caps
                color="primary"
                :icon="targetsOpen ? 'expand_less' : 'expand_more'"
                :label="targetsOpen ? 'Collapse targets' : `Show target list (${(detail.targets || []).length})`"
                @click="targetsOpen = !targetsOpen"
              />
            </div>
            <pre v-if="targetsOpen" class="sec-pre text-caption q-pa-sm rounded-borders"
                 style="white-space: pre-wrap; color: inherit; border: 1px solid rgba(128, 128, 128, 0.45); overflow-wrap: anywhere; max-height: 220px; overflow: auto">{{ targetsFull }}</pre>
          </template>
          <div v-else class="text-caption sec-muted">Targets: <span class="text-mono">{{ (detail.targets || []).join(", ") }}</span></div>
          <q-banner v-if="detail.error" dense class="bg-red-1 text-negative q-my-sm">{{ detail.error }}</q-banner>
          <template v-if="logText">
            <div class="text-caption sec-muted q-mt-sm">Log</div>
            <div class="text-caption sec-muted">{{ logSummaryLine }}</div>
            <pre v-if="logKeyLines.length" class="sec-pre text-caption q-pa-sm rounded-borders"
                 style="white-space: pre-wrap; color: inherit; border: 1px solid rgba(128, 128, 128, 0.45); overflow-wrap: anywhere">{{ logKeyLines.join("\n") }}</pre>
            <template v-if="logIsLong">
              <q-btn
                flat
                dense
                size="sm"
                no-caps
                color="primary"
                :icon="logOpen ? 'expand_less' : 'expand_more'"
                :label="logOpen ? 'Collapse log' : `Show full log (${logLineCount} lines)`"
                @click="logOpen = !logOpen"
              />
              <pre v-if="logOpen" class="sec-pre text-caption q-pa-sm rounded-borders"
                   style="white-space: pre-wrap; color: inherit; border: 1px solid rgba(128, 128, 128, 0.45); overflow-wrap: anywhere; max-height: 220px; overflow: auto">{{ logText }}</pre>
            </template>
            <pre v-else-if="!logKeyLines.length" class="sec-pre text-caption q-pa-sm rounded-borders"
                 style="white-space: pre-wrap; color: inherit; border: 1px solid rgba(128, 128, 128, 0.45); overflow-wrap: anywhere; max-height: 220px; overflow: auto">{{ logText }}</pre>
          </template>
          <div class="row items-center no-wrap q-gutter-sm q-mt-sm">
            <div class="text-caption sec-muted">Findings ({{ findingsCount }})</div>
            <q-btn
              v-if="findingsCount > 8"
              flat
              dense
              size="sm"
              no-caps
              color="primary"
              :icon="findingsOpen ? 'expand_less' : 'expand_more'"
              :label="findingsOpen ? 'Hide findings' : `Show findings (${findingsCount})`"
              @click="findingsOpen = !findingsOpen"
            />
          </div>
          <q-table v-if="findingsCount <= 8 || findingsOpen" dense flat :rows="detail.findings || []" :columns="findingColumns" row-key="id"
                   :pagination="{ rowsPerPage: 0, sortBy: 'sev', descending: false }" :rows-per-page-options="[0]"
                   no-data-label="No findings in this run">
            <template v-slot:body-cell-sev="props">
              <q-td :props="props"><q-badge :color="severityColor(props.row.severity)" :label="props.row.severity" /></q-td>
            </template>
          </q-table>
        </q-card-section>
      </q-card>
    </q-dialog>
  </div>
</template>

<script>
import { fetchRun, fetchRuns } from "@/api/security";
import { SEVERITIES, errMsg, fmtDate, scopeParams, severityColor, stateColor } from "@/components/security/securityFormat";

const NOISE = /^(Nmap scan report for |Host is up|Skipping host)/;

export default {
  name: "SecurityRuns",
  props: {
    client: { type: [String, Number], default: null },
    site: { type: [String, Number], default: null },
    search: { type: String, default: "" },
  },
  data() {
    return {
      loading: false,
      auto: localStorage.getItem("securityRunsAuto") !== "off",
      polling: false,
      timer: null,
      rows: [],
      detailOpen: false,
      detail: {},
      targetsOpen: false,
      logOpen: false,
      findingsOpen: true,
      severities: SEVERITIES,
      columns: [
        { name: "id", label: "#", field: "id", align: "left", sortable: true },
        { name: "plan", label: "Plan", field: "plan_name", align: "left", sortable: true },
        { name: "kind", label: "Scan", field: "kind", align: "left", sortable: true },
        { name: "state", label: "State", field: "state", align: "left", sortable: true },
        { name: "started", label: "Started", field: "started", align: "left", sortable: true },
        { name: "findings", label: "Findings", field: (r) => (r.summary || {}).total || 0, align: "left", sortable: true },
        { name: "trigger", label: "Trigger", field: "trigger", align: "left", sortable: true },
        { name: "by", label: "By", field: "requested_by", align: "left", sortable: true },
      ],
      findingColumns: [
        { name: "sev", label: "Severity", field: (r) => SEVERITIES.indexOf(r.severity), align: "left", sortable: true },
        { name: "endpoint", label: "Endpoint", field: (r) => `${r.host}:${r.port || ""}`, align: "left" },
        { name: "name", label: "Finding", field: "name", align: "left", sortable: true },
        { name: "status", label: "Status", field: "status", align: "left", sortable: true },
      ],
    };
  },
  computed: {
    targetsList() {
      return this.detail.targets || [];
    },
    hasLongTargets() {
      return this.targetsList.length > 6;
    },
    targetsSummary() {
      const t = this.targetsList;
      return `${t.length} targets (${t.slice(0, 4).join(", ")}, …)`;
    },
    targetsFull() {
      return this.targetsList.join(", ");
    },
    logText() {
      return this.detail.log || "";
    },
    logLines() {
      return this.logText ? this.logText.split("\n") : [];
    },
    logLineCount() {
      return this.logLines.length;
    },
    logChars() {
      return this.logText.length;
    },
    logIsLong() {
      return (
        this.logLineCount > 15 || this.logChars > 1200 || this.logLines.some((l) => l.length > 500)
      );
    },
    logNoiseCount() {
      return this.logLines.filter((l) => NOISE.test(l)).length;
    },
    logKeyLines() {
      const prog = Array.isArray(this.detail.progress)
        ? this.detail.progress.map((l) => String(l).trim()).filter(Boolean)
        : [];
      const keepAll = this.logLines
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("targets:") && !NOISE.test(l) && l.length <= 500);
      const keep = [...prog, ...keepAll.filter((l) => !prog.includes(l))];
      if (keep.length <= 30) return keep;
      return [...keep.slice(0, 30), `… ${keep.length - 30} more lines`];
    },
    logSummaryLine() {
      let t = `${this.logLineCount} lines · ${this.logChars.toLocaleString()} characters`;
      if (this.logNoiseCount > 0) t += ` · ${this.logNoiseCount} raw nmap lines`;
      return t;
    },
    findingsCount() {
      return (this.detail.findings || []).length || (this.detail.summary || {}).total || 0;
    },
    filteredRows() {
      const q = (this.search || "").toLowerCase().trim();
      if (!q) return this.rows;
      return this.rows.filter((r) =>
        [r.plan_name, r.client_name, r.site_name, r.kind, r.profile, ...(r.targets || [])]
          .join(" ")
          .toLowerCase()
          .includes(q)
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
    auto(v) {
      localStorage.setItem("securityRunsAuto", v ? "on" : "off");
      if (v) this.ensureTimer();
      else this.stopTimer();
    },
  },
  mounted() {
    this.load();
  },
  activated() {
    this.load();
  },
  deactivated() {
    this.stopTimer();
  },
  beforeUnmount() {
    this.stopTimer();
  },
  methods: {
    fmtDate,
    severityColor,
    stateColor,
    async load(quiet = false) {
      if (!quiet) this.loading = true;
      try {
        this.rows = (await fetchRuns(scopeParams(this.client, this.site))).runs;
        this.ensureTimer();
      } catch (e) {
        if (!quiet) this.$q.notify({ type: "negative", message: errMsg(e) });
      } finally {
        this.loading = false;
      }
    },
    busy() {
      return this.rows.some((r) => r.state === "running" || r.state === "queued");
    },
    ensureTimer() {
      if (!this.auto || !this.busy()) {
        this.stopTimer();
        return;
      }
      if (this.timer) return;
      this.polling = true;
      this.timer = setInterval(async () => {
        this.load(true);
        if (this.detailOpen && ["running", "queued"].includes(this.detail.state)) {
          try {
            this.detail = { ...this.detail, ...(await fetchRun(this.detail.id)) };
          } catch (e) {
            /* keep the last good copy */
          }
        }
        if (!this.busy()) this.stopTimer();
      }, 4000);
    },
    stopTimer() {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      this.polling = false;
    },
    async open(row) {
      try {
        this.detail = { ...row, ...(await fetchRun(row.id)) };
        this.targetsOpen = false;
        this.logOpen = false;
        this.findingsOpen = (this.detail.findings || []).length <= 8;
        this.detailOpen = true;
        this.ensureTimer();
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      }
    },
  },
};
</script>
