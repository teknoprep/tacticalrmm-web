<template>
  <div>
    <div class="row items-center q-gutter-sm q-mb-xs">
      <q-btn dense flat icon="refresh" @click="load"><q-tooltip>Refresh</q-tooltip></q-btn>
      <q-btn dense flat no-caps color="primary" icon="add" label="Add scan plan" @click="edit(null)" />
      <q-space />
      <span class="text-caption sec-muted">
        Double-click a plan to open it. A plan is a list of scripted and AI scans for one site.
      </span>
    </div>

    <q-table
      dense
      flat
      :rows="filteredRows"
      :columns="columns"
      row-key="id"
      :loading="loading"
      :pagination="{ rowsPerPage: 50 }"
      no-data-label="No scan plans for this selection yet — add one"
      @row-dblclick="(e, row) => edit(row)"
    >
      <template v-slot:body-cell-name="props">
        <q-td :props="props">
          <span class="text-weight-medium">{{ props.row.name }}</span>
          <q-badge v-if="!props.row.enabled" color="grey" label="disabled" class="q-ml-xs" />
          <div class="text-caption sec-muted">{{ props.row.client_name }} / {{ props.row.site_name }}</div>
        </q-td>
      </template>
      <template v-slot:body-cell-scans="props">
        <q-td :props="props">
          <q-badge v-if="props.row.scripted_steps" color="teal-7" class="q-mr-xs"
                   :label="`${props.row.scripted_steps} scripted`" />
          <q-badge v-if="props.row.ai_steps" color="deep-purple-7" :label="`${props.row.ai_steps} AI`" />
          <span v-if="!props.row.scripted_steps && !props.row.ai_steps" class="sec-dim">none</span>
          <div class="text-caption sec-muted ellipsis" style="max-width: 260px">
            {{ props.row.targets.join(", ") || "no targets" }}
          </div>
        </q-td>
      </template>
      <template v-slot:body-cell-last="props">
        <q-td :props="props">
          <template v-if="props.row.last_run">
            <q-badge :color="stateColor(props.row.last_run.state)" :label="props.row.last_run.state" />
            <span class="q-ml-xs">{{ ago(props.row.last_run.started) }}</span>
            <div v-if="props.row.last_run.errors.length" class="text-caption text-negative ellipsis"
                 style="max-width: 260px">
              {{ props.row.last_run.errors[0] }}
            </div>
          </template>
          <span v-else class="sec-dim">never run</span>
        </q-td>
      </template>
      <template v-slot:body-cell-schedule="props">
        <q-td :props="props">
          {{ scheduleLabel(props.row) }}
          <q-badge v-if="props.row.active_run" :color="runStateColor(props.row.active_run.status)"
                   :label="props.row.active_run.status" class="q-ml-xs" />
        </q-td>
      </template>
      <template v-slot:body-cell-next="props">
        <q-td :props="props">
          <span v-if="props.row.next_run">{{ fmtDate(props.row.next_run) }}</span>
          <span v-else class="sec-dim">—</span>
        </q-td>
      </template>
      <template v-slot:body-cell-findings="props">
        <q-td :props="props">
          <template v-if="props.row.last_run && props.row.last_run.counts.total">
            <template v-for="sev in severities" :key="sev">
              <q-badge v-if="props.row.last_run.counts[sev]" :color="severityColor(sev)" class="q-mr-xs"
                       :label="`${props.row.last_run.counts[sev]} ${sev}`" />
            </template>
          </template>
          <span v-else class="sec-dim">—</span>
        </q-td>
      </template>
      <template v-slot:body-cell-actions="props">
        <q-td :props="props" auto-width>
          <q-btn dense flat size="sm" icon="play_arrow" color="positive" :loading="running[props.row.id]"
                 :disable="!props.row.enabled || !!props.row.active_run" @click="run(props.row)">
            <q-tooltip>{{ props.row.active_run ? "Already queued or running" : "Queue a run now" }}</q-tooltip>
          </q-btn>
          <q-btn dense flat size="sm" icon="edit" @click="edit(props.row)"><q-tooltip>Open / edit</q-tooltip></q-btn>
          <q-btn dense flat size="sm" icon="content_copy" @click="copy(props.row)">
            <q-tooltip>Duplicate</q-tooltip>
          </q-btn>
          <q-btn dense flat size="sm" icon="delete" color="negative" @click="remove(props.row)">
            <q-tooltip>Delete</q-tooltip>
          </q-btn>
        </q-td>
      </template>
    </q-table>

    <SecurityPlanForm v-model="formOpen" :plan-id="editId" :client="client" :site="site" @saved="onSaved" />
  </div>
</template>

<script>
import { fetchPlans, deletePlan, duplicatePlan, queuePlan } from "@/api/security";
import SecurityPlanForm from "@/components/security/SecurityPlanForm.vue";
import {
  SEVERITIES,
  ago,
  errMsg,
  fmtDate,
  runStateColor,
  scheduleLabel,
  scopeParams,
  severityColor,
  stateColor,
} from "@/components/security/securityFormat";

export default {
  name: "SecurityPlans",
  components: { SecurityPlanForm },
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
      running: {},
      timer: null,
      formOpen: false,
      editId: null,
      severities: SEVERITIES,
      columns: [
        { name: "name", label: "Scan plan", field: "name", align: "left", sortable: true },
        { name: "scans", label: "Scans", field: (r) => r.scripted_steps + r.ai_steps, align: "left", sortable: true },
        {
          name: "last",
          label: "Last run",
          field: (r) => (r.last_run ? r.last_run.started : ""),
          align: "left",
          sortable: true,
        },
        {
          name: "findings",
          label: "Findings (last run)",
          field: (r) => (r.last_run ? r.last_run.counts.total : 0),
          align: "left",
          sortable: true,
        },
        { name: "schedule", label: "Schedule", field: (r) => scheduleLabel(r), align: "left", sortable: true },
        { name: "next", label: "Next run", field: (r) => r.next_run || "", align: "left", sortable: true },
        { name: "actions", label: "", field: "id", align: "right" },
      ],
    };
  },
  computed: {
    filteredRows() {
      const q = (this.search || "").toLowerCase().trim();
      if (!q) return this.rows;
      return this.rows.filter((r) =>
        [r.name, r.client_name, r.site_name, ...(r.targets || [])].join(" ").toLowerCase().includes(q)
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
  deactivated() {
    this.stopTimer();
  },
  beforeUnmount() {
    this.stopTimer();
  },
  methods: {
    ago,
    fmtDate,
    runStateColor,
    scheduleLabel,
    severityColor,
    stateColor,
    async load(quiet = false) {
      if (!quiet) this.loading = true;
      try {
        this.rows = (await fetchPlans(scopeParams(this.client, this.site))).plans;
        this.ensureTimer();
      } catch (e) {
        if (!quiet) this.$q.notify({ type: "negative", message: errMsg(e) });
      } finally {
        this.loading = false;
      }
    },
    edit(row) {
      this.editId = row ? row.id : null;
      this.formOpen = true;
    },
    onSaved() {
      this.load();
      this.$emit("changed");
    },
    async run(row) {
      this.running = { ...this.running, [row.id]: true };
      try {
        await queuePlan(row.id);
        this.$q.notify({ type: "positive", message: `${row.name}: queued — the worker will start it shortly` });
      } catch (e) {
        if (e?.response?.status === 409) {
          this.$q.notify({ type: "warning", message: `${row.name}: already running (or queued)` });
        } else {
          this.$q.notify({ type: "negative", message: `${row.name}: ${errMsg(e)}` });
        }
      } finally {
        this.running = { ...this.running, [row.id]: false };
        this.load();
        this.$emit("changed");
      }
    },
    busy() {
      return this.rows.some((r) => r.active_run && ["queued", "running"].includes(r.active_run.status));
    },
    ensureTimer() {
      if (!this.busy()) {
        this.stopTimer();
        return;
      }
      if (this.timer) return;
      this.timer = setInterval(() => this.load(true), 10000);
    },
    stopTimer() {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
    },
    async copy(row) {
      try {
        await duplicatePlan(row.id);
        this.$q.notify({ type: "positive", message: `Duplicated (disabled until you enable it)` });
        this.load();
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      }
    },
    remove(row) {
      this.$q
        .dialog({
          title: "Delete scan plan?",
          message: `"${row.name}" (${row.client_name} / ${row.site_name}) and its scans will be deleted. Past runs and findings stay in History.`,
          cancel: true,
          persistent: true,
          ok: { label: "Delete", color: "negative" },
        })
        .onOk(async () => {
          try {
            await deletePlan(row.id);
            this.$q.notify({ type: "positive", message: "Scan plan deleted" });
            this.load();
            this.$emit("changed");
          } catch (e) {
            this.$q.notify({ type: "negative", message: errMsg(e) });
          }
        });
    },
  },
};
</script>
