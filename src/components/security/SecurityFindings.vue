<template>
  <div>
    <div class="row items-center q-gutter-sm q-mb-xs">
      <q-btn dense flat icon="refresh" @click="load"><q-tooltip>Refresh</q-tooltip></q-btn>
      <q-btn-toggle v-model="status" dense no-caps unelevated toggle-color="primary"
                    :options="[{ label: 'Open', value: 'open' }, { label: 'All', value: 'all' }]" />
      <q-btn-toggle v-model="source" dense no-caps unelevated toggle-color="primary"
                    :options="[{ label: 'All sources', value: 'all' }, { label: 'Scripted', value: 'scripted' }, { label: 'AI', value: 'ai' }]" />
      <q-chip v-for="sev in severities" :key="sev" dense clickable :outline="!sevOn[sev]"
              :color="severityColor(sev)" text-color="white" @click="sevOn[sev] = !sevOn[sev]">
        {{ sev }} {{ counts[sev] || 0 }}
      </q-chip>
      <q-space />
      <span class="text-caption sec-muted">Latest run of each plan. Status sticks across re-runs.</span>
    </div>

    <q-table
      dense
      flat
      :rows="filteredRows"
      :columns="columns"
      row-key="id"
      :loading="loading"
      :pagination="{ rowsPerPage: 50, sortBy: 'sev', descending: false }"
      no-data-label="No findings for this selection"
      @row-click="(e, row) => openDetail(row)"
      class="cursor-pointer"
    >
      <template v-slot:body-cell-sev="props">
        <q-td :props="props">
          <q-badge :color="severityColor(props.row.severity)" :label="props.row.severity" />
        </q-td>
      </template>
      <template v-slot:body-cell-name="props">
        <q-td :props="props">
          <span class="text-weight-medium">{{ props.row.name }}</span>
          <q-badge v-if="props.row.cve" outline color="negative" :label="props.row.cve" class="q-ml-xs" />
          <div class="text-caption sec-muted">
            {{ props.row.plan_name }} · {{ props.row.client_name }} / {{ props.row.site_name }}
          </div>
        </q-td>
      </template>
      <template v-slot:body-cell-endpoint="props">
        <q-td :props="props"><span class="text-mono">{{ props.row.host }}{{ props.row.port ? `:${props.row.port}` : "" }}</span></q-td>
      </template>
      <template v-slot:body-cell-kind="props">
        <q-td :props="props">
          <q-badge outline :color="props.row.kind === 'ai' ? 'deep-purple-7' : 'teal-7'"
                   :label="props.row.kind === 'ai' ? 'AI' : 'scripted'" />
        </q-td>
      </template>
      <template v-slot:body-cell-first="props">
        <q-td :props="props">{{ ago(props.row.first_seen) }}</q-td>
      </template>
      <template v-slot:body-cell-status="props">
        <q-td :props="props" @click.stop>
          <q-select :model-value="props.row.status" :options="statuses" dense borderless emit-value map-options
                    style="min-width: 150px" @update:model-value="(v) => setStatus(props.row, v)" />
        </q-td>
      </template>
    </q-table>

    <q-dialog v-model="detailOpen">
      <q-card class="sec-card" style="width: 760px; max-width: 94vw">
        <q-card-section class="row items-center q-py-sm">
          <q-badge :color="severityColor(detail.severity)" :label="detail.severity" class="q-mr-sm" />
          <div class="text-subtitle1">{{ detail.name }}</div>
          <q-space />
          <q-btn dense flat round icon="close" v-close-popup />
        </q-card-section>
        <q-separator />
        <q-card-section class="text-body2">
          <div class="row q-col-gutter-md q-mb-sm">
            <div class="col-12 col-sm-4">
              <div class="text-caption sec-muted">Endpoint</div>
              <span class="text-mono">{{ detail.host }}{{ detail.port ? `:${detail.port}` : "" }}</span>
            </div>
            <div class="col-12 col-sm-4">
              <div class="text-caption sec-muted">Source</div>
              {{ detail.kind === "ai" ? "AI scan" : "Scripted scan" }} · {{ detail.template_id }}
            </div>
            <div class="col-12 col-sm-4">
              <div class="text-caption sec-muted">Seen</div>
              first {{ fmtDate(detail.first_seen) }}<br />last {{ fmtDate(detail.last_seen) }}
            </div>
            <div class="col-12" v-if="detail.cve">
              <div class="text-caption sec-muted">CVE</div>
              <a :href="`https://nvd.nist.gov/vuln/detail/${detail.cve}`" target="_blank" rel="noopener">{{ detail.cve }}</a>
              ·
              <a href="https://www.cisa.gov/known-exploited-vulnerabilities-catalog" target="_blank" rel="noopener">CISA KEV</a>
            </div>
          </div>
          <div class="text-caption sec-muted">Evidence, impact and fix</div>
          <pre style="white-space: pre-wrap; margin: 0; font-family: inherit">{{ detail.evidence || "—" }}</pre>
          <div class="text-caption sec-muted q-mt-sm">{{ detail.plan_name }} · {{ detail.client_name }} / {{ detail.site_name }}</div>
        </q-card-section>
        <q-card-actions align="right">
          <q-select :model-value="detail.status" :options="statuses" dense outlined emit-value map-options
                    style="min-width: 180px" @update:model-value="(v) => setStatus(detail, v)" />
          <q-btn flat no-caps label="Close" v-close-popup />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script>
import { fetchFindings, updateFindingStatus } from "@/api/security";
import { SEVERITIES, ago, errMsg, fmtDate, scopeParams, severityColor } from "@/components/security/securityFormat";

export default {
  name: "SecurityFindings",
  props: {
    client: { type: [String, Number], default: null },
    site: { type: [String, Number], default: null },
    search: { type: String, default: "" },
  },
  emits: ["changed"],
  data() {
    return {
      loading: false,
      rows: [],
      status: "open",
      source: "all",
      sevOn: { critical: true, high: true, medium: true, low: true, info: true },
      detailOpen: false,
      detail: {},
      severities: SEVERITIES,
      statuses: [
        { value: "open", label: "Open" },
        { value: "acknowledged", label: "Acknowledged" },
        { value: "accepted_risk", label: "Accepted risk" },
        { value: "false_positive", label: "False positive" },
        { value: "fixed", label: "Fixed" },
      ],
      columns: [
        { name: "sev", label: "Severity", field: (r) => SEVERITIES.indexOf(r.severity), align: "left", sortable: true },
        { name: "name", label: "Finding", field: "name", align: "left", sortable: true },
        { name: "endpoint", label: "Endpoint", field: (r) => `${r.host}:${r.port || ""}`, align: "left", sortable: true },
        { name: "kind", label: "Source", field: "kind", align: "left", sortable: true },
        { name: "first", label: "First seen", field: "first_seen", align: "left", sortable: true },
        { name: "status", label: "Status", field: "status", align: "left", sortable: true },
      ],
    };
  },
  computed: {
    base() {
      return this.rows.filter(
        (r) =>
          (this.status === "all" || ["open", "acknowledged"].includes(r.status)) &&
          (this.source === "all" || r.kind === this.source)
      );
    },
    counts() {
      const c = {};
      for (const r of this.base) c[r.severity] = (c[r.severity] || 0) + 1;
      return c;
    },
    filteredRows() {
      const q = (this.search || "").toLowerCase().trim();
      return this.base.filter(
        (r) =>
          this.sevOn[r.severity] &&
          (!q ||
            [r.name, r.host, r.cve, r.plan_name, r.client_name, r.site_name, r.evidence]
              .join(" ")
              .toLowerCase()
              .includes(q))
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
    ago,
    fmtDate,
    severityColor,
    async load() {
      this.loading = true;
      try {
        this.rows = (await fetchFindings(scopeParams(this.client, this.site))).findings;
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      } finally {
        this.loading = false;
      }
    },
    openDetail(row) {
      this.detail = row;
      this.detailOpen = true;
    },
    async setStatus(row, status) {
      try {
        await updateFindingStatus(row.id, status);
        row.status = status;
        const inList = this.rows.find((r) => r.id === row.id);
        if (inList) inList.status = status;
        this.$emit("changed");
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      }
    },
  },
};
</script>
