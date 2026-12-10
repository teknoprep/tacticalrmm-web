<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 1100px; max-width: 95vw">
      <q-bar>
        Restore validation — Proxmox hosts and templates
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section class="q-pb-none text-orange-9 text-weight-medium">
        The Proxmox firewall and isolated bridge must be set up on the host
        first — see docs.
      </q-card-section>
      <q-card-section class="q-pt-xs text-caption bk-muted">
        Only superusers can change these; everyone else sees them read-only.
      </q-card-section>

      <q-card-section style="max-height: 70vh; overflow: auto">
        <div class="row items-center q-gutter-sm q-mb-xs">
          <span class="text-subtitle2">Validation hosts</span>
          <q-btn
            dense
            flat
            no-caps
            color="primary"
            icon="add"
            label="Add host"
            @click="editHost(null)"
          />
        </div>
        <q-table
          dense
          flat
          :rows="hosts"
          :columns="hostColumns"
          row-key="id"
          :loading="loading"
          :pagination="{ rowsPerPage: 0 }"
          hide-bottom
          no-data-label="No validation hosts yet"
        >
          <template v-slot:body-cell-enabled="props">
            <q-td :props="props">
              <q-chip
                dense
                square
                :color="props.row.enabled ? 'positive' : 'grey-7'"
                text-color="white"
                :label="props.row.enabled ? 'on' : 'off'"
              />
            </q-td>
          </template>
          <template v-slot:body-cell-mode="props">
            <q-td :props="props">
              {{ props.row.mode === "direct" ? "Direct (SSH)" : "Agent" }}
            </q-td>
          </template>
          <template v-slot:body-cell-status="props">
            <q-td :props="props">
              <template v-if="props.row.mode === 'direct'">
                <q-chip
                  dense
                  square
                  :color="directColor(props.row)"
                  text-color="white"
                  :label="directLabel(props.row)"
                >
                  <q-tooltip v-if="props.row.last_direct_error">{{
                    props.row.last_direct_error
                  }}</q-tooltip>
                </q-chip>
              </template>
              <span v-else class="bk-muted">—</span>
            </q-td>
          </template>
          <template v-slot:body-cell-actions="props">
            <q-td :props="props" class="bk-actions">
              <q-btn
                v-if="props.row.mode === 'direct'"
                dense
                flat
                size="sm"
                icon="network_check"
                :loading="testingId === props.row.id"
                @click="testHost(props.row)"
              >
                <q-tooltip>Test connection</q-tooltip>
              </q-btn>
              <q-btn
                dense
                flat
                size="sm"
                icon="edit"
                @click="editHost(props.row)"
              />
              <q-btn
                dense
                flat
                size="sm"
                icon="delete"
                color="negative"
                @click="removeHost(props.row)"
              />
            </q-td>
          </template>
        </q-table>

        <div class="row items-center q-gutter-sm q-mt-md q-mb-xs">
          <span class="text-subtitle2">VM templates</span>
          <q-btn
            dense
            flat
            no-caps
            color="primary"
            icon="add"
            label="Add template"
            :disable="!hosts.length"
            @click="editTemplate(null)"
          />
        </div>
        <q-table
          dense
          flat
          :rows="templates"
          :columns="templateColumns"
          row-key="id"
          :loading="loading"
          :pagination="{ rowsPerPage: 0 }"
          hide-bottom
          no-data-label="No templates yet"
        >
          <template v-slot:body-cell-enabled="props">
            <q-td :props="props">
              <q-chip
                dense
                square
                :color="props.row.enabled ? 'positive' : 'grey-7'"
                text-color="white"
                :label="props.row.enabled ? 'on' : 'off'"
              />
            </q-td>
          </template>
          <template v-slot:body-cell-actions="props">
            <q-td :props="props" class="bk-actions">
              <q-btn
                dense
                flat
                size="sm"
                icon="edit"
                @click="editTemplate(props.row)"
              />
              <q-btn
                dense
                flat
                size="sm"
                icon="delete"
                color="negative"
                @click="removeTemplate(props.row)"
              />
            </q-td>
          </template>
        </q-table>
      </q-card-section>
    </q-card>

    <!-- host editor -->
    <q-dialog v-model="hostOpen" persistent>
      <q-card style="width: 640px; max-width: 95vw">
        <q-bar>
          {{ hostForm.id ? "Edit" : "Add" }} validation host<q-space /><q-btn
            dense
            flat
            icon="close"
            v-close-popup
          />
        </q-bar>
        <q-form @submit.prevent="saveHost">
          <q-card-section
            class="bk-form"
            style="max-height: 70vh; overflow: auto"
          >
            <q-input
              outlined
              stack-label
              dense
              v-model="hostForm.name"
              label="Name"
              hide-bottom-space
              :rules="[req]"
            />
            <q-select
              outlined
              stack-label
              dense
              v-model="hostForm.mode"
              :options="modeOptions"
              emit-value
              map-options
              label="Connection"
              hint="Direct: the backend runs the validation over SSH, no agent needed"
              hide-bottom-space
            />
            <q-select
              v-if="hostForm.mode === 'agent'"
              outlined
              stack-label
              dense
              use-input
              input-debounce="0"
              v-model="hostForm.agent_id"
              :options="agentFiltered"
              @filter="filterAgents"
              emit-value
              map-options
              label="RMM agent of the Proxmox host"
              hint="Must be the Proxmox host itself"
              hide-bottom-space
              :rules="[req, agentRule]"
            />
            <template v-else>
              <div class="row q-col-gutter-sm">
                <q-input
                  class="col-6"
                  outlined
                  stack-label
                  dense
                  v-model="hostForm.ssh_host"
                  label="SSH host"
                  hide-bottom-space
                  :rules="[req]"
                />
                <q-input
                  class="col-3"
                  outlined
                  stack-label
                  dense
                  type="number"
                  v-model.number="hostForm.ssh_port"
                  label="Port"
                  hide-bottom-space
                  :rules="[range(1, 65535)]"
                />
                <q-input
                  class="col-3"
                  outlined
                  stack-label
                  dense
                  v-model="hostForm.ssh_user"
                  label="User"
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
                v-model="hostForm.ssh_key_enc"
                :label="
                  hostForm.has_ssh_key
                    ? 'Private key — key on file (paste to replace)'
                    : 'Private key'
                "
                :placeholder="hostForm.has_ssh_key ? 'Key on file' : ''"
                hint="Write-only: stored encrypted, never shown again"
                hide-bottom-space
                :rules="[keyRule]"
              />
              <q-input
                outlined
                stack-label
                dense
                v-model="hostForm.ssh_fingerprint"
                label="Pinned host key fingerprint"
                hint="SHA256:… (ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub) — required; the connection fails closed without it"
                hide-bottom-space
              />
            </template>
            <div class="row q-col-gutter-sm">
              <q-input
                class="col-4"
                outlined
                stack-label
                dense
                v-model="hostForm.node"
                label="PVE node"
                hide-bottom-space
                :rules="[req, nameRule]"
              />
              <q-input
                class="col-4"
                outlined
                stack-label
                dense
                v-model="hostForm.storage"
                label="PVE storage"
                hide-bottom-space
                :rules="[req, nameRule]"
              />
              <q-input
                class="col-4"
                outlined
                stack-label
                dense
                v-model="hostForm.bridge"
                label="Isolated bridge"
                hide-bottom-space
                :rules="[req, bridgeRule]"
              />
            </div>
            <div class="row q-col-gutter-sm">
              <q-input
                class="col-6"
                outlined
                stack-label
                dense
                v-model="hostForm.cidr"
                label="Network (CIDR)"
                hide-bottom-space
                :rules="[req]"
              />
              <q-input
                class="col-6"
                outlined
                stack-label
                dense
                v-model="hostForm.gateway"
                label="Gateway"
                hide-bottom-space
                :rules="[req]"
              />
            </div>
            <div class="row q-col-gutter-sm">
              <q-input
                class="col-3"
                outlined
                stack-label
                dense
                type="number"
                v-model.number="hostForm.vmid_min"
                label="VM id min"
                hide-bottom-space
                :rules="[range(100, 999999999)]"
              />
              <q-input
                class="col-3"
                outlined
                stack-label
                dense
                type="number"
                v-model.number="hostForm.vmid_max"
                label="VM id max"
                hint="At most 100 ids wide"
                hide-bottom-space
                :rules="[range(100, 999999999)]"
              />
              <q-input
                class="col-3"
                outlined
                stack-label
                dense
                type="number"
                v-model.number="hostForm.max_concurrent"
                label="Max concurrent"
                hide-bottom-space
                :rules="[range(1, 4)]"
              />
              <q-input
                class="col-3"
                outlined
                stack-label
                dense
                type="number"
                v-model.number="hostForm.min_free_pct"
                label="Min free %"
                hide-bottom-space
                :rules="[range(10, 90)]"
              />
            </div>
            <q-input
              outlined
              stack-label
              dense
              type="number"
              v-model.number="hostForm.disk_quota_gb"
              label="Disk quota (GB)"
              hide-bottom-space
              :rules="[range(1, 100000)]"
            />
            <q-input
              outlined
              stack-label
              dense
              v-model="hostForm.rmm_hosts"
              label="RMM hosts the VM may reach (comma separated)"
              hint="One to ten host names or IPv4 addresses"
              hide-bottom-space
              :rules="[req]"
            />
            <q-input
              outlined
              stack-label
              dense
              v-model="hostForm.dns_allow"
              label="DNS servers allowed (comma separated, max 4)"
            />
            <q-checkbox v-model="hostForm.enabled" label="Enabled" />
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

    <!-- template editor -->
    <q-dialog v-model="tplOpen" persistent>
      <q-card style="width: 560px; max-width: 95vw">
        <q-bar>
          {{ tplForm.id ? "Edit" : "Add" }} VM template<q-space /><q-btn
            dense
            flat
            icon="close"
            v-close-popup
          />
        </q-bar>
        <q-form @submit.prevent="saveTemplate">
          <q-card-section class="bk-form">
            <q-select
              outlined
              stack-label
              dense
              v-model="tplForm.host"
              :options="hostOptions"
              emit-value
              map-options
              label="Validation host"
              hide-bottom-space
              :rules="[req]"
            />
            <q-input
              outlined
              stack-label
              dense
              v-model="tplForm.name"
              label="Name"
              hide-bottom-space
              :rules="[req]"
            />
            <div class="row q-col-gutter-sm">
              <q-select
                class="col-4"
                outlined
                stack-label
                dense
                v-model="tplForm.os"
                :options="['linux', 'windows']"
                label="OS"
              />
              <q-input
                class="col-8"
                outlined
                stack-label
                dense
                type="number"
                v-model.number="tplForm.template_vmid"
                label="Template VM id"
                hint="Must be outside the host's validation VM id range"
                hide-bottom-space
                :rules="[range(100, 999999999)]"
              />
            </div>
            <div class="row q-col-gutter-sm">
              <q-input
                class="col-6"
                outlined
                stack-label
                dense
                type="number"
                v-model.number="tplForm.cores"
                label="Cores"
                hide-bottom-space
                :rules="[range(1, 16)]"
              />
              <q-input
                class="col-6"
                outlined
                stack-label
                dense
                type="number"
                v-model.number="tplForm.memory_mb"
                label="Memory (MB)"
                hide-bottom-space
                :rules="[range(512, 65536)]"
              />
            </div>
            <q-input
              outlined
              stack-label
              dense
              v-model="tplForm.features"
              label="Features (comma separated, e.g. pg, mariadb)"
            />
            <q-checkbox v-model="tplForm.enabled" label="Enabled" />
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
  </q-dialog>
</template>

<script>
import { ref, computed, onMounted } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import {
  fetchBackupHosts,
  fetchValidationHosts,
  saveValidationHost,
  testValidationHost,
  deleteValidationHost,
  fetchValidationTemplates,
  saveValidationTemplate,
  deleteValidationTemplate,
} from "@/api/backup";

const col = (name, label, extra = {}) => ({
  name,
  label,
  field: name,
  align: "left",
  ...extra,
});
const actions = {
  name: "actions",
  label: "",
  field: "id",
  align: "right",
  style: "width: 110px; min-width: 110px",
};
const list = (t) =>
  String(t || "")
    .split(/[,\s]+/)
    .filter(Boolean);

export default {
  name: "BackupValidationHosts",
  emits: [...useDialogPluginComponent.emits],
  setup() {
    const { dialogRef, onDialogHide } = useDialogPluginComponent();
    const $q = useQuasar();
    const hosts = ref([]);
    const templates = ref([]);
    const loading = ref(false);
    const saving = ref(false);
    const hostOpen = ref(false);
    const tplOpen = ref(false);
    const hostForm = ref({});
    const tplForm = ref({});

    const hostName = (id) => hosts.value.find((h) => h.id === id)?.name || id;
    const hostOptions = computed(() =>
      hosts.value.map((h) => ({ label: h.name, value: h.id })),
    );

    async function load() {
      loading.value = true;
      try {
        hosts.value = await fetchValidationHosts();
        templates.value = (await fetchValidationTemplates()).map((t) => ({
          ...t,
          host_label: t.host_name || hostName(t.host),
          features_text: (t.features || []).join(", "),
        }));
      } catch (e) {
        /* interceptor notifies */
      } finally {
        loading.value = false;
      }
    }
    onMounted(load);

    function editHost(h) {
      hostForm.value = h
        ? {
            ...h,
            ssh_key_enc: "",
            rmm_hosts: (h.rmm_hosts || []).join(", "),
            dns_allow: (h.dns_allow || []).join(", "),
          }
        : {
            name: "",
            mode: "agent",
            agent_id: "",
            ssh_host: "",
            ssh_port: 22,
            ssh_user: "root",
            ssh_key_enc: "",
            ssh_fingerprint: "",
            has_ssh_key: false,
            node: "",
            storage: "",
            bridge: "vmbr99",
            cidr: "10.99.0.0/24",
            gateway: "10.99.0.1",
            vmid_min: 9100,
            vmid_max: 9199,
            max_concurrent: 1,
            disk_quota_gb: 500,
            min_free_pct: 20,
            rmm_hosts: "",
            dns_allow: "",
            enabled: true,
          };
      hostOpen.value = true;
    }
    function editTemplate(t) {
      tplForm.value = t
        ? { ...t, features: (t.features || []).join(", ") }
        : {
            host: hosts.value.length === 1 ? hosts.value[0].id : null,
            name: "",
            os: "linux",
            template_vmid: null,
            cores: 2,
            memory_mb: 4096,
            features: "",
            enabled: true,
          };
      tplOpen.value = true;
    }

    async function persist(fn, payload, open) {
      saving.value = true;
      try {
        await fn(payload);
        open.value = false;
        $q.notify({ type: "positive", message: `${payload.name} saved` });
        await load();
      } catch (e) {
        /* interceptor notifies */
      } finally {
        saving.value = false;
      }
    }
    const saveHost = () => {
      const f = { ...hostForm.value };
      delete f.has_ssh_key;
      if (!f.ssh_key_enc) delete f.ssh_key_enc; // blank = keep the key on file
      if (f.mode === "direct" && !f.agent_id) delete f.agent_id;
      return persist(
        saveValidationHost,
        {
          ...f,
          rmm_hosts: list(hostForm.value.rmm_hosts),
          dns_allow: list(hostForm.value.dns_allow),
        },
        hostOpen,
      );
    };
    const saveTemplate = () =>
      persist(
        saveValidationTemplate,
        { ...tplForm.value, features: list(tplForm.value.features) },
        tplOpen,
      );

    function confirmDelete(row, what, fn) {
      $q.dialog({
        title: `Delete ${row.name}?`,
        message: `Deletes the ${what}. It is refused while schedules use it.`,
        cancel: true,
        ok: { label: "Delete", color: "negative", flat: true },
      }).onOk(async () => {
        try {
          await fn(row.id);
          await load();
        } catch (e) {
          /* interceptor notifies */
        }
      });
    }

    // agents for the picker (all of them; the Proxmox host itself must be chosen)
    const agents = ref([]);
    const agentQuery = ref("");
    const agentOptions = computed(() =>
      agents.value.map((a) => ({
        label: `${a.host || a.hostname || a.agent_id}${
          a.client_name ? ` — ${a.client_name}` : ""
        }`,
        value: a.agent_id,
      })),
    );
    const agentFiltered = computed(() => {
      const q = agentQuery.value.toLowerCase();
      const opts = agentOptions.value;
      const cur = hostForm.value.agent_id;
      const out = q
        ? opts.filter((o) => o.label.toLowerCase().includes(q))
        : opts;
      return cur && !out.some((o) => o.value === cur)
        ? [{ label: cur, value: cur }, ...out]
        : out;
    });
    function filterAgents(val, update) {
      update(() => {
        agentQuery.value = val || "";
      });
    }
    onMounted(async () => {
      try {
        agents.value = await fetchBackupHosts({ all: 1 });
      } catch (e) {
        /* interceptor notifies */
      }
    });

    const testingId = ref(null);
    async function testHost(h) {
      testingId.value = h.id;
      try {
        const r = await testValidationHost(h.id);
        $q.notify({
          type: r.ok ? "positive" : "negative",
          message: r.ok
            ? `${h.name}: connected — ${String(r.output).trim()}`
            : `${h.name}: ${r.error}`,
          timeout: r.ok ? 4000 : 10000,
        });
        await load();
      } catch (e) {
        /* interceptor notifies */
      } finally {
        testingId.value = null;
      }
    }
    const directLabel = (h) =>
      h.last_direct_ok && !h.last_direct_error
        ? `ok ${String(h.last_direct_ok).slice(0, 16).replace("T", " ")}`
        : h.last_direct_error
          ? "error"
          : "not tested";
    const directColor = (h) =>
      h.last_direct_error
        ? "negative"
        : h.last_direct_ok
          ? "positive"
          : "grey-7";

    const req = (v) =>
      (v !== null && v !== undefined && String(v).trim().length > 0) ||
      "*Required";
    const range = (lo, hi) => (v) =>
      (Number.isInteger(v) && v >= lo && v <= hi) || `${lo} to ${hi}`;

    return {
      dialogRef,
      onDialogHide,
      hosts,
      templates,
      loading,
      saving,
      hostOpen,
      tplOpen,
      hostForm,
      tplForm,
      hostOptions,
      editHost,
      editTemplate,
      saveHost,
      saveTemplate,
      modeOptions: [
        { label: "Direct (SSH, no agent)", value: "direct" },
        { label: "Agent (TRMM agent on the Proxmox host)", value: "agent" },
      ],
      agentFiltered,
      filterAgents,
      testingId,
      testHost,
      directLabel,
      directColor,
      keyRule: (v) =>
        !!v || !!hostForm.value.has_ssh_key || "*Required for a new host",
      removeHost: (r) => confirmDelete(r, "host", deleteValidationHost),
      removeTemplate: (r) =>
        confirmDelete(r, "template", deleteValidationTemplate),
      req,
      range,
      agentRule: (v) =>
        /^[A-Za-z0-9]{10,64}$/.test(v || "") || "Not a valid agent id",
      nameRule: (v) =>
        /^[A-Za-z0-9._-]+$/.test(v || "") ||
        "Letters, digits, dot, dash, underscore",
      bridgeRule: (v) => /^vmbr\d+$/.test(v || "") || "Like vmbr9",
      hostColumns: [
        col("name", "Name"),
        col("mode", "Connection"),
        col("status", "SSH status"),
        col("node", "Node"),
        col("storage", "Storage"),
        col("bridge", "Bridge"),
        col("cidr", "Network"),
        col("max_concurrent", "Concurrent"),
        col("disk_quota_gb", "Quota (GB)"),
        col("enabled", "Enabled"),
        actions,
      ],
      templateColumns: [
        col("name", "Name"),
        col("host_label", "Host"),
        col("os", "OS"),
        col("template_vmid", "VM id"),
        col("cores", "Cores"),
        col("memory_mb", "Memory (MB)"),
        col("features_text", "Features"),
        col("enabled", "Enabled"),
        actions,
      ],
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
