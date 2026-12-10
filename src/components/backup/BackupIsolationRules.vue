<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 1100px; max-width: 95vw">
      <q-bar>
        Restore validation — isolation rules
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section class="q-pb-none text-caption bk-muted">
        A rule is the list of addresses a validation VM may reach. It is applied
        automatically on the Proxmox host when the VM is created; nothing has to
        be set up by hand. Host names are resolved on the Proxmox host at run
        time. A run keeps the rule as it was when the run started.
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
            label="Add rule"
            @click="edit(null)"
          />
        </div>
        <q-table
          dense
          flat
          :rows="rules"
          :columns="columns"
          row-key="id"
          :loading="loading"
          :pagination="{ rowsPerPage: 0 }"
          hide-bottom
          no-data-label="No isolation rules yet"
          @row-dblclick="(e, row) => edit(row)"
        >
          <template v-slot:body-cell-name="props">
            <q-td :props="props">
              {{ props.row.name }}
              <q-chip
                v-if="isDefault(props.row)"
                dense
                square
                color="primary"
                text-color="white"
                label="default"
              >
                <q-tooltip
                  >Created from the host's former RMM hosts and DNS servers
                  (migration)</q-tooltip
                >
              </q-chip>
            </q-td>
          </template>
          <template v-slot:body-cell-scope="props">
            <q-td :props="props">
              {{
                props.row.scope === "global"
                  ? "Global"
                  : props.row.client_name || "Client"
              }}
            </q-td>
          </template>
          <template v-slot:body-cell-allow_ips="props">
            <q-td :props="props" class="bk-chips">
              <q-chip
                v-for="v in props.row.allow_ips"
                :key="v"
                dense
                square
                :label="v"
              />
            </q-td>
          </template>
          <template v-slot:body-cell-allow_hosts="props">
            <q-td :props="props" class="bk-chips">
              <q-chip
                v-for="v in props.row.allow_hosts"
                :key="v"
                dense
                square
                :label="v"
              />
            </q-td>
          </template>
          <template v-slot:body-cell-ports="props">
            <q-td :props="props">{{ portsText(props.row.allow_ports) }}</q-td>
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

    <!-- rule editor -->
    <q-dialog v-model="open" persistent>
      <q-card style="width: 640px; max-width: 95vw">
        <q-bar>
          {{ form.id ? "Edit" : "Add" }} isolation rule<q-space /><q-btn
            dense
            flat
            icon="close"
            v-close-popup
          />
        </q-bar>
        <q-form @submit.prevent="save">
          <q-card-section
            class="bk-form"
            style="max-height: 70vh; overflow: auto"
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
              hint="Global rules (all clients) can be changed by superusers only"
            />
            <q-input
              outlined
              stack-label
              dense
              v-model="form.description"
              label="Description"
            />
            <q-select
              outlined
              stack-label
              dense
              multiple
              use-chips
              use-input
              hide-dropdown-icon
              input-debounce="0"
              new-value-mode="add-unique"
              v-model="form.allow_ips"
              label="Allowed IPs"
              hint="IPv4 address or CIDR (/8 or narrower). Type, then Enter or comma."
              @new-value="addIp"
            />
            <q-select
              outlined
              stack-label
              dense
              multiple
              use-chips
              use-input
              hide-dropdown-icon
              input-debounce="0"
              new-value-mode="add-unique"
              v-model="form.allow_hosts"
              label="Allowed hosts"
              hint="Host names, resolved on the Proxmox host when the run starts. A name that resolves to nothing fails the run."
              @new-value="addHost"
            />
            <q-select
              outlined
              stack-label
              dense
              multiple
              use-chips
              use-input
              hide-dropdown-icon
              input-debounce="0"
              new-value-mode="add-unique"
              v-model="form.allow_ports"
              label="Allowed ports"
              hint="proto/port, e.g. tcp/443 or udp/53"
              @new-value="addPort"
            />
            <q-input
              outlined
              stack-label
              dense
              type="textarea"
              autogrow
              v-model="form.note"
              label="Note"
            />
            <q-checkbox v-model="form.enabled" label="Enabled" />
            <div class="text-caption bk-muted">
              Effective allow list:
              <div v-for="l in preview" :key="l">
                <code>{{ l }}</code>
              </div>
              <span v-if="!preview.length">nothing yet</span>
            </div>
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
  fetchIsolationRules,
  saveIsolationRule,
  deleteIsolationRule,
} from "@/api/backup";
import { fetchClients } from "@/api/clients";

const DEFAULT_PORTS = ["udp/53", "tcp/443", "tcp/53"];
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?$/;
const HOST =
  /^(?=.{1,253}$)([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)*[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const PORT = /^(tcp|udp)\/\d{1,5}$/;
const tokens = (v) =>
  String(v || "")
    .split(/[,\s]+/)
    .map((x) => x.trim())
    .filter(Boolean);
const col = (name, label, extra = {}) => ({
  name,
  label,
  field: name,
  align: "left",
  ...extra,
});

export default {
  name: "BackupIsolationRules",
  emits: [...useDialogPluginComponent.emits],
  setup() {
    const { dialogRef, onDialogHide } = useDialogPluginComponent();
    const $q = useQuasar();
    const rules = ref([]);
    const clients = ref([]);
    const loading = ref(false);
    const saving = ref(false);
    const open = ref(false);
    const form = ref({});

    async function load() {
      loading.value = true;
      try {
        rules.value = await fetchIsolationRules();
      } catch (e) {
        rules.value = [];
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
    const portsText = (p) =>
      (p || []).map((x) => `${x.proto}/${x.port}`).join(", ");
    const isDefault = (r) => r.name.startsWith("Default (DNS + RMM)");

    function edit(r) {
      form.value = r
        ? {
            id: r.id,
            name: r.name,
            client: r.client,
            description: r.description,
            allow_ips: [...r.allow_ips],
            allow_hosts: [...r.allow_hosts],
            allow_ports: (r.allow_ports || []).map(
              (p) => `${p.proto}/${p.port}`,
            ),
            note: r.note,
            enabled: r.enabled,
          }
        : {
            name: "",
            client: null,
            description: "",
            allow_ips: [],
            allow_hosts: [],
            allow_ports: [...DEFAULT_PORTS],
            note: "",
            enabled: true,
          };
      open.value = true;
    }

    // chip inputs: split on comma / space, validate each entry, drop the bad ones with a message
    function addChips(val, done, ok, what, field) {
      const good = [];
      for (const t of tokens(val)) {
        if (ok(t)) good.push(t);
        else $q.notify({ type: "negative", message: `Not ${what}: ${t}` });
      }
      const cur = form.value[field] || [];
      good.forEach((g) => {
        if (!cur.includes(g)) cur.push(g);
      });
      done(undefined);
      form.value[field] = [...cur];
    }
    const addIp = (v, done) =>
      addChips(
        v,
        done,
        (t) => IPV4.test(t),
        "an IPv4 address or CIDR",
        "allow_ips",
      );
    const addHost = (v, done) =>
      addChips(
        v,
        done,
        (t) => HOST.test(t) && !IPV4.test(t),
        "a host name",
        "allow_hosts",
      );
    const addPort = (v, done) =>
      addChips(
        v.toLowerCase(),
        done,
        (t) => PORT.test(t) && Number(t.split("/")[1]) <= 65535,
        "proto/port (tcp/443)",
        "allow_ports",
      );

    const preview = computed(() => {
      const ports = (form.value.allow_ports || []).join(",") || "no ports";
      return [
        ...(form.value.allow_ips || []),
        ...(form.value.allow_hosts || []),
      ].map((d) => `${d} -> ${ports}`);
    });

    async function save() {
      const f = form.value;
      if (!f.allow_ips.length && !f.allow_hosts.length) {
        $q.notify({
          type: "negative",
          message: "Allow at least one IP or host name",
        });
        return;
      }
      saving.value = true;
      try {
        await saveIsolationRule({
          ...f,
          allow_ports: f.allow_ports.map((p) => {
            const [proto, port] = p.split("/");
            return { proto, port: Number(port) };
          }),
        });
        open.value = false;
        $q.notify({ type: "positive", message: `${f.name} saved` });
        await load();
      } catch (e) {
        /* interceptor notifies */
      } finally {
        saving.value = false;
      }
    }

    function remove(r) {
      $q.dialog({
        title: `Delete ${r.name}?`,
        message: "Refused while a schedule uses the rule. Past runs keep it.",
        cancel: true,
        ok: { label: "Delete", color: "negative", flat: true },
      }).onOk(async () => {
        try {
          await deleteIsolationRule(r.id);
          await load();
        } catch (e) {
          /* interceptor notifies */
        }
      });
    }

    return {
      dialogRef,
      onDialogHide,
      rules,
      loading,
      saving,
      open,
      form,
      clientOptions,
      portsText,
      isDefault,
      preview,
      load,
      edit,
      save,
      remove,
      addIp,
      addHost,
      addPort,
      req: (v) =>
        (v !== null && v !== undefined && String(v).trim().length > 0) ||
        "*Required",
      columns: [
        col("name", "Name", { sortable: true }),
        col("scope", "Scope"),
        col("allow_ips", "Allowed IPs"),
        col("allow_hosts", "Allowed hosts"),
        col("ports", "Ports"),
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
