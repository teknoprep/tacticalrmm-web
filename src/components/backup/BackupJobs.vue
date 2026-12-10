<template>
  <div>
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
        label="Add job"
        @click="edit(null)"
      />
      <q-space />
      <span class="text-caption bk-muted">
        What to back up, when, and where. Hosts are covered by scope, or picked
        on the Hosts tab.
      </span>
    </div>
    <div style="overflow-x: auto">
      <q-table
        dense
        flat
        class="bk-rows"
        :rows="filteredRows"
        :columns="columns"
        row-key="id"
        :loading="loading"
        :pagination="{ rowsPerPage: 50 }"
        no-data-label="No backup jobs yet — add a location first, then a job"
        @row-dblclick="(e, row) => rowDblClickTarget(e) && edit(row)"
      >
        <template v-slot:body-cell-name="props">
          <q-td :props="props">
            <span class="text-weight-medium">{{ props.row.name }}</span>
            <q-badge
              v-if="!props.row.enabled"
              color="grey-7"
              label="disabled"
              class="q-ml-xs"
            />
            <div class="text-caption bk-muted">
              {{ props.row.client_name
              }}{{ props.row.site_name ? ` / ${props.row.site_name}` : "" }}
            </div>
          </q-td>
        </template>
        <template v-slot:body-cell-scope="props">
          <q-td :props="props">
            {{ targetText(props.row) }}
            <div class="text-caption bk-muted">
              {{ osText(props.row.os_target) }}
            </div>
            <div class="q-mt-xs">
              <q-badge
                color="grey-7"
                :label="typeText(props.row.backuptype)"
                class="q-mr-xs"
              />
              <q-badge
                v-if="props.row.include_systemstate"
                color="positive"
                label="System state"
                data-test="systemstate-chip"
              >
                <q-tooltip
                  >Also takes a separate Windows system state snapshot (Windows
                  hosts only)</q-tooltip
                >
              </q-badge>
              <q-badge
                v-if="['all', 'selected'].includes(props.row.include_media)"
                color="indigo"
                label="Media"
                class="q-ml-xs"
                data-test="media-chip"
              >
                <q-tooltip>{{ mediaTip(props.row) }}</q-tooltip>
              </q-badge>
            </div>
          </q-td>
        </template>
        <template v-slot:body-cell-schedule="props">
          <q-td :props="props">
            {{ scheduleText(props.row) }}
            <div class="text-caption bk-muted">{{ props.row.timezone }}</div>
            <div class="text-caption bk-muted">
              Timeout: {{ timeoutText(props.row.timeout_minutes) }}
            </div>
          </q-td>
        </template>
        <template v-slot:body-cell-backend_name="props">
          <q-td :props="props">
            <q-icon
              :name="providerIcon(props.row.backend_provider)"
              size="xs"
              class="q-mr-xs"
            />
            {{ props.row.backend_name || "—" }}
          </q-td>
        </template>
        <template v-slot:body-cell-retention="props">
          <q-td :props="props">
            {{ props.row.keep_daily }}d / {{ props.row.keep_weekly }}w /
            {{ props.row.keep_monthly }}m
          </q-td>
        </template>
        <template v-slot:body-cell-health="props">
          <q-td :props="props">
            <a
              class="text-weight-medium q-mr-sm cursor-pointer"
              @click.stop="openHosts(props.row)"
              @dblclick.stop
              >{{ props.row.covered }} host(s)
              <q-tooltip>Show and set the hosts of this job</q-tooltip></a
            >
            <template v-for="(n, k) in props.row.health" :key="k">
              <q-badge
                v-if="n"
                :color="healthColor(k)"
                :label="`${n} ${k}`"
                class="q-mr-xs"
              />
            </template>
          </q-td>
        </template>
        <template v-slot:body-cell-actions="props">
          <q-td :props="props" class="bk-actions">
            <q-btn
              dense
              flat
              no-caps
              size="sm"
              icon="dns"
              label="Hosts"
              @click.stop="openHosts(props.row)"
              @dblclick.stop
            >
              <q-tooltip>Show and set the hosts of this job</q-tooltip>
            </q-btn>
            <q-btn dense flat size="sm" icon="edit" @click="edit(props.row)"
              ><q-tooltip>Edit</q-tooltip></q-btn
            >
            <q-btn
              dense
              flat
              size="sm"
              icon="content_copy"
              @click="copy(props.row)"
            >
              <q-tooltip>Duplicate</q-tooltip>
            </q-btn>
            <q-btn
              dense
              flat
              size="sm"
              icon="delete"
              color="negative"
              @click="remove(props.row)"
            >
              <q-tooltip>Delete</q-tooltip>
            </q-btn>
          </q-td>
        </template>
      </q-table>
    </div>
  </div>
</template>

<script>
import { fetchBackupPolicies, deleteBackupPolicy } from "@/api/backup";
import {
  healthColor,
  providerIcon,
  scheduleText,
  timeoutText,
  rowDblClickTarget,
} from "@/components/backup/backupFormat";
import BackupJobForm from "@/components/backup/BackupJobForm.vue";
import BackupJobHostsDialog from "@/components/backup/BackupJobHostsDialog.vue";

export default {
  name: "BackupJobs",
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
      columns: [
        {
          name: "name",
          label: "Job",
          field: "name",
          align: "left",
          sortable: true,
        },
        { name: "scope", label: "Covers", field: "target_mode", align: "left" },
        {
          name: "schedule",
          label: "Schedule",
          field: "schedule_time",
          align: "left",
          sortable: true,
        },
        {
          name: "backend_name",
          label: "Location",
          field: "backend_name",
          align: "left",
          sortable: true,
        },
        {
          name: "retention",
          label: "Keeps",
          field: "keep_daily",
          align: "left",
        },
        {
          name: "health",
          label: "Hosts",
          field: "covered",
          align: "left",
          sortable: true,
        },
        {
          name: "actions",
          label: "",
          field: "id",
          align: "right",
          style: "width: 140px; min-width: 140px",
          headerStyle: "width: 140px; min-width: 140px",
        },
      ],
    };
  },
  computed: {
    filteredRows() {
      const q = (this.search || "").trim().toLowerCase();
      if (!q) return this.rows;
      return this.rows.filter((r) =>
        [r.name, r.client_name, r.site_name, r.backend_name]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q)),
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
  methods: {
    rowDblClickTarget,
    healthColor,
    providerIcon,
    scheduleText,
    timeoutText,
    typeText(t) {
      return (
        { files: "Files", image: "Image", both: "Files and image" }[t] ||
        (t === "systemstate" ? "System state" : t)
      );
    },
    mediaTip(job) {
      return job.include_media === "all"
        ? "Also backs up every removable and network volume connected when the job runs (auto-detected each run)"
        : `Also backs up ${(job.media_paths || []).length} selected removable / network volume(s) when connected`;
    },
    osText(o) {
      return (
        {
          any: "Linux + Windows",
          linux: "Linux only",
          windows: "Windows only",
        }[o] || o
      );
    },
    targetText(j) {
      const base =
        j.target_mode === "servers"
          ? "All servers in scope"
          : "Selected hosts only";
      const extra = [];
      if (j.target_mode === "servers" && j.target_agents.length)
        extra.push(`+${j.target_agents.length}`);
      if (j.target_mode === "selected")
        extra.push(`${j.target_agents.length} picked`);
      if (j.exclude_agents.length)
        extra.push(`−${j.exclude_agents.length} excluded`);
      return extra.length ? `${base} (${extra.join(", ")})` : base;
    },
    async load() {
      this.loading = true;
      const p = {};
      if (this.site) p.site = this.site;
      else if (this.client) p.client = this.client;
      try {
        this.rows = await fetchBackupPolicies(p);
      } catch (e) {
        this.rows = [];
      } finally {
        this.loading = false;
      }
    },
    open(job) {
      this.$q
        .dialog({
          component: BackupJobForm,
          componentProps: {
            job,
            defaultClient: this.client ? Number(this.client) : null,
          },
        })
        .onOk(() => {
          this.load();
          this.$emit("changed");
        });
    },
    edit(row) {
      this.open(row);
    },
    openHosts(row) {
      this.$q
        .dialog({
          component: BackupJobHostsDialog,
          componentProps: {
            job: row,
            initialSearch: this.search || "",
            initialClient: this.client,
            initialSite: this.site,
          },
        })
        .onDismiss(() => {
          this.load();
          this.$emit("changed");
        });
    },
    copy(row) {
      const dup = {
        ...row,
        name: `${row.name} (copy)`,
        target_agents: [],
        exclude_agents: [],
      };
      delete dup.id;
      this.open(dup);
    },
    remove(row) {
      this.$q
        .dialog({
          title: `Delete job ${row.name}?`,
          message:
            "Its hosts stop being backed up. Existing backups and run history are kept; " +
            "the repositories stay on the location.",
          cancel: true,
          ok: { label: "Delete", color: "negative", flat: true },
        })
        .onOk(async () => {
          try {
            await deleteBackupPolicy(row.id);
            this.$q.notify({
              type: "positive",
              message: `${row.name} deleted`,
            });
            this.load();
            this.$emit("changed");
          } catch (e) {
            /* interceptor notifies */
          }
        });
    },
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
