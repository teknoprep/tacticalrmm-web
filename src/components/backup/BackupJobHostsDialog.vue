<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 980px; max-width: 95vw">
      <q-bar>
        Hosts for {{ job.name }}
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section class="q-pb-none text-caption bk-muted">
        <span class="text-weight-medium">{{ assignedCount }} assigned</span> /
        {{ hosts.length }} hosts
        <span v-if="changedIds.length"> · {{ changedIds.length }} changed</span
        >. Tick the hosts that should use this job, then Save. Hosts outside the
        job's client/site or OS cannot be changed here.
      </q-card-section>
      <q-card-section v-if="activeFilters.length" class="q-pb-none">
        <div class="text-caption">
          Filtered by: {{ activeFilters.join(" · ") }}
          <a class="cursor-pointer q-ml-sm text-primary" @click="clearAll"
            >Clear</a
          >
        </div>
      </q-card-section>
      <q-card-section class="q-pb-none">
        <div class="row items-center q-col-gutter-sm">
          <div class="col-12 col-sm-4">
            <q-input
              v-model="search"
              dense
              outlined
              clearable
              debounce="150"
              label="Search host, client, site, OS"
            >
              <template v-slot:prepend><q-icon name="search" /></template>
            </q-input>
          </div>
          <div class="col-4 col-sm-2">
            <q-select
              v-model="typeFilter"
              dense
              outlined
              emit-value
              map-options
              label="Type"
              :options="typeOptions"
            />
          </div>
          <div class="col-4 col-sm-2">
            <q-select
              v-model="osFilter"
              dense
              outlined
              emit-value
              map-options
              label="OS"
              :options="osOptions"
            />
          </div>
          <div class="col-4 col-sm-2">
            <q-select
              v-model="dockerFilter"
              dense
              outlined
              emit-value
              map-options
              label="Docker"
              :options="dockerOptions"
            />
          </div>
          <div class="col-4 col-sm-3">
            <q-select
              v-model="assignedFilter"
              dense
              outlined
              emit-value
              map-options
              label="Assigned"
              :options="assignedOptions"
            />
          </div>
        </div>
        <div class="row items-center q-gutter-sm q-mt-xs">
          <q-btn
            dense
            flat
            no-caps
            icon="done_all"
            label="Select all shown"
            :disable="loading || saving"
            @click="setShown(true)"
          />
          <q-btn
            dense
            flat
            no-caps
            icon="remove_done"
            label="Clear shown"
            :disable="loading || saving"
            @click="setShown(false)"
          />
          <q-space />
          <span class="text-caption bk-muted"
            >{{ filteredHosts.length }} shown</span
          >
        </div>
      </q-card-section>
      <q-card-section>
        <q-table
          dense
          flat
          row-key="agent_id"
          :rows="filteredHosts"
          :columns="columns"
          :loading="loading"
          :pagination="{ rowsPerPage: 0 }"
          :rows-per-page-options="[0]"
          hide-pagination
          virtual-scroll
          style="max-height: 50vh"
          :no-data-label="
            hosts.length
              ? 'No hosts match the filters'
              : 'No hosts in your scope'
          "
        >
          <template v-slot:body-cell-use="props">
            <q-td :props="props" auto-width>
              <q-checkbox
                dense
                :model-value="!!chosen[props.row.agent_id]"
                :disable="saving || !canToggle(props.row)"
                @update:model-value="(v) => (chosen[props.row.agent_id] = v)"
              />
            </q-td>
          </template>
          <template v-slot:body-cell-host="props">
            <q-td :props="props">
              <q-icon
                :name="
                  props.row.os === 'windows'
                    ? 'mdi-microsoft-windows'
                    : 'mdi-linux'
                "
                size="xs"
                class="q-mr-xs"
              />
              <span class="text-weight-medium">{{ props.row.host }}</span>
              <q-badge
                v-if="isChanged(props.row)"
                outline
                color="orange-9"
                class="q-ml-xs"
                label="changed"
              />
              <q-chip
                v-if="props.row.docker_detected"
                dense
                square
                outline
                color="grey-7"
                icon="mdi-docker"
                class="q-ml-xs"
                label="Docker"
              >
                <q-tooltip>Docker seen {{ dockerSeen(props.row) }}</q-tooltip>
              </q-chip>
              <div v-if="!canToggle(props.row)" class="text-caption bk-muted">
                {{ whyLocked(props.row) }}
              </div>
            </q-td>
          </template>
          <template v-slot:body-cell-custom="props">
            <q-td :props="props" auto-width>
              <q-btn
                dense
                flat
                no-caps
                size="sm"
                icon="tune"
                label="Customize"
                :disable="saving || !canCustomize(props.row)"
                @click="customize(props.row)"
              >
                <q-tooltip>
                  {{
                    canCustomize(props.row)
                      ? "Change this job for this host only"
                      : "Tick the host for this job first"
                  }}
                </q-tooltip>
              </q-btn>
            </q-td>
          </template>
          <template v-slot:body-cell-type="props">
            <q-td :props="props">
              <q-badge
                outline
                color="grey-7"
                :label="props.row.monitoring_type"
              />
            </q-td>
          </template>
        </q-table>
        <div v-if="loadError" class="text-negative q-mt-sm">
          Could not load the host list.
        </div>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn dense flat label="Cancel" v-close-popup />
        <q-btn
          dense
          flat
          label="Save"
          color="primary"
          :loading="saving"
          :disable="loading || !changedIds.length"
          @click="save"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, reactive, computed, onMounted } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import { useStore } from "vuex";
import { fetchBackupHosts, saveBackupHostJobs } from "@/api/backup";
import BackupHostJobOverride from "@/components/backup/BackupHostJobOverride.vue";

export default {
  name: "BackupJobHostsDialog",
  props: {
    job: { type: Object, required: true },
    initialSearch: { type: String, default: "" },
    initialClient: { type: [String, Number], default: null },
    initialSite: { type: [String, Number], default: null },
  },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();
    const $q = useQuasar();
    const store = useStore();

    const hosts = ref([]);
    const chosen = reactive({}); // agent_id -> in this job (desired)
    const original = reactive({}); // agent_id -> in this job (as loaded)
    const loading = ref(true);
    const loadError = ref(false);
    const saving = ref(false);

    // connected client/site = the web UI tree selection ("Client|id" / "Site|id")
    const tree = String(store.state.selectedTree || "");
    const treeId = tree.includes("|") ? tree.split("|")[1] : null;
    // a job that has a client is always restricted to that client's agents
    const jobClient = props.job.client ? String(props.job.client) : null;
    const clientScope = ref(
      jobClient ||
        props.initialClient ||
        (tree.startsWith("Client|") && treeId ? treeId : null),
    );
    const siteScope = ref(
      props.initialSite || (tree.startsWith("Site|") && treeId ? treeId : null),
    );
    const search = ref(props.initialSearch || "");
    const typeFilter = ref("all");
    const osFilter = ref("all");
    const assignedFilter = ref("all");
    const dockerFilter = ref("all");
    const dockerOptions = [
      { label: "Any", value: "all" },
      { label: "Docker only", value: "docker" },
    ];
    function dockerSeen(h) {
      return h.docker_seen_at
        ? new Date(h.docker_seen_at).toLocaleString()
        : "(date unknown)";
    }

    const typeOptions = [
      { label: "All", value: "all" },
      { label: "Server", value: "server" },
      { label: "Workstation", value: "workstation" },
    ];
    const osOptions = [
      { label: "All", value: "all" },
      { label: "Windows", value: "windows" },
      { label: "Linux", value: "linux" },
    ];
    const assignedOptions = [
      { label: "All", value: "all" },
      { label: "In this job", value: "in" },
      { label: "Not in this job", value: "out" },
    ];

    const columns = [
      { name: "use", label: "In job", field: "agent_id", align: "left" },
      {
        name: "host",
        label: "Host",
        field: "host",
        align: "left",
        sortable: true,
      },
      {
        name: "client",
        label: "Client",
        field: "client_name",
        align: "left",
        sortable: true,
      },
      {
        name: "site",
        label: "Site",
        field: "site_name",
        align: "left",
        sortable: true,
      },
      { name: "os", label: "OS", field: "os", align: "left", sortable: true },
      {
        name: "type",
        label: "Type",
        field: "monitoring_type",
        align: "left",
        sortable: true,
      },
      {
        name: "custom",
        label: "Host settings",
        field: "agent_id",
        align: "left",
      },
    ];

    function canToggle(h) {
      const j = props.job;
      if (j.client && j.client !== h.client) return false;
      if (j.site && j.site !== h.site) return false;
      if (j.os_target && j.os_target !== "any" && j.os_target !== h.os)
        return false;
      return true;
    }
    function whyLocked(h) {
      const j = props.job;
      if (j.client && j.client !== h.client) return "other client than the job";
      if (j.site && j.site !== h.site) return "other site than the job";
      return `job is ${j.os_target}-only`;
    }
    function canCustomize(h) {
      return (!!chosen[h.agent_id] || !!original[h.agent_id]) && canToggle(h);
    }
    function customize(h) {
      $q.dialog({
        component: BackupHostJobOverride,
        componentProps: {
          job: { id: props.job.id, name: props.job.name },
          host: { agent_id: h.agent_id, host: h.host, os: h.os },
          saved: !!original[h.agent_id],
        },
      });
    }
    function isChanged(h) {
      return !!chosen[h.agent_id] !== !!original[h.agent_id];
    }

    const scopeName = computed(() => {
      const h = hosts.value.find((x) =>
        siteScope.value
          ? String(x.site) === String(siteScope.value)
          : String(x.client) === String(clientScope.value),
      );
      if (siteScope.value)
        return h ? `site ${h.client_name} / ${h.site_name}` : "site";
      return h ? `client ${h.client_name}` : "client";
    });
    const activeFilters = computed(() => {
      const a = [];
      if (clientScope.value || siteScope.value) a.push(scopeName.value);
      if (typeFilter.value !== "all") a.push(`type ${typeFilter.value}`);
      if (osFilter.value !== "all") a.push(`OS ${osFilter.value}`);
      if (dockerFilter.value !== "all") a.push("Docker only");
      if (assignedFilter.value !== "all")
        a.push(assignedFilter.value === "in" ? "in this job" : "not in job");
      if ((search.value || "").trim()) a.push(`text '${search.value.trim()}'`);
      return a;
    });
    function clearAll() {
      clientScope.value = jobClient;
      siteScope.value = null;
      search.value = "";
      typeFilter.value = "all";
      osFilter.value = "all";
      dockerFilter.value = "all";
      assignedFilter.value = "all";
    }

    const filteredHosts = computed(() => {
      const q = (search.value || "").trim().toLowerCase();
      return hosts.value.filter((h) => {
        if (jobClient && String(h.client) !== jobClient) return false;
        if (siteScope.value) {
          if (String(h.site) !== String(siteScope.value)) return false;
        } else if (
          clientScope.value &&
          String(h.client) !== String(clientScope.value)
        )
          return false;
        if (
          typeFilter.value !== "all" &&
          h.monitoring_type !== typeFilter.value
        )
          return false;
        if (osFilter.value !== "all" && h.os !== osFilter.value) return false;
        if (dockerFilter.value === "docker" && !h.docker_detected) return false;
        if (assignedFilter.value === "in" && !chosen[h.agent_id]) return false;
        if (assignedFilter.value === "out" && chosen[h.agent_id]) return false;
        if (!q) return true;
        return [h.host, h.client_name, h.site_name, h.os, h.monitoring_type]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      });
    });
    const assignedCount = computed(
      () => hosts.value.filter((h) => chosen[h.agent_id]).length,
    );
    const changedIds = computed(() =>
      hosts.value.filter((h) => isChanged(h)).map((h) => h.agent_id),
    );

    function setShown(value) {
      for (const h of filteredHosts.value) {
        if (canToggle(h)) chosen[h.agent_id] = value;
      }
    }

    async function load() {
      loading.value = true;
      loadError.value = false;
      try {
        const rows = await fetchBackupHosts({ all: 1 });
        hosts.value = rows;
        for (const h of rows) {
          const inJob = (h.jobs || []).some((j) => j.id === props.job.id);
          chosen[h.agent_id] = inJob;
          original[h.agent_id] = inJob;
        }
      } catch (e) {
        loadError.value = true;
        hosts.value = [];
      } finally {
        loading.value = false;
      }
    }

    async function save() {
      saving.value = true;
      let ok = 0;
      let failed = 0;
      try {
        for (const h of hosts.value.filter((x) => isChanged(x))) {
          const ids = (h.jobs || [])
            .map((j) => j.id)
            .filter((id) => id !== props.job.id);
          if (chosen[h.agent_id]) ids.push(props.job.id);
          try {
            await saveBackupHostJobs(h.agent_id, ids);
            ok++;
          } catch (e) {
            failed++;
          }
        }
        await load();
        if (failed) {
          $q.notify({
            type: "negative",
            message: `${failed} host(s) failed to save, ${ok} updated. Failed hosts are still marked as changed.`,
          });
          // keep the user's choice for hosts that failed
        } else {
          $q.notify({
            type: "positive",
            message: ok ? `${ok} host(s) updated` : "No change",
          });
          onDialogOK();
        }
      } finally {
        saving.value = false;
      }
    }

    onMounted(load);

    return {
      dialogRef,
      onDialogHide,
      hosts,
      chosen,
      loading,
      loadError,
      saving,
      search,
      typeFilter,
      osFilter,
      assignedFilter,
      dockerFilter,
      dockerOptions,
      dockerSeen,
      typeOptions,
      osOptions,
      assignedOptions,
      columns,
      filteredHosts,
      activeFilters,
      clearAll,
      assignedCount,
      changedIds,
      canToggle,
      canCustomize,
      customize,
      whyLocked,
      isChanged,
      setShown,
      save,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
