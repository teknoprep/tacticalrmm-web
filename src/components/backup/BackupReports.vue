<template>
  <div>
    <div class="row items-center q-gutter-sm q-mb-xs">
      <q-btn dense flat icon="refresh" @click="load"
        ><q-tooltip>Refresh</q-tooltip></q-btn
      >
      <q-btn-toggle
        v-model="days"
        dense
        no-caps
        flat
        toggle-color="primary"
        :options="[
          { label: '7 days', value: 7 },
          { label: '30 days', value: 30 },
          { label: '90 days', value: 90 },
        ]"
      />
      <q-btn
        dense
        flat
        no-caps
        icon="download"
        label="CSV"
        :loading="downloading"
        @click="csv"
      />
      <q-space />
      <span v-if="rep" class="text-caption bk-muted">
        Success rate:
        <b>{{
          rep.totals.success_rate === null ? "—" : `${rep.totals.success_rate}%`
        }}</b>
        of runs in {{ rep.days }} days · protected data
        <b>{{ humanBytes(rep.totals.protected_bytes) }}</b>
      </span>
    </div>

    <div class="text-subtitle2 q-mt-sm">
      Needs attention
      <q-badge
        v-if="rep"
        :color="problems.length ? 'negative' : 'positive'"
        :label="problems.length"
      />
    </div>
    <div style="overflow-x: auto">
      <q-table
        dense
        flat
        :rows="problems"
        :columns="problemCols"
        row-key="key"
        class="bk-rows"
        @row-dblclick="(e, row) => rowDblClickTarget(e) && editHost(row)"
        :loading="loading"
        :pagination="{ rowsPerPage: 15 }"
        no-data-label="Nothing needs attention — every host in a job has a current, verified backup"
      >
        <template v-slot:body-cell-health="props">
          <q-td :props="props">
            <q-badge
              :color="healthColor(props.row.health)"
              :label="props.row.health"
            />
          </q-td>
        </template>
        <template v-slot:body-cell-last_good="props">
          <q-td :props="props">{{ when(props.row.last_good) }}</q-td>
        </template>
      </q-table>
    </div>

    <div class="text-subtitle2 q-mt-md">By client</div>
    <div style="overflow-x: auto">
      <q-table
        dense
        flat
        :rows="clients"
        :columns="clientCols"
        row-key="client"
        :loading="loading"
        :pagination="{ rowsPerPage: 25, sortBy: 'client_name' }"
        no-data-label="No client has hosts in a backup job yet"
      >
        <template v-slot:body-cell-ok="props">
          <q-td :props="props">
            <span
              :class="
                props.row.ok + props.row.warn === props.row.hosts
                  ? 'text-positive'
                  : ''
              "
            >
              {{ props.row.ok + props.row.warn }} / {{ props.row.hosts }}
            </span>
          </q-td>
        </template>
        <template v-slot:body-cell-problems="props">
          <q-td :props="props">
            <q-badge
              v-if="props.row.failing"
              color="negative"
              :label="`${props.row.failing} failing`"
              class="q-mr-xs"
            />
            <q-badge
              v-if="props.row.stale"
              color="deep-orange-9"
              :label="`${props.row.stale} stale`"
              class="q-mr-xs"
            />
            <q-badge
              v-if="props.row.never"
              color="grey-7"
              :label="`${props.row.never} never`"
              class="q-mr-xs"
            />
            <q-badge
              v-if="props.row.servers_unprotected"
              color="grey-7"
              :label="`${props.row.servers_unprotected} servers in no job`"
            />
          </q-td>
        </template>
        <template v-slot:body-cell-success_rate="props">
          <q-td :props="props">{{
            props.row.success_rate === null ? "—" : `${props.row.success_rate}%`
          }}</q-td>
        </template>
        <template v-slot:body-cell-protected_bytes="props">
          <q-td :props="props">{{
            humanBytes(props.row.protected_bytes)
          }}</q-td>
        </template>
        <template v-slot:body-cell-last_failure="props">
          <q-td :props="props" class="ellipsis" style="max-width: 360px">
            <template v-if="props.row.last_failure">
              {{ props.row.last_failure.host }}:
              {{ props.row.last_failure.message }}
              <q-tooltip max-width="500px">
                {{ when(props.row.last_failure.at) }} —
                {{ props.row.last_failure.job }}<br />
                {{ props.row.last_failure.message }}
              </q-tooltip>
            </template>
          </q-td>
        </template>
      </q-table>
    </div>

    <div class="row items-center q-mt-md">
      <div class="text-subtitle2">Email reports &amp; alerts</div>
      <q-btn
        dense
        flat
        no-caps
        color="primary"
        icon="add"
        label="Add"
        class="q-ml-sm"
        @click="editRule(null)"
      />
      <q-space />
      <span class="text-caption bk-muted"
        >Failure alerts go out within a minute; reports on their schedule.</span
      >
    </div>
    <div style="overflow-x: auto">
      <q-table
        dense
        flat
        :rows="rules"
        :columns="ruleCols"
        row-key="id"
        class="bk-rows"
        :loading="loadingRules"
        @row-dblclick="(e, row) => rowDblClickTarget(e) && editRule(row)"
        hide-pagination
        :pagination="{ rowsPerPage: 0 }"
        no-data-label="Nobody is emailed about backups yet — add a report"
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
          </q-td>
        </template>
        <template v-slot:body-cell-recipients="props">
          <q-td :props="props">{{ props.row.recipients.join(", ") }}</q-td>
        </template>
        <template v-slot:body-cell-what="props">
          <q-td :props="props">
            <q-badge
              v-if="props.row.failures"
              color="negative"
              outline
              label="failures"
              class="q-mr-xs"
            />
            <q-badge
              v-if="props.row.digest"
              color="primary"
              outline
              :label="digestText(props.row)"
            />
          </q-td>
        </template>
        <template v-slot:body-cell-last="props">
          <q-td :props="props" class="ellipsis" style="max-width: 300px">
            <span v-if="props.row.last_sent">{{
              when(props.row.last_sent)
            }}</span>
            <span class="text-caption bk-muted q-ml-xs">{{
              props.row.last_result
            }}</span>
            <q-tooltip v-if="props.row.last_result">{{
              props.row.last_result
            }}</q-tooltip>
          </q-td>
        </template>
        <template v-slot:body-cell-actions="props">
          <q-td :props="props" class="bk-actions">
            <q-btn
              dense
              flat
              size="sm"
              icon="send"
              :loading="sending === props.row.id"
              @click="send(props.row)"
            >
              <q-tooltip>Send the report now</q-tooltip>
            </q-btn>
            <q-btn dense flat size="sm" icon="edit" @click="editRule(props.row)"
              ><q-tooltip>Edit</q-tooltip></q-btn
            >
            <q-btn
              dense
              flat
              size="sm"
              icon="delete"
              color="negative"
              @click="removeRule(props.row)"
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
import {
  fetchBackupReport,
  downloadBackupReportCsv,
  fetchBackupNotify,
  deleteBackupNotify,
  sendBackupNotify,
  fetchBackupHosts,
} from "@/api/backup";
import {
  healthColor,
  humanBytes,
  DAYS,
  rowDblClickTarget,
} from "@/components/backup/backupFormat";
import BackupHostForm from "@/components/backup/BackupHostForm.vue";
import BackupNotifyForm from "@/components/backup/BackupNotifyForm.vue";

export default {
  name: "BackupReports",
  props: {
    client: { type: [String, Number], default: null },
    site: { type: [String, Number], default: null },
    search: { type: String, default: "" },
  },
  data() {
    return {
      days: 7,
      rep: null,
      loading: false,
      downloading: false,
      rules: [],
      loadingRules: false,
      sending: null,
      problemCols: [
        {
          name: "health",
          label: "Status",
          field: "health",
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
          name: "host",
          label: "Host",
          field: "host",
          align: "left",
          sortable: true,
        },
        {
          name: "job",
          label: "Job",
          field: "job",
          align: "left",
          sortable: true,
        },
        {
          name: "last_good",
          label: "Last good backup",
          field: "last_good",
          align: "left",
          sortable: true,
        },
        {
          name: "message",
          label: "Detail",
          field: "message",
          align: "left",
          classes: "ellipsis",
          style: "max-width: 420px",
        },
      ],
      clientCols: [
        {
          name: "client_name",
          label: "Client",
          field: "client_name",
          align: "left",
          sortable: true,
        },
        {
          name: "ok",
          label: "Protected",
          field: (r) => r.ok + r.warn,
          align: "left",
          sortable: true,
        },
        {
          name: "problems",
          label: "Problems",
          field: (r) => r.failing + r.stale + r.never,
          align: "left",
          sortable: true,
        },
        {
          name: "success_rate",
          label: "Run success",
          field: "success_rate",
          align: "left",
          sortable: true,
        },
        {
          name: "protected_bytes",
          label: "Protected data",
          field: "protected_bytes",
          align: "left",
          sortable: true,
        },
        {
          name: "last_failure",
          label: "Latest failure",
          field: "last_failure",
          align: "left",
        },
      ],
      ruleCols: [
        { name: "name", label: "Name", field: "name", align: "left" },
        {
          name: "client_name",
          label: "Covers",
          field: "client_name",
          align: "left",
        },
        {
          name: "recipients",
          label: "Recipients",
          field: "recipients",
          align: "left",
        },
        { name: "what", label: "Sends", field: "digest", align: "left" },
        { name: "last", label: "Last sent", field: "last_sent", align: "left" },
        {
          name: "actions",
          label: "",
          field: "id",
          align: "right",
          style: "width: 120px; min-width: 120px",
          headerStyle: "width: 120px; min-width: 120px",
        },
      ],
    };
  },
  computed: {
    params() {
      if (this.site) return { site: this.site };
      if (this.client) return { client: this.client };
      return {};
    },
    q() {
      return (this.search || "").trim().toLowerCase();
    },
    problems() {
      const rows = ((this.rep && this.rep.problems) || []).map((p, i) => ({
        ...p,
        key: i,
      }));
      if (!this.q) return rows;
      return rows.filter((p) =>
        [p.client_name, p.host, p.job, p.health, p.message].some((v) =>
          String(v || "")
            .toLowerCase()
            .includes(this.q),
        ),
      );
    },
    clients() {
      const rows = (this.rep && this.rep.clients) || [];
      if (!this.q) return rows;
      return rows.filter((c) => c.client_name.toLowerCase().includes(this.q));
    },
  },
  watch: {
    days() {
      this.load();
    },
    params() {
      this.load();
      this.loadRules();
    },
  },
  mounted() {
    this.load();
    this.loadRules();
  },
  methods: {
    healthColor,
    humanBytes,
    when(v) {
      return v ? new Date(v).toLocaleString() : "never";
    },
    digestText(r) {
      const d = r.digest_days || [];
      let days;
      if (d.length === 7) days = "daily";
      else if (d.length === 5 && [0, 1, 2, 3, 4].every((x) => d.includes(x)))
        days = "weekdays";
      else days = d.map((x) => DAYS[x]).join(" ");
      return `report ${days} ${r.digest_time}${r.only_problems ? " (problems only)" : ""}`;
    },
    async load() {
      this.loading = true;
      try {
        this.rep = await fetchBackupReport({ ...this.params, days: this.days });
      } catch (e) {
        this.rep = null;
      } finally {
        this.loading = false;
      }
    },
    async loadRules() {
      this.loadingRules = true;
      try {
        this.rules = await fetchBackupNotify(
          this.client ? { client: this.client } : {},
        );
      } catch (e) {
        this.rules = [];
      } finally {
        this.loadingRules = false;
      }
    },
    async csv() {
      this.downloading = true;
      try {
        const blob = await downloadBackupReportCsv({
          ...this.params,
          days: this.days,
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `backup-report-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (e) {
        /* interceptor notifies */
      } finally {
        this.downloading = false;
      }
    },
    rowDblClickTarget,
    async editHost(problem) {
      let host;
      try {
        const hosts = await fetchBackupHosts(this.params);
        host = hosts.find((h) => h.agent_id === problem.agent_id);
      } catch (e) {
        return; // the interceptor reports it
      }
      if (!host) return;
      this.$q
        .dialog({ component: BackupHostForm, componentProps: { host } })
        .onOk(() => this.load());
    },
    editRule(row) {
      this.$q
        .dialog({
          component: BackupNotifyForm,
          componentProps: {
            rule: row,
            defaultClient: this.client ? Number(this.client) : null,
          },
        })
        .onOk(() => this.loadRules());
    },
    removeRule(row) {
      this.$q
        .dialog({
          title: `Delete ${row.name}?`,
          message:
            "Its recipients will no longer get backup reports or failure alerts.",
          cancel: true,
          ok: { label: "Delete", color: "negative", flat: true },
        })
        .onOk(async () => {
          try {
            await deleteBackupNotify(row.id);
            this.loadRules();
          } catch (e) {
            /* interceptor notifies */
          }
        });
    },
    async send(row) {
      this.sending = row.id;
      try {
        const r = await sendBackupNotify(row.id);
        this.$q.notify({
          type: r.ok ? "positive" : "warning",
          message: r.result,
        });
      } catch (e) {
        /* interceptor notifies */
      } finally {
        this.sending = null;
        this.loadRules();
      }
    },
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
