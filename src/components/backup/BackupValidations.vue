<template>
  <div>
    <q-tabs
      v-model="part"
      dense
      no-caps
      inline-label
      align="left"
      active-color="primary"
      indicator-color="primary"
      class="bk-muted"
    >
      <q-tab name="schedules" icon="event_repeat" label="Schedules" />
      <q-tab name="runs" icon="fact_check" label="Runs" />
    </q-tabs>
    <q-separator />

    <div v-show="part === 'schedules'" class="q-pt-sm">
      <div class="row items-center q-gutter-sm q-mb-xs">
        <q-btn dense flat icon="refresh" @click="loadSchedules"
          ><q-tooltip>Refresh</q-tooltip></q-btn
        >
        <q-btn
          dense
          flat
          no-caps
          color="primary"
          icon="add"
          label="Add schedule"
          @click="editSchedule(null)"
        />
        <q-btn
          dense
          flat
          no-caps
          icon="dns"
          label="Proxmox hosts"
          @click="openHosts"
        >
          <q-tooltip>Validation hosts and templates (superusers)</q-tooltip>
        </q-btn>
        <q-btn
          dense
          flat
          no-caps
          icon="shield"
          label="Isolation rules"
          @click="openRules"
        >
          <q-tooltip
            >What a validation VM may reach; applied automatically on the
            Proxmox host</q-tooltip
          >
        </q-btn>
        <q-btn
          dense
          flat
          no-caps
          icon="psychology"
          label="AI templates"
          @click="openAiTemplates"
        >
          <q-tooltip
            >Reusable AI instructions that judge the restored VM (advisory,
            never decides pass or fail)</q-tooltip
          >
        </q-btn>
        <q-btn
          dense
          flat
          no-caps
          icon="cloud"
          label="Cloud accounts"
          @click="openClouds"
        >
          <q-tooltip
            >AWS accounts for whole-server restores (superusers)</q-tooltip
          >
        </q-btn>
        <q-space />
        <span class="text-caption bk-muted"
          >Each run restores a snapshot into a temporary VM and checks it.</span
        >
      </div>
      <div style="overflow-x: auto">
        <q-table
          dense
          flat
          class="bk-rows"
          :rows="filteredSchedules"
          :columns="scheduleColumns"
          row-key="id"
          :loading="loadingSchedules"
          :pagination="{ rowsPerPage: 50 }"
          no-data-label="No validation schedules yet"
          @row-dblclick="(e, row) => rowDblClickTarget(e) && editSchedule(row)"
        >
          <template v-slot:header-cell-isolation="props">
            <q-th :props="props"
              >{{ props.col.label }}
              <BackupInfo
                title="Isolation"
                :text="optionsInfo(isolationInfoOptions)"
            /></q-th>
          </template>
          <template v-slot:body-cell-enabled="props">
            <q-td :props="props">
              <q-toggle
                dense
                :model-value="props.row.enabled"
                @update:model-value="toggle(props.row, $event)"
              />
            </q-td>
          </template>
          <template v-slot:body-cell-isolation="props">
            <q-td :props="props">{{ scheduleIso(props.row) }}</q-td>
          </template>
          <template v-slot:body-cell-actions="props">
            <q-td :props="props" class="bk-actions">
              <q-btn
                dense
                flat
                size="sm"
                icon="play_arrow"
                @click="runNow(props.row)"
                ><q-tooltip>Run now</q-tooltip></q-btn
              >
              <q-btn
                dense
                flat
                size="sm"
                icon="edit"
                @click="editSchedule(props.row)"
                ><q-tooltip>Edit</q-tooltip></q-btn
              >
              <q-btn
                dense
                flat
                size="sm"
                icon="delete"
                color="negative"
                @click="removeSchedule(props.row)"
                ><q-tooltip>Delete</q-tooltip></q-btn
              >
            </q-td>
          </template>
        </q-table>
      </div>
    </div>

    <div v-show="part === 'runs'" class="q-pt-sm">
      <div class="row items-center q-gutter-sm q-mb-xs">
        <q-btn dense flat icon="refresh" @click="loadRuns"
          ><q-tooltip>Refresh</q-tooltip></q-btn
        >
        <q-space />
        <span class="text-caption bk-muted"
          >A pass needs every required check to pass; anything else is a
          fail.</span
        >
      </div>
      <div style="overflow-x: auto">
        <q-table
          dense
          flat
          class="bk-rows"
          :rows="filteredRuns"
          :columns="runColumns"
          row-key="id"
          :loading="loadingRuns"
          :pagination="{ rowsPerPage: 50, sortBy: 'id', descending: true }"
          no-data-label="No validation runs yet"
          @row-dblclick="(e, row) => rowDblClickTarget(e) && showRun(row)"
        >
          <template v-slot:header-cell-isolation="props">
            <q-th :props="props"
              >{{ props.col.label }}
              <BackupInfo
                title="Isolation"
                :text="optionsInfo(isolationInfoOptions)"
            /></q-th>
          </template>
          <template v-slot:header-cell-ai="props">
            <q-th :props="props"
              >{{ props.col.label }}
              <BackupInfo title="AI validation" :text="INFO.ai"
            /></q-th>
          </template>
          <template v-slot:body-cell-status="props">
            <q-td :props="props">
              <q-chip
                dense
                square
                :color="statusColor(props.row.status)"
                text-color="white"
                >{{ props.row.status }}</q-chip
              >
              <q-tooltip v-if="props.row.message">{{
                props.row.message
              }}</q-tooltip>
            </q-td>
          </template>
          <template v-slot:body-cell-verdict="props">
            <q-td :props="props">
              <q-chip
                dense
                square
                :color="verdictColor(props.row.verdict)"
                text-color="white"
                >{{ verdictLabel(props.row.verdict) }}</q-chip
              >
            </q-td>
          </template>
          <template v-slot:body-cell-ai="props">
            <q-td :props="props">
              <q-chip
                v-if="props.row.ai_status"
                dense
                square
                :color="aiColor(props.row.ai_status)"
                text-color="white"
                :label="props.row.ai_status"
              >
                <q-tooltip
                  >AI: {{ props.row.ai_template_name }} — advisory, not part of
                  the verdict</q-tooltip
                >
              </q-chip>
              <span v-else class="bk-muted">—</span>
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
          <template v-slot:body-cell-isolation="props">
            <q-td :props="props">
              <q-chip
                dense
                square
                :color="isoColor(props.row)"
                text-color="white"
                :label="isoLabel(props.row)"
              >
                <q-tooltip
                  >Isolation mode and its two required checks
                  (isolation_applied, isolation_selftest)</q-tooltip
                >
              </q-chip>
            </q-td>
          </template>
          <template v-slot:body-cell-vm="props">
            <q-td :props="props">
              {{ props.row.vm_name }}
              <span v-if="props.row.vmid" class="bk-muted"
                >({{ props.row.vmid }})</span
              >
            </q-td>
          </template>
          <template v-slot:body-cell-actions="props">
            <q-td :props="props" class="bk-actions">
              <q-btn
                dense
                flat
                size="sm"
                icon="fact_check"
                @click="showRun(props.row)"
                ><q-tooltip>Checks</q-tooltip></q-btn
              >
              <q-btn
                dense
                flat
                size="sm"
                icon="article"
                @click="showRun(props.row, 'log')"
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
  </div>
</template>

<script>
import {
  fetchValidationSchedules,
  saveValidationSchedule,
  deleteValidationSchedule,
  runValidationNow,
  fetchValidationRuns,
  cancelValidationRun,
} from "@/api/backup";
import {
  rowDblClickTarget,
  INFO,
  withInfo,
  optionsInfo,
} from "@/components/backup/backupFormat";
import BackupInfo from "@/components/backup/BackupInfo.vue";
import BackupValidationForm from "@/components/backup/BackupValidationForm.vue";
import BackupValidationRunDialog from "@/components/backup/BackupValidationRunDialog.vue";
import BackupValidationHosts from "@/components/backup/BackupValidationHosts.vue";
import BackupIsolationRules from "@/components/backup/BackupIsolationRules.vue";
import BackupCloudAccounts from "@/components/backup/BackupCloudAccounts.vue";
import BackupAiTemplates from "@/components/backup/BackupAiTemplates.vue";

const ACTIVE = ["pending", "dispatched", "running"];
const COLORS = {
  pending: "grey-7",
  dispatched: "grey-7",
  running: "orange-9",
  ok: "positive",
  warn: "orange-9",
  error: "negative",
  cancelled: "grey-7",
};
// the AI result is advisory: shown next to the verdict, never merged into it
const AI_COLORS = {
  skipped: "grey-7",
  pending: "grey-7",
  running: "orange-9",
  pass: "positive",
  warn: "orange-9",
  fail: "negative",
  error: "negative",
};
const col = (name, label, extra = {}) => ({
  name,
  label,
  field: name,
  align: "left",
  ...extra,
});
const actionsCol = (w) => ({
  name: "actions",
  label: "",
  field: "id",
  align: "right",
  style: `width: ${w}px; min-width: ${w}px`,
  headerStyle: `width: ${w}px; min-width: ${w}px`,
});

export default {
  name: "BackupValidations",
  components: { BackupInfo },
  props: {
    client: { type: [String, Number], default: null },
    search: { type: String, default: "" },
  },
  data() {
    return {
      INFO,
      isolationInfoOptions: withInfo(
        [
          { label: "None", value: "none" },
          { label: "No network", value: "no-network" },
          { label: "Rule", value: "rule" },
        ],
        INFO.isolation,
      ),
      part: "schedules",
      loadingSchedules: false,
      loadingRuns: false,
      schedules: [],
      runs: [],
      timer: null,
      scheduleColumns: [
        col("name", "Name", { sortable: true }),
        col("source_host", "Source host", { sortable: true }),
        col("backend_name", "Storage", { sortable: true }),
        col("isolation", "Isolation"),
        col("frequency", "Every (days)", { sortable: true }),
        col("run_time", "Run time"),
        col("last_dispatch_date", "Last dispatched", { sortable: true }),
        col("enabled", "Enabled"),
        actionsCol(120),
      ],
      runColumns: [
        col("status", "Status", { sortable: true }),
        col("verdict", "Verdict", { sortable: true }),
        col("ai", "AI", { field: "ai_status", sortable: true }),
        col("source_host", "Source host", { sortable: true }),
        col("snapshot", "Snapshot"),
        col("isolation", "Isolation"),
        col("vm", "VM"),
        col("started_at", "Started", { sortable: true }),
        col("finished_at", "Finished", { sortable: true }),
        col("cleaned_at", "Cleaned"),
        actionsCol(120),
      ],
    };
  },
  computed: {
    filteredSchedules() {
      return this.filter(this.schedules, [
        "name",
        "source_host",
        "backend_name",
        "client_name",
      ]);
    },
    filteredRuns() {
      return this.filter(this.runs, [
        "source_host",
        "status",
        "verdict",
        "vm_name",
        "schedule_name",
        "ai_status",
      ]);
    },
  },
  watch: {
    client() {
      this.loadSchedules();
      this.loadRuns();
    },
  },
  mounted() {
    this.loadSchedules();
    this.loadRuns();
    this.timer = setInterval(() => {
      if (
        this.runs.some(
          (r) =>
            ACTIVE.includes(r.status) ||
            ["pending", "running"].includes(r.ai_status),
        )
      )
        this.loadRuns(true);
    }, 5000);
  },
  beforeUnmount() {
    clearInterval(this.timer);
  },
  methods: {
    rowDblClickTarget,
    optionsInfo,
    statusColor: (s) => COLORS[s] || "grey-7",
    aiColor: (s) => AI_COLORS[s] || "grey-7",
    verdictColor: (v) =>
      v === "pass" ? "positive" : v === "fail" ? "negative" : "grey-7",
    verdictLabel: (v) =>
      v === "pass" ? "Pass" : v === "fail" ? "Fail" : "\u2014",
    active: (s) => ACTIVE.includes(s),
    filter(rows, keys) {
      const q = (this.search || "").trim().toLowerCase();
      if (!q) return rows;
      return rows.filter((r) =>
        keys
          .map((k) => r[k])
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q)),
      );
    },
    params() {
      return this.client ? { client: this.client } : {};
    },
    async loadSchedules() {
      this.loadingSchedules = true;
      try {
        this.schedules = await fetchValidationSchedules(this.params());
      } catch (e) {
        this.schedules = [];
      } finally {
        this.loadingSchedules = false;
      }
    },
    async loadRuns(quiet = false) {
      if (quiet !== true) this.loadingRuns = true;
      try {
        this.runs = await fetchValidationRuns(this.params());
      } catch (e) {
        if (quiet !== true) this.runs = [];
      } finally {
        this.loadingRuns = false;
      }
    },
    editSchedule(row) {
      this.$q
        .dialog({
          component: BackupValidationForm,
          componentProps: {
            schedule: row,
            defaultClient: this.client ? Number(this.client) : null,
          },
        })
        .onOk(() => this.loadSchedules());
    },
    openHosts() {
      this.$q.dialog({ component: BackupValidationHosts });
    },
    openRules() {
      this.$q.dialog({ component: BackupIsolationRules });
    },
    openClouds() {
      this.$q.dialog({ component: BackupCloudAccounts });
    },
    openAiTemplates() {
      this.$q.dialog({ component: BackupAiTemplates });
    },
    scheduleIso(s) {
      if (s.isolation_mode === "rule")
        return `Rule: ${s.isolation_rule_name || "?"}`;
      return s.isolation_mode === "no-network" ? "No network" : "None";
    },
    isoLabel(row) {
      if (row.mode === "provision") return "provision";
      if (row.mode === "sweep") return "—";
      if (row.isolation_mode === "rule")
        return `rule: ${row.isolation_rule_name || "?"}`;
      if (row.isolation_mode === "no-network") return "no network";
      return row.isolation_mode === "none" ? "none" : "—";
    },
    isoColor(row) {
      const checks = row.checks || [];
      const bad = checks.some(
        (c) => c.id.startsWith("isolation_") && c.status !== "pass",
      );
      if (bad) return "negative";
      return checks.filter((c) => c.id.startsWith("isolation_")).length
        ? "positive"
        : "grey-7";
    },
    async toggle(row, val) {
      try {
        await saveValidationSchedule({ id: row.id, enabled: val });
      } catch (e) {
        /* interceptor notifies */
      }
      this.loadSchedules();
    },
    runNow(row) {
      this.$q
        .dialog({
          title: `Run ${row.name}`,
          message:
            "Start a validation run now? It creates a temporary VM on the Proxmox host.",
          cancel: true,
          ok: { label: "Start", color: "primary", flat: true },
        })
        .onOk(async () => {
          try {
            await runValidationNow(row.id);
            this.$q.notify({ type: "positive", message: "Validation queued" });
            this.part = "runs";
            this.loadRuns();
          } catch (e) {
            /* interceptor notifies */
          }
        });
    },
    removeSchedule(row) {
      this.$q
        .dialog({
          title: `Delete ${row.name}?`,
          message: "Past runs are kept.",
          cancel: true,
          ok: { label: "Delete", color: "negative", flat: true },
        })
        .onOk(async () => {
          try {
            await deleteValidationSchedule(row.id);
            this.loadSchedules();
          } catch (e) {
            /* interceptor notifies */
          }
        });
    },
    showRun(row, tab = "checks") {
      this.$q.dialog({
        component: BackupValidationRunDialog,
        componentProps: { runId: row.id, initialTab: tab },
      });
    },
    cancel(row) {
      this.$q
        .dialog({
          title: "Cancel validation",
          message:
            "Cancel this validation? The temporary VM will be destroyed.",
          cancel: true,
          ok: { label: "Cancel run", color: "negative", flat: true },
        })
        .onOk(async () => {
          try {
            await cancelValidationRun(row.id);
            this.loadRuns();
          } catch (e) {
            /* interceptor notifies */
          }
        });
    },
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
