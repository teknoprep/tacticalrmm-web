<template>
  <div>
    <div class="row items-center q-gutter-sm q-mb-xs">
      <q-btn dense flat icon="refresh" @click="load"
        ><q-tooltip>Refresh</q-tooltip></q-btn
      >
      <q-toggle
        dense
        v-model="showAll"
        label="Show workstations too"
        @update:model-value="load"
      />
      <q-btn-toggle
        v-model="healthFilter"
        dense
        no-caps
        flat
        toggle-color="primary"
        :options="[
          { label: `All (${rows.length})`, value: '' },
          { label: 'Problems', value: 'problems' },
          { label: `Protected (${protectedCount})`, value: 'protected' },
          {
            label: `Unprotected (${rows.length - protectedCount})`,
            value: 'unprotected',
          },
        ]"
      />
      <q-space />
      <q-btn
        dense
        flat
        no-caps
        icon="play_arrow"
        label="Run selected now"
        :disable="!selected.length"
        @click="runSelected"
      />
    </div>
    <div style="overflow-x: auto">
      <q-table
        dense
        flat
        class="bk-rows"
        :rows="filteredRows"
        :columns="columns"
        row-key="agent_id"
        @row-dblclick="(e, row) => rowDblClickTarget(e) && edit(row)"
        selection="multiple"
        v-model:selected="selected"
        :loading="loading"
        :pagination="{ rowsPerPage: 50, sortBy: 'client_name' }"
        no-data-label="No hosts in this scope"
      >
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
              v-if="props.row.agent_status !== 'online'"
              outline
              color="grey"
              class="q-ml-xs"
              :label="props.row.agent_status"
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
            <div class="text-caption bk-muted">
              {{ props.row.client_name }} / {{ props.row.site_name }}
            </div>
          </q-td>
        </template>
        <template v-slot:body-cell-jobs="props">
          <q-td :props="props">
            <span v-if="!props.row.jobs.length" class="bk-muted"
              >not in any job</span
            >
            <q-chip
              v-for="j in props.row.jobs"
              :key="j.id"
              dense
              square
              clickable
              :class="{ 'text-strike': !j.enabled }"
              @dblclick.stop="openJob(j.id)"
            >
              <q-icon
                :name="healthIcon(j.enabled ? j.health : 'disabled')"
                :color="healthColor(j.enabled ? j.health : 'disabled')"
                size="1.25em"
                class="q-mr-xs"
              />
              {{ j.name }}
              <q-tooltip>{{
                (j.enabled
                  ? `${j.name}: ${j.health}`
                  : `${j.name}: job disabled`) +
                " — double-click to edit the job"
              }}</q-tooltip>
            </q-chip>
          </q-td>
        </template>
        <template v-slot:body-cell-health="props">
          <q-td :props="props">
            <q-badge
              :color="healthColor(props.row.health)"
              :label="props.row.health"
            />
          </q-td>
        </template>
        <template v-slot:body-cell-last="props">
          <q-td :props="props">
            <template v-if="props.row.last_run">
              <span :class="props.row.health === 'stale' ? 'text-orange' : ''">
                {{ humanAge(props.row.last_run.age_hours) }}
              </span>
              <span class="text-caption bk-muted">
                · {{ humanBytes(props.row.last_run.bytes_added) }} added
              </span>
              <div
                class="text-caption ellipsis"
                style="max-width: 380px"
                :class="
                  props.row.last_run.status === 'error'
                    ? 'text-negative'
                    : 'bk-muted'
                "
              >
                {{ props.row.last_run.message }}
              </div>
            </template>
            <span v-else class="bk-muted">never</span>
          </q-td>
        </template>
        <template v-slot:body-cell-actions="props">
          <q-td :props="props">
            <q-btn dense flat size="sm" icon="edit" @click="edit(props.row)">
              <q-tooltip>Choose which backup jobs cover this host</q-tooltip>
            </q-btn>
            <q-btn
              dense
              flat
              size="sm"
              icon="play_arrow"
              :disable="!props.row.jobs.length"
              @click="runOne(props.row)"
            >
              <q-tooltip>Run now</q-tooltip>
            </q-btn>
            <q-btn
              dense
              flat
              size="sm"
              icon="article"
              :disable="!props.row.last_run"
              @click="showLog(props.row.last_run)"
            >
              <q-tooltip>Last run log</q-tooltip>
            </q-btn>
          </q-td>
        </template>
      </q-table>
    </div>
  </div>
</template>

<script>
import {
  fetchBackupHosts,
  fetchBackupPolicy,
  runBackupNow,
} from "@/api/backup";
import {
  humanAge,
  humanBytes,
  healthColor,
  healthIcon,
  rowDblClickTarget,
} from "@/components/backup/backupFormat";
import BackupJobForm from "@/components/backup/BackupJobForm.vue";
import BackupHostForm from "@/components/backup/BackupHostForm.vue";
import BackupLogDialog from "@/components/backup/BackupLogDialog.vue";

export default {
  name: "BackupHosts",
  props: {
    client: { type: [String, Number], default: null },
    site: { type: [String, Number], default: null },
    search: { type: String, default: "" },
  },
  emits: ["changed"],
  data() {
    return {
      loading: false,
      showAll: false,
      healthFilter: "",
      rows: [],
      selected: [],
      columns: [
        {
          name: "host",
          label: "Host",
          field: "host",
          align: "left",
          sortable: true,
        },
        {
          name: "client_name",
          label: "Client",
          field: "client_name",
          align: "left",
          sortable: true,
        },
        {
          name: "jobs",
          label: "Backup jobs",
          field: (r) => r.jobs.length,
          align: "left",
          sortable: true,
        },
        {
          name: "health",
          label: "Health",
          field: "health",
          align: "left",
          sortable: true,
        },
        {
          name: "last",
          label: "Last backup",
          field: (r) => (r.last_run ? r.last_run.age_hours : 1e9),
          align: "left",
          sortable: true,
        },
        {
          name: "actions",
          label: "",
          field: "agent_id",
          align: "right",
          style: "width: 120px; min-width: 120px",
          headerStyle: "width: 120px; min-width: 120px",
        },
      ],
    };
  },
  computed: {
    protectedCount() {
      return this.rows.filter((r) => r.protected).length;
    },
    filteredRows() {
      const q = (this.search || "").trim().toLowerCase();
      return this.rows.filter((r) => {
        if (
          this.healthFilter === "problems" &&
          !["failing", "stale", "never", "warn"].includes(r.health)
        )
          return false;
        // one flag from the server decides both: Protected and Unprotected are exact complements
        if (this.healthFilter === "protected" && !r.protected) return false;
        if (this.healthFilter === "unprotected" && r.protected) return false;
        if (!q) return true;
        return [
          r.host,
          r.client_name,
          r.site_name,
          r.health,
          ...r.jobs.map((j) => j.name),
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      });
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
    dockerSeen(r) {
      return r.docker_seen_at
        ? new Date(r.docker_seen_at).toLocaleString()
        : "(date unknown)";
    },
    humanAge,
    humanBytes,
    healthColor,
    healthIcon,
    rowDblClickTarget,
    async openJob(id) {
      let job;
      try {
        job = await fetchBackupPolicy(id);
      } catch (e) {
        return; // the interceptor reports it
      }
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
    params() {
      const p = {};
      if (this.site) p.site = this.site;
      else if (this.client) p.client = this.client;
      if (this.showAll) p.all = 1;
      return p;
    },
    async load() {
      this.loading = true;
      try {
        this.rows = await fetchBackupHosts(this.params());
        const ids = new Set(this.rows.map((r) => r.agent_id));
        this.selected = this.selected.filter((s) => ids.has(s.agent_id));
      } catch (e) {
        this.rows = [];
      } finally {
        this.loading = false;
      }
    },
    edit(row) {
      this.$q
        .dialog({ component: BackupHostForm, componentProps: { host: row } })
        .onOk(() => {
          this.load();
          this.$emit("changed");
        });
    },
    showLog(run) {
      this.$q.dialog({
        component: BackupLogDialog,
        componentProps: { runId: run.id, title: run.host },
      });
    },
    async run(rows) {
      // one request per job, each with the hosts that job covers
      const byJob = {};
      for (const r of rows) {
        for (const j of r.jobs)
          (byJob[j.id] = byJob[j.id] || []).push(r.agent_id);
      }
      const results = [];
      for (const [jobId, ids] of Object.entries(byJob)) {
        results.push(...(await runBackupNow(Number(jobId), ids)));
      }
      if (!results.length) {
        this.$q.notify({
          type: "warning",
          message: "None of the selected hosts is in a backup job",
        });
        return;
      }
      this.$q.notify({
        type: results.every((r) => r.result === "sent") ? "positive" : "info",
        message: "Run now",
        caption: results.map((r) => `${r.host}: ${r.result}`).join(" · "),
        multiLine: true,
        timeout: 6000,
      });
      setTimeout(this.load, 1500);
    },
    runOne(row) {
      this.run([row]);
    },
    runSelected() {
      this.$q
        .dialog({
          title: "Run backups now",
          message: `Start every backup job on ${this.selected.length} host(s) now?`,
          cancel: true,
        })
        .onOk(() => this.run(this.selected));
    },
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
