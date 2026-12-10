<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 1100px; max-width: 95vw">
      <q-bar>
        Restore validation — AI templates
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section class="q-pb-none text-caption bk-muted">
        An AI template is a reusable instruction that judges a restored test VM,
        for example "check the server is online" or "check the files are there
        and nothing is corrupt". Pick one on a validation schedule. The AI is
        <b>advisory</b>: its answer is shown next to the verdict and can never
        change it. A run keeps the template as it was when the run started.
      </q-card-section>

      <q-card-section style="max-height: 70vh; overflow: auto">
        <div class="row items-center q-gutter-sm q-mb-xs">
          <q-btn dense flat icon="refresh" @click="load"
            ><q-tooltip>Refresh</q-tooltip></q-btn
          >
          <q-btn
            dense
            flat
            no-caps
            color="primary"
            icon="add"
            label="Add template"
            @click="edit(null)"
          />
        </div>
        <q-table
          dense
          flat
          :rows="rows"
          :columns="columns"
          row-key="id"
          :loading="loading"
          :pagination="{ rowsPerPage: 0 }"
          hide-bottom
          no-data-label="No AI templates yet"
          @row-dblclick="(e, row) => edit(row)"
        >
          <template v-slot:body-cell-scope="props">
            <q-td :props="props">{{
              props.row.scope === "global"
                ? "Global"
                : props.row.client_name || "Client"
            }}</q-td>
          </template>
          <template v-slot:body-cell-probes="props">
            <q-td :props="props">{{ (props.row.probes || []).length }}</q-td>
          </template>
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
                @click="edit(props.row)"
              />
              <q-btn
                dense
                flat
                size="sm"
                icon="delete"
                color="negative"
                @click="remove(props.row)"
              />
            </q-td>
          </template>
        </q-table>
      </q-card-section>
    </q-card>

    <!-- template editor -->
    <q-dialog v-model="open" persistent>
      <q-card style="width: 860px; max-width: 95vw">
        <q-bar>
          {{ form.id ? "Edit" : "Add" }} AI template<q-space /><q-btn
            dense
            flat
            icon="close"
            v-close-popup
          />
        </q-bar>
        <q-form @submit.prevent="save">
          <q-card-section
            class="bk-form"
            style="max-height: 72vh; overflow: auto"
          >
            <q-input
              outlined
              stack-label
              dense
              v-model="form.name"
              label="Name"
              hide-bottom-space
              :rules="[req]"
            />
            <q-select
              outlined
              stack-label
              dense
              v-model="form.client"
              :options="clientOptions"
              emit-value
              map-options
              label="Scope"
              hint="Global templates (all clients) can be changed by superusers only"
            />
            <q-input
              outlined
              stack-label
              dense
              v-model="form.description"
              label="Description"
            />
            <q-input
              outlined
              stack-label
              type="textarea"
              rows="9"
              v-model="form.prompt"
              label="Instruction for the AI"
              hide-bottom-space
              :rules="[req]"
              hint="Plain language. It can ask about: whether the server is online and booted, failed services, disk space, whether the restored files are present and a plausible number, hash mismatches (corruption), errors in the boot log, anything in a probe's output."
            />
            <div class="text-subtitle2 q-mt-sm">
              Probes — commands run inside the restored test VM
            </div>
            <q-banner dense rounded class="bg-orange-2 text-black">
              <template v-slot:avatar
                ><q-icon name="lock" color="orange-9"
              /></template>
              Commands must be <b>read-only</b>. They run through the guest
              agent with a time limit and their output is handed to the AI as
              evidence. Anything destructive (rm, mkfs, dd, mkswap, chmod/chown,
              systemctl disable/stop, reg delete, format, diskpart, shutdown,
              reboot, output redirection, pipes into sh/bash, command
              substitution) is <b>rejected</b> when you save and again by the
              runner. Write <code>{DATA}</code> for the folder where the
              restored files are mounted. Linux and Windows need separate
              templates: Linux probes run in <code>sh</code>, Windows probes in
              PowerShell.
            </q-banner>
            <div
              v-for="(p, i) in form.probes"
              :key="i"
              class="row q-col-gutter-sm items-start q-mt-xs"
            >
              <q-input
                class="col-12 col-sm-3"
                outlined
                stack-label
                dense
                v-model="p.label"
                label="Label"
                hide-bottom-space
                @update:model-value="autoId(p)"
              />
              <q-input
                class="col-12 col-sm-5"
                outlined
                stack-label
                dense
                v-model="p.cmd"
                label="Command (read-only)"
                hide-bottom-space
                :rules="[req, cmdRule]"
                input-style="font-family: monospace"
              />
              <q-input
                class="col-8 col-sm-2"
                outlined
                stack-label
                dense
                type="number"
                v-model.number="p.timeout"
                label="Timeout (s)"
                hide-bottom-space
                :rules="[range(1, 300)]"
              />
              <div class="col-4 col-sm-2 row no-wrap">
                <q-btn
                  dense
                  flat
                  size="sm"
                  icon="arrow_upward"
                  :disable="i === 0"
                  @click="move(i, -1)"
                />
                <q-btn
                  dense
                  flat
                  size="sm"
                  icon="arrow_downward"
                  :disable="i === form.probes.length - 1"
                  @click="move(i, 1)"
                />
                <q-btn
                  dense
                  flat
                  size="sm"
                  icon="delete"
                  color="negative"
                  @click="form.probes.splice(i, 1)"
                />
              </div>
            </div>
            <q-btn
              dense
              flat
              no-caps
              color="primary"
              icon="add"
              label="Add probe"
              class="q-mt-xs"
              @click="addProbe"
            />
            <div class="text-subtitle2 q-mt-sm">
              Evidence sent to the AI
              <span class="text-caption bk-muted"
                >(probe output is always included)</span
              >
            </div>
            <div class="row">
              <q-checkbox
                v-for="o in scopeOptions"
                :key="o.value"
                v-model="form.evidence_scope"
                :val="o.value"
                :label="o.label"
              />
            </div>
            <div class="row q-col-gutter-sm">
              <q-input
                class="col-12 col-sm-6"
                outlined
                stack-label
                dense
                v-model="form.model_hint"
                label="Model (optional)"
                hint="Blank = the model configured as default in AI settings"
              />
              <q-input
                class="col-12 col-sm-6"
                outlined
                stack-label
                dense
                type="number"
                v-model.number="form.max_output_bytes"
                label="Max output per probe (bytes)"
                hide-bottom-space
                :rules="[range(1000, 200000)]"
              />
            </div>
            <q-checkbox v-model="form.enabled" label="Enabled" />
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
  fetchAiTemplates,
  saveAiTemplate,
  deleteAiTemplate,
} from "@/api/backup";
import { fetchClients } from "@/api/clients";

// a quick client-side hint only; the server and the runner enforce the real deny-list
const OBVIOUS =
  /(^|[\s;&|(])(rm|rmdir|mkfs[\w.]*|dd|mkswap|shutdown|reboot|poweroff|halt|diskpart|format|del|chmod|chown|mv|cp)(\s|$)|>\s*[^\s&/]|\|\s*(ba|z)?sh\b|`|\$\(/i;
const SCOPES = [
  { value: "checks", label: "Check results" },
  { value: "file_counts", label: "File counts" },
  { value: "sample_hashes", label: "Sample hashes" },
  { value: "df", label: "Disk usage" },
  { value: "boot_log", label: "Boot / runner log" },
];
const col = (name, label, extra = {}) => ({
  name,
  label,
  field: name,
  align: "left",
  ...extra,
});
const slug = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);

export default {
  name: "BackupAiTemplates",
  emits: [...useDialogPluginComponent.emits],
  setup() {
    const { dialogRef, onDialogHide } = useDialogPluginComponent();
    const $q = useQuasar();
    const rows = ref([]);
    const clients = ref([]);
    const loading = ref(false);
    const saving = ref(false);
    const open = ref(false);
    const form = ref({ probes: [], evidence_scope: [] });

    async function load() {
      loading.value = true;
      try {
        rows.value = await fetchAiTemplates();
      } catch (e) {
        rows.value = [];
      } finally {
        loading.value = false;
      }
    }
    onMounted(async () => {
      load();
      try {
        clients.value = (await fetchClients()) || [];
      } catch (e) {
        /* interceptor notifies */
      }
    });
    const clientOptions = computed(() => [
      { label: "Global (all clients)", value: null },
      ...clients.value.map((c) => ({ label: c.name, value: c.id })),
    ]);

    function edit(r) {
      form.value = r
        ? {
            id: r.id,
            name: r.name,
            client: r.client,
            description: r.description,
            prompt: r.prompt,
            probes: (r.probes || []).map((p) => ({ ...p, _id: p.id })),
            evidence_scope: [...(r.evidence_scope || [])],
            model_hint: r.model_hint,
            max_output_bytes: r.max_output_bytes,
            enabled: r.enabled,
          }
        : {
            name: "",
            client: null,
            description: "",
            prompt: "",
            probes: [],
            evidence_scope: SCOPES.map((s) => s.value),
            model_hint: "",
            max_output_bytes: 60000,
            enabled: true,
          };
      open.value = true;
    }

    function addProbe() {
      form.value.probes.push({ id: "", label: "", cmd: "", timeout: 30 });
    }
    function move(i, d) {
      const a = form.value.probes;
      const [x] = a.splice(i, 1);
      a.splice(i + d, 0, x);
    }
    // the id is derived from the label while it is new; an existing probe keeps its id
    function autoId(p) {
      if (!p._id) p.id = slug(p.label);
    }
    function finalProbes() {
      const seen = new Set();
      return form.value.probes.map((p, i) => {
        let id = p.id || slug(p.label) || `probe_${i + 1}`;
        while (seen.has(id)) id = `${id}_${i + 1}`.slice(0, 40);
        seen.add(id);
        return {
          id,
          label: p.label || id,
          cmd: (p.cmd || "").trim(),
          timeout: p.timeout || 30,
        };
      });
    }

    async function save() {
      saving.value = true;
      try {
        const f = form.value;
        await saveAiTemplate({
          id: f.id,
          name: f.name,
          client: f.client,
          description: f.description,
          prompt: f.prompt,
          probes: finalProbes(),
          evidence_scope: f.evidence_scope,
          model_hint: f.model_hint || "",
          max_output_bytes: f.max_output_bytes,
          enabled: f.enabled,
        });
        open.value = false;
        $q.notify({ type: "positive", message: `${f.name} saved` });
        await load();
      } catch (e) {
        /* interceptor notifies (the server names the probe it refused) */
      } finally {
        saving.value = false;
      }
    }

    function remove(r) {
      $q.dialog({
        title: `Delete ${r.name}?`,
        message: "Refused while a schedule uses it. Past runs keep their copy.",
        cancel: true,
        ok: { label: "Delete", color: "negative", flat: true },
      }).onOk(async () => {
        try {
          await deleteAiTemplate(r.id);
          await load();
        } catch (e) {
          /* interceptor notifies */
        }
      });
    }

    return {
      dialogRef,
      onDialogHide,
      rows,
      loading,
      saving,
      open,
      form,
      clientOptions,
      scopeOptions: SCOPES,
      load,
      edit,
      save,
      remove,
      addProbe,
      move,
      autoId,
      req: (v) =>
        (v !== null && v !== undefined && String(v).trim().length > 0) ||
        "*Required",
      range: (lo, hi) => (v) =>
        (Number.isInteger(v) && v >= lo && v <= hi) || `${lo} to ${hi}`,
      cmdRule: (v) =>
        !OBVIOUS.test(v || "") ||
        "Looks destructive: probes must be read-only (the server will refuse it)",
      columns: [
        col("name", "Name", { sortable: true }),
        col("scope", "Scope"),
        col("description", "Description"),
        col("probes", "Probes"),
        col("in_use", "Schedules"),
        col("enabled", "Enabled"),
        {
          name: "actions",
          label: "",
          field: "id",
          align: "right",
          style: "width: 90px; min-width: 90px",
        },
      ],
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
