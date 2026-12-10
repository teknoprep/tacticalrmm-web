<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card
      class="q-dialog-plugin"
      style="width: 95vw; max-width: 1600px; max-height: 85vh"
    >
      <q-bar>
        Restore validation — run #{{ runId }}
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-tabs
        v-model="tab"
        dense
        no-caps
        align="left"
        active-color="primary"
        indicator-color="primary"
        class="bk-muted"
      >
        <q-tab name="checks" label="Checks" />
        <q-tab name="log" label="Log" />
      </q-tabs>
      <q-separator />
      <q-card-section style="max-height: calc(85vh - 90px); overflow: auto">
        <q-inner-loading :showing="loading" />
        <div v-if="tab === 'checks' && run">
          <div class="q-mb-sm">
            <q-chip
              dense
              square
              :color="verdictColor"
              text-color="white"
              :label="summary.verdict"
            />
            <span class="text-weight-medium"
              >Verdict: {{ summary.verdict }} — {{ summary.passed }} of
              {{ summary.total }} required checks passed</span
            >
          </div>
          <div v-if="run.mode !== 'sweep'" class="q-mb-sm">
            <div class="text-subtitle2">Isolation</div>
            <q-chip
              dense
              square
              color="primary"
              text-color="white"
              :label="modeLabel"
            />
            <span v-if="iso.bridge" class="q-mr-md"
              >bridge <code>{{ iso.bridge }}</code
              ><span v-if="iso.subnet">
                , subnet <code>{{ iso.subnet }}</code></span
              ></span
            >
            <span v-if="iso.applied_at" class="text-caption bk-muted"
              >applied {{ iso.applied_at }}</span
            >
            <div v-if="iso.error" class="text-negative">{{ iso.error }}</div>
            <div v-if="iso.allow_ips" class="text-caption">
              Allowed:
              <code>{{ iso.allow_ips.join(", ") }}</code>
              <span v-if="iso.ports"> on {{ iso.ports.join(", ") }}</span>
            </div>
            <div
              v-for="(ips, name) in iso.resolved || {}"
              :key="name"
              class="text-caption bk-muted"
            >
              resolved {{ name }} → {{ ips.join(", ") }}
            </div>
            <div v-for="c in isoChecks" :key="c.id" class="text-caption">
              <q-chip
                dense
                square
                :color="checkColor(c.status)"
                text-color="white"
                :label="c.id"
              />
              {{ text(c.observed) }}
            </div>
            <div v-if="!isoChecks.length" class="text-caption bk-muted">
              No isolation check reported yet.
            </div>
          </div>
          <q-table
            dense
            flat
            :rows="checks"
            :columns="columns"
            row-key="rowKey"
            :pagination="{ rowsPerPage: 0 }"
            hide-bottom
            no-data-label="No checks reported yet"
          >
            <template v-slot:body-cell-status="props">
              <q-td :props="props">
                <q-chip
                  dense
                  square
                  :color="checkColor(props.row.status)"
                  text-color="white"
                  >{{ props.row.status }}</q-chip
                >
              </q-td>
            </template>
            <template v-slot:body-cell-expected="props">
              <q-td :props="props" class="bk-wrap">{{
                text(props.row.expected)
              }}</q-td>
            </template>
            <template v-slot:body-cell-observed="props">
              <q-td :props="props" class="bk-wrap">{{
                text(props.row.observed)
              }}</q-td>
            </template>
            <template v-slot:body-cell-evidence="props">
              <q-td :props="props" class="bk-wrap">
                <div class="row no-wrap items-start">
                  <span class="col">{{ text(props.row.evidence) }}</span>
                  <q-btn
                    v-if="props.row.evidence"
                    dense
                    flat
                    size="sm"
                    icon="content_copy"
                    @click="copy(text(props.row.evidence))"
                    ><q-tooltip>Copy</q-tooltip></q-btn
                  >
                </div>
              </q-td>
            </template>
          </q-table>
          <q-expansion-item
            dense
            class="q-mt-sm"
            icon="data_object"
            label="Evidence (JSON)"
          >
            <div class="row justify-end">
              <q-btn
                dense
                flat
                no-caps
                size="sm"
                icon="content_copy"
                label="Copy"
                @click="copy(evidenceJson)"
              />
            </div>
            <pre class="bk-pre q-ma-none">{{ evidenceJson }}</pre>
          </q-expansion-item>
        </div>
        <BackupLogView
          v-if="tab === 'log'"
          :fetcher="logFetcher"
          :empty="loading ? '' : 'No log yet.'"
          :filename="`validation-run-${runId}`"
        />
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, computed, onMounted } from "vue";
import { useDialogPluginComponent, useQuasar, copyToClipboard } from "quasar";
import { fetchValidationRun, fetchValidationRunLog } from "@/api/backup";
import BackupLogView from "@/components/backup/BackupLogView.vue";

const REQUIRED = [
  "vm_created",
  "firewall",
  "firewall_selftest",
  "isolation_applied",
  "isolation_selftest",
  "boot_guest_agent",
  "restore_ok",
  "file_count",
  "sha256_sample",
  "cleanup",
];
const STATUS_COLORS = {
  pass: "positive",
  fail: "negative",
  error: "negative",
  skip: "grey-7",
};
const col = (name, label, extra = {}) => ({
  name,
  label,
  field: name,
  align: "left",
  ...extra,
});

export default {
  name: "BackupValidationRunDialog",
  components: { BackupLogView },
  props: {
    runId: { type: Number, required: true },
    initialTab: { type: String, default: "checks" },
  },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const { dialogRef, onDialogHide } = useDialogPluginComponent();
    const $q = useQuasar();
    const tab = ref(props.initialTab);
    const run = ref(null);
    // live log while the run is active: the view polls with the byte offset it holds
    const logFetcher = (offset) => fetchValidationRunLog(props.runId, offset);
    const loading = ref(true);

    const checks = computed(() =>
      (Array.isArray(run.value?.checks) ? run.value.checks : []).map(
        (c, i) => ({
          ...c,
          rowKey: `${c.id}-${i}`,
        }),
      ),
    );
    const required = computed(() => {
      if (run.value?.mode === "provision") return ["isolation_applied"];
      const req = [...REQUIRED];
      if (run.value?.evidence?.plan?.db_checks?.length) req.push("db_restore");
      return req;
    });
    const summary = computed(() => {
      const seen = {};
      for (const c of checks.value) seen[c.id] = c.status;
      const passed = required.value.filter((id) => seen[id] === "pass").length;
      const total = required.value.length;
      const v = run.value?.verdict;
      return {
        passed,
        total,
        verdict: v ? v.toUpperCase() : passed === total ? "PASS" : "FAIL",
      };
    });
    const iso = computed(() => run.value?.iso_evidence || {});
    const isoChecks = computed(() =>
      checks.value.filter((c) => c.id.startsWith("isolation_")),
    );
    const modeLabel = computed(() => {
      const r = run.value;
      if (!r) return "";
      if (r.mode === "provision") return "Provision isolation network";
      if (r.isolation_mode === "rule")
        return `Rule: ${r.isolation_rule_name || "?"}`;
      if (r.isolation_mode === "no-network") return "No network";
      return r.isolation_mode === "none" ? "None" : "—";
    });
    const verdictColor = computed(() =>
      summary.value.verdict === "PASS" ? "positive" : "negative",
    );
    const evidenceJson = computed(() =>
      JSON.stringify(run.value?.evidence || {}, null, 2),
    );

    onMounted(async () => {
      try {
        run.value = await fetchValidationRun(props.runId);
      } catch (e) {
        /* interceptor notifies */
      } finally {
        loading.value = false;
      }
    });

    const text = (v) =>
      v === null || v === undefined
        ? ""
        : typeof v === "string"
          ? v
          : JSON.stringify(v);
    async function copy(s) {
      try {
        await copyToClipboard(s);
        $q.notify({ type: "positive", message: "Copied", timeout: 1000 });
      } catch (e) {
        $q.notify({ type: "negative", message: "Copy failed" });
      }
    }

    return {
      dialogRef,
      onDialogHide,
      tab,
      run,
      logFetcher,
      loading,
      checks,
      summary,
      iso,
      isoChecks,
      modeLabel,
      verdictColor,
      evidenceJson,
      text,
      copy,
      checkColor: (s) => STATUS_COLORS[s] || "grey-7",
      columns: [
        col("id", "Check", { style: "white-space: nowrap" }),
        col("status", "Status"),
        col("expected", "Expected"),
        col("observed", "Observed"),
        col("evidence", "Evidence"),
      ],
    };
  },
};
</script>

<style lang="sass">
.bk-wrap
  white-space: pre-wrap !important
  word-break: break-word
  font-family: monospace
  font-size: 12px
  max-width: 320px
  user-select: text

.bk-pre
  white-space: pre-wrap
  font-family: monospace
  font-size: 12px
  user-select: text
</style>
