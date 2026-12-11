<template>
  <q-dialog ref="dialogRef" class="bk-wide-dialog" @hide="onDialogHide">
    <q-card
      class="q-dialog-plugin"
      style="
        width: calc(100vw - 48px);
        max-width: none;
        height: calc(100vh - 48px);
        max-height: calc(100vh - 48px);
      "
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
        <q-tab v-if="run && run.ai_status" name="ai" label="AI findings" />
        <q-tab name="log" label="Log" />
      </q-tabs>
      <q-separator />
      <q-card-section style="max-height: calc(100vh - 138px); overflow: auto">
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
          <q-banner
            v-if="aiDowngraded"
            dense
            rounded
            class="q-mb-sm bg-orange-2 text-black"
          >
            <template v-slot:avatar
              ><q-icon name="warning" color="orange-9"
            /></template>
            Shown as a <b>warning</b> because this schedule requires the AI to
            pass and it answered <b>{{ run.ai_status }}</b
            >. The verdict above is unchanged: it comes only from the required
            checks.
          </q-banner>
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
              <q-td :props="props" class="bk-cellwrap">{{
                text(props.row.expected)
              }}</q-td>
            </template>
            <template v-slot:body-cell-observed="props">
              <q-td :props="props" class="bk-cellwrap">{{
                text(props.row.observed)
              }}</q-td>
            </template>
            <template v-slot:body-cell-evidence="props">
              <q-td :props="props" class="bk-cellwrap">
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
        <div v-if="tab === 'ai' && run">
          <q-card flat bordered>
            <q-card-section>
              <div class="row items-center q-gutter-sm">
                <div class="text-subtitle2">AI findings</div>
                <q-chip
                  dense
                  square
                  :color="aiColor(run.ai_status)"
                  text-color="white"
                  :label="run.ai_status"
                />
                <span class="text-caption bk-muted"
                  >Template: {{ run.ai_template_name || "—" }}</span
                >
                <q-space />
                <q-btn
                  dense
                  flat
                  no-caps
                  icon="refresh"
                  label="Re-run AI"
                  color="primary"
                  :disable="aiBusy || !canRerun"
                  :loading="rerunning"
                  @click="rerun"
                >
                  <q-tooltip
                    >Evaluate the same evidence again with the template's
                    current prompt (e.g. after editing it). The verdict is not
                    recomputed.</q-tooltip
                  >
                </q-btn>
              </div>
              <div class="text-caption bk-muted q-mb-sm">
                Advisory only. The AI cannot change the verdict ({{
                  summary.verdict
                }}) above; the verdict comes from the required checks.
                <span v-if="run.ai_required"
                  >This schedule requires an AI pass for a healthy run: any
                  other answer shows the run as a warning.</span
                >
              </div>
              <div v-if="aiBusy" class="text-body2">
                <q-spinner size="sm" class="q-mr-sm" />The AI evaluation is
                {{ run.ai_status }}…
              </div>
              <div
                v-else-if="run.ai_findings"
                class="bk-cellwrap"
                style="max-width: none"
              >
                {{ run.ai_findings }}
              </div>
              <div v-else class="text-caption bk-muted">No findings yet.</div>
              <div v-if="concerns.length" class="q-mt-sm">
                <div class="text-weight-medium">Concerns</div>
                <ul class="q-my-xs">
                  <li v-for="(c, i) in concerns" :key="i">{{ c }}</li>
                </ul>
              </div>
              <div v-if="aiModel" class="text-caption bk-muted q-mt-xs">
                Model: {{ aiModel }}
              </div>
            </q-card-section>
          </q-card>
          <div class="text-subtitle2 q-mt-md">
            Probe evidence (read-only commands run inside the test VM)
          </div>
          <div v-if="!probes.length" class="text-caption bk-muted">
            No probe output was captured for this run.
          </div>
          <q-expansion-item
            v-for="p in probes"
            :key="p.id"
            dense
            expand-separator
            default-opened
            :label="p.label || p.id"
            :caption="`${p.id} — exit ${p.exit_code}${p.truncated ? ' — output truncated' : ''}`"
          >
            <BackupLogView
              :text="p.output || ''"
              empty="(no output)"
              :filename="`validation-run-${runId}-${p.id}`"
            />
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
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import { useDialogPluginComponent, useQuasar, copyToClipboard } from "quasar";
import {
  fetchValidationRun,
  fetchValidationRunLog,
  rerunValidationAi,
} from "@/api/backup";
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

    const aiBusy = computed(() =>
      ["pending", "running"].includes(run.value?.ai_status),
    );
    const aiDowngraded = computed(
      () =>
        run.value?.status === "warn" &&
        !!run.value?.evidence?.ai_downgraded &&
        run.value?.ai_status !== "pass",
    );
    const concerns = computed(() => run.value?.ai_raw?.concerns || []);
    const aiModel = computed(() => run.value?.ai_raw?.model || "");
    const probes = computed(() =>
      Array.isArray(run.value?.evidence?.probes)
        ? run.value.evidence.probes
        : [],
    );
    const canRerun = computed(
      () =>
        !!run.value &&
        ["ok", "warn", "error"].includes(run.value.status) &&
        run.value.mode === "validate",
    );
    const rerunning = ref(false);

    async function load(quiet = false) {
      try {
        run.value = await fetchValidationRun(props.runId);
      } catch (e) {
        /* interceptor notifies */
      } finally {
        if (!quiet) loading.value = false;
      }
    }
    async function rerun() {
      rerunning.value = true;
      try {
        run.value = await rerunValidationAi(props.runId);
        $q.notify({
          type: "positive",
          message: "AI evaluation queued; it starts on the next scheduler tick",
        });
      } catch (e) {
        /* interceptor notifies */
      } finally {
        rerunning.value = false;
      }
    }
    // while the AI works the dialog follows it
    const timer = setInterval(() => {
      if (aiBusy.value) load(true);
    }, 5000);
    onBeforeUnmount(() => clearInterval(timer));
    onMounted(() => load());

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
      aiBusy,
      aiDowngraded,
      concerns,
      aiModel,
      probes,
      canRerun,
      rerunning,
      rerun,
      aiColor: (s) => AI_COLORS[s] || "grey-7",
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
.bk-cellwrap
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
