<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 760px; max-width: 95vw">
      <q-bar>
        {{ schedule ? "Edit" : "Add" }} validation schedule
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-form @submit.prevent="submit">
        <q-card-section
          class="bk-form"
          style="max-height: 70vh; overflow: auto"
        >
          <q-input
            outlined
            stack-label
            dense
            v-model="state.name"
            label="Name"
            hide-bottom-space
            :rules="[req]"
          />
          <q-select
            outlined
            stack-label
            dense
            v-model="state.client"
            :options="clientOptions"
            emit-value
            map-options
            label="Client"
            hint="Global schedules (all clients) are for superusers only"
          />
          <div class="row q-col-gutter-sm">
            <q-select
              class="col-6"
              outlined
              stack-label
              dense
              v-model="state.source_agent_id"
              :options="agentFiltered"
              use-input
              input-debounce="0"
              emit-value
              map-options
              label="Source host (the backed-up machine)"
              hide-bottom-space
              :rules="[req]"
              @filter="filterAgents"
            />
            <q-select
              class="col-6"
              outlined
              stack-label
              dense
              v-model="state.backend"
              :options="backendOptions"
              emit-value
              map-options
              label="Backup location"
              hide-bottom-space
              :rules="[req]"
            />
          </div>
          <div class="row q-col-gutter-sm">
            <q-select
              class="col-6"
              outlined
              stack-label
              dense
              v-model="vhost"
              :options="vhostOptions"
              emit-value
              map-options
              label="Proxmox host"
              hide-bottom-space
              :rules="[req]"
            />
            <q-select
              class="col-6"
              outlined
              stack-label
              dense
              v-model="state.template"
              :options="templateOptions"
              emit-value
              map-options
              label="VM template"
              :hint="vhost ? '' : 'Pick the Proxmox host first'"
              hide-bottom-space
              :rules="[req]"
            />
          </div>
          <q-select
            outlined
            stack-label
            dense
            v-model="state.isolation_mode"
            :options="isolationOptions"
            emit-value
            map-options
            label="Isolation"
            :hint="isolationHint"
            hide-bottom-space
          >
            <template v-slot:append>
              <BackupInfo
                title="Isolation"
                :text="optionsInfo(isolationOptions)"
              />
            </template>
            <template v-slot:option="scope">
              <q-item v-bind="scope.itemProps">
                <q-item-section>{{ scope.opt.label }}</q-item-section>
                <q-item-section side>
                  <BackupInfo :text="scope.opt.info" />
                </q-item-section>
              </q-item>
            </template>
          </q-select>
          <q-select
            v-if="state.isolation_mode === 'rule'"
            outlined
            stack-label
            dense
            v-model="state.isolation_rule"
            :options="ruleOptions"
            emit-value
            map-options
            label="Isolation rule"
            hint="Applied automatically on the Proxmox host when the VM is created"
            hide-bottom-space
            :rules="[req]"
          >
            <template v-slot:append>
              <BackupInfo :text="INFO.isolationRule" />
            </template>
          </q-select>
          <div
            v-if="state.isolation_mode === 'rule' && selectedRule"
            class="text-caption bk-muted"
          >
            Effective allow list:
            <div v-for="l in selectedRule.preview" :key="l">
              <code>{{ l }}</code>
            </div>
            <div v-if="!selectedRule.enabled" class="text-negative">
              This rule is disabled; runs will be refused.
            </div>
          </div>
          <q-select
            outlined
            stack-label
            dense
            clearable
            v-model="state.ai_template"
            :options="aiOptions"
            emit-value
            map-options
            label="AI validation"
            hint="None, or an AI template that judges the restored VM. Advisory: it never decides pass or fail."
            hide-bottom-space
          >
            <template v-slot:append>
              <BackupInfo title="AI validation" :text="INFO.ai" />
            </template>
          </q-select>
          <div v-if="state.ai_template" class="q-mb-xs">
            <q-checkbox
              v-model="state.ai_required"
              label="Require AI pass to count as healthy"
            >
              <BackupInfo :text="INFO.ai" />
            </q-checkbox>
            <div class="text-caption bk-muted">
              If the AI does not answer "pass" the run is shown as a
              <b>warning</b>, not a failure. The pass/fail verdict still comes
              only from the required checks.
            </div>
          </div>
          <q-input
            outlined
            stack-label
            dense
            v-model="state.snapshot"
            label="Snapshot"
            hint="latest_ok, or the full 64-character snapshot id"
            hide-bottom-space
            :rules="[req, snapshotRule]"
          />
          <q-input
            outlined
            stack-label
            dense
            type="textarea"
            autogrow
            v-model="pathsText"
            label="Paths to restore (one absolute path per line)"
            hide-bottom-space
            :rules="[pathsRule]"
          />
          <div class="row q-col-gutter-sm">
            <q-input
              class="col-4"
              outlined
              stack-label
              dense
              type="number"
              v-model.number="state.sample_files"
              label="Sample files"
              hide-bottom-space
              :rules="[range(1, 500)]"
            >
              <template v-slot:append>
                <BackupInfo :text="INFO.sampleFiles" />
              </template>
            </q-input>
            <q-input
              class="col-4"
              outlined
              stack-label
              dense
              type="number"
              v-model.number="state.sample_max_mb"
              label="Max sample size (MB)"
              hide-bottom-space
              :rules="[range(1, 4096)]"
            >
              <template v-slot:append>
                <BackupInfo :text="INFO.sampleMaxMb" />
              </template>
            </q-input>
            <q-input
              class="col-4"
              outlined
              stack-label
              dense
              type="number"
              v-model.number="state.max_restore_gb"
              label="Max restore (GB)"
              hide-bottom-space
              :rules="[range(1, 100000)]"
            >
              <template v-slot:append>
                <BackupInfo :text="INFO.maxRestoreGb" />
              </template>
            </q-input>
          </div>
          <div class="row q-col-gutter-sm">
            <q-input
              class="col-4"
              outlined
              stack-label
              dense
              type="number"
              v-model.number="state.frequency"
              label="Every (days)"
              hide-bottom-space
              :rules="[range(1, 365)]"
            />
            <q-input
              class="col-4"
              outlined
              stack-label
              dense
              v-model="state.run_time"
              label="Run time (HH:MM)"
              hide-bottom-space
              :rules="[timeRule]"
            />
            <q-input
              class="col-4"
              outlined
              stack-label
              dense
              v-model="state.timezone"
              label="Time zone"
              hide-bottom-space
              :rules="[req]"
            />
          </div>
          <q-input
            outlined
            stack-label
            dense
            type="textarea"
            autogrow
            v-model="dbText"
            label="Database checks (JSON list, optional)"
            hint='[{"type":"postgres","dump_path":"/x.sql","database":"","query":"select count(*) from t","min":1}]'
            hide-bottom-space
            :rules="[dbRule]"
          />
          <q-checkbox v-model="state.enabled" label="Enabled" />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn
            flat
            no-caps
            color="primary"
            label="Save"
            type="submit"
            :loading="saving"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, computed, watch, onMounted } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import {
  fetchBackupHosts,
  fetchBackupStorage,
  fetchValidationHosts,
  fetchValidationTemplates,
  fetchIsolationRules,
  fetchAiTemplates,
  saveValidationSchedule,
} from "@/api/backup";
import { fetchClients } from "@/api/clients";
import { INFO, withInfo, optionsInfo } from "@/components/backup/backupFormat";
import BackupInfo from "@/components/backup/BackupInfo.vue";

export default {
  name: "BackupValidationForm",
  components: { BackupInfo },
  props: {
    schedule: { type: Object, default: null },
    defaultClient: { type: Number, default: null },
  },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();
    const $q = useQuasar();
    const s = props.schedule || {};
    const state = ref({
      id: s.id,
      name: s.name || "",
      client: s.id ? s.client : props.defaultClient,
      backend: s.backend ?? null,
      source_agent_id: s.source_agent_id || null,
      snapshot: s.snapshot || "latest_ok",
      template: s.template ?? null,
      sample_files: s.sample_files ?? 20,
      sample_max_mb: s.sample_max_mb ?? 64,
      max_restore_gb: s.max_restore_gb ?? 200,
      frequency: s.frequency ?? 30,
      run_time: s.run_time ? String(s.run_time).slice(0, 5) : "02:00",
      timezone:
        s.timezone ||
        Intl.DateTimeFormat().resolvedOptions().timeZone ||
        "America/New_York",
      enabled: s.enabled === undefined ? true : s.enabled,
      isolation_mode: s.isolation_mode || "rule",
      isolation_rule: s.isolation_rule ?? null,
      ai_template: s.ai_template ?? null,
      ai_required: s.ai_required ?? false,
    });
    const pathsText = ref((s.paths || []).join("\n"));
    const dbText = ref(s.db_checks?.length ? JSON.stringify(s.db_checks) : "");
    const saving = ref(false);
    const clients = ref([]);
    const agents = ref([]);
    const agentFilter = ref("");
    const backends = ref([]);
    const vhosts = ref([]);
    const templates = ref([]);
    const vhost = ref(null);
    const rules = ref([]);
    const aiTemplates = ref([]);

    const clientOptions = computed(() => [
      { label: "Global (all clients)", value: null },
      ...clients.value.map((c) => ({ label: c.name, value: c.id })),
    ]);
    const agentOptions = computed(() =>
      agents.value.map((a) => ({
        label: `${a.host || a.hostname || a.agent_id}${
          a.client_name ? ` — ${a.client_name}` : ""
        }`,
        value: a.agent_id,
      })),
    );
    const agentFiltered = computed(() => {
      const q = agentFilter.value.toLowerCase();
      return q
        ? agentOptions.value.filter((o) => o.label.toLowerCase().includes(q))
        : agentOptions.value;
    });
    const backendOptions = computed(() =>
      backends.value
        .filter(
          (b) =>
            !b.client || !state.value.client || b.client === state.value.client,
        )
        .map((b) => ({ label: b.name, value: b.id })),
    );
    const vhostOptions = computed(() =>
      vhosts.value
        .filter((h) => h.enabled)
        .map((h) => ({ label: h.name, value: h.id })),
    );
    const templateOptions = computed(() =>
      templates.value
        .filter((t) => t.enabled && t.host === vhost.value)
        .map((t) => ({ label: `${t.name} (${t.os})`, value: t.id })),
    );

    const isolationOptions = withInfo(
      [
        { label: "None (host's own bridge, firewall only)", value: "none" },
        { label: "No network (the VM gets no NIC)", value: "no-network" },
        {
          label: "Rule (allow only what an isolation rule lists)",
          value: "rule",
        },
      ],
      INFO.isolation,
    );
    const isolationHint = computed(
      () =>
        ({
          none: "The VM uses the legacy bridge of the Proxmox host; the per-VM firewall still drops everything but the host's old allow list.",
          "no-network":
            "No network interface at all; the guest agent still works.",
          rule: "Pick a reusable rule; the isolated network is created on the host automatically.",
        })[state.value.isolation_mode],
    );
    // a rule is usable by a schedule of its own client; a global rule by every one
    const ruleOptions = computed(() =>
      rules.value
        .filter(
          (r) =>
            r.enabled &&
            (!r.client ||
              (state.value.client && r.client === state.value.client)),
        )
        .map((r) => ({
          label: `${r.name}${r.client ? ` — ${r.client_name}` : " (global)"}`,
          value: r.id,
        })),
    );
    // a template is usable by a schedule of its own client; a global one by every one
    const aiOptions = computed(() =>
      aiTemplates.value
        .filter(
          (t) =>
            (t.enabled || t.id === state.value.ai_template) &&
            (!t.client ||
              (state.value.client && t.client === state.value.client)),
        )
        .map((t) => ({
          label: `${t.name}${t.client ? ` — ${t.client_name}` : " (global)"}`,
          value: t.id,
        })),
    );
    watch(
      () => state.value.ai_template,
      (t) => {
        if (!t) state.value.ai_required = false;
      },
    );
    const selectedRule = computed(() =>
      rules.value.find((r) => r.id === state.value.isolation_rule),
    );
    watch(
      () => state.value.isolation_mode,
      (m) => {
        if (m !== "rule") state.value.isolation_rule = null;
      },
    );

    watch(vhost, (v, old) => {
      if (old !== null && old !== undefined) state.value.template = null;
    });

    onMounted(async () => {
      try {
        [
          clients.value,
          agents.value,
          backends.value,
          vhosts.value,
          templates.value,
          rules.value,
          aiTemplates.value,
        ] = await Promise.all([
          fetchClients().then((r) => r || []),
          fetchBackupHosts({ all: 1 }),
          fetchBackupStorage(),
          fetchValidationHosts(),
          fetchValidationTemplates(),
          fetchIsolationRules(),
          fetchAiTemplates(),
        ]);
        if (!s.id && state.value.isolation_mode === "rule") {
          const d = rules.value.find(
            (r) =>
              r.enabled &&
              !r.client &&
              r.name.startsWith("Default (DNS + RMM)"),
          );
          if (d) state.value.isolation_rule = d.id;
        }
        if (s.template) {
          const t = templates.value.find((x) => x.id === s.template);
          if (t) vhost.value = t.host;
        }
      } catch (e) {
        /* interceptor notifies */
      }
    });

    const req = (v) =>
      (v !== null && v !== undefined && String(v).trim().length > 0) ||
      "*Required";
    const range = (lo, hi) => (v) =>
      (Number.isInteger(v) && v >= lo && v <= hi) || `${lo} to ${hi}`;
    const snapshotRule = (v) =>
      v === "latest_ok" ||
      /^[0-9a-f]{64}$/i.test(v) ||
      "latest_ok or a 64-character snapshot id";
    const timeRule = (v) =>
      /^([01]\d|2[0-3]):[0-5]\d$/.test(v || "") || "HH:MM, 24-hour";
    const parsePaths = () =>
      pathsText.value
        .split("\n")
        .map((p) => p.trim())
        .filter(Boolean);
    const pathsRule = () => {
      const p = parsePaths();
      if (!p.length) return "*Required";
      return (
        p.every((x) => x.startsWith("/") && !x.split("/").includes("..")) ||
        "Absolute paths only, no .."
      );
    };
    const parseDb = () => {
      const t = dbText.value.trim();
      return t ? JSON.parse(t) : [];
    };
    const dbRule = () => {
      try {
        return Array.isArray(parseDb()) || "Must be a JSON list";
      } catch (e) {
        return "Not valid JSON";
      }
    };
    function filterAgents(val, update) {
      update(() => {
        agentFilter.value = val;
      });
    }

    async function submit() {
      saving.value = true;
      try {
        const payload = {
          ...state.value,
          paths: parsePaths(),
          db_checks: parseDb(),
          isolation_rule:
            state.value.isolation_mode === "rule"
              ? state.value.isolation_rule
              : null,
          ai_template: state.value.ai_template || null,
          ai_required: !!state.value.ai_template && !!state.value.ai_required,
        };
        await saveValidationSchedule(payload);
        $q.notify({ type: "positive", message: `${payload.name} saved` });
        onDialogOK();
      } catch (e) {
        /* interceptor notifies */
      } finally {
        saving.value = false;
      }
    }

    return {
      dialogRef,
      onDialogHide,
      state,
      pathsText,
      dbText,
      saving,
      vhost,
      clientOptions,
      agentFiltered,
      backendOptions,
      vhostOptions,
      templateOptions,
      INFO,
      optionsInfo,
      isolationOptions,
      isolationHint,
      ruleOptions,
      aiOptions,
      selectedRule,
      filterAgents,
      req,
      range,
      snapshotRule,
      timeRule,
      pathsRule,
      dbRule,
      submit,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
