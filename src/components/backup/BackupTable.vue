<template>
  <div>
    <div class="row q-col-gutter-sm q-mb-sm">
      <div class="col" v-for="c in cards" :key="c.label">
        <q-card flat bordered>
          <q-card-section class="q-py-xs">
            <div class="text-caption bk-muted text-uppercase">
              {{ c.label }}
            </div>
            <div class="text-h6" :class="c.cls">{{ c.value }}</div>
          </q-card-section>
        </q-card>
      </div>
    </div>

    <q-tabs
      v-model="sub"
      dense
      no-caps
      inline-label
      align="left"
      active-color="primary"
      indicator-color="primary"
      class="bk-muted"
    >
      <q-tab name="hosts" icon="dns" label="Hosts" />
      <q-tab name="jobs" icon="event_repeat" label="Backup Jobs" />
      <q-tab name="locations" icon="storage" label="Backup Locations" />
      <q-tab name="history" icon="history" label="History" />
      <q-tab
        name="restores"
        icon="settings_backup_restore"
        label="Restore Jobs"
      />
      <q-tab name="validation" icon="verified" label="Restore Validation" />
      <q-tab name="reports" icon="assessment" label="Reports" />
    </q-tabs>
    <q-separator />

    <q-tab-panels v-model="sub" keep-alive animated class="q-pt-sm">
      <q-tab-panel name="hosts" class="q-pa-none">
        <BackupHosts
          :client="client"
          :site="site"
          :search="search"
          @changed="refresh"
        />
      </q-tab-panel>
      <q-tab-panel name="jobs" class="q-pa-none">
        <BackupJobs
          :client="client"
          :site="site"
          :search="search"
          @changed="refresh"
        />
      </q-tab-panel>
      <q-tab-panel name="locations" class="q-pa-none">
        <BackupLocations :client="client" :search="search" @changed="refresh" />
      </q-tab-panel>
      <q-tab-panel name="history" class="q-pa-none">
        <BackupRuns
          :client="client"
          :site="site"
          :search="search"
          :stale="summary.stale_after_hours"
        />
      </q-tab-panel>
      <q-tab-panel name="restores" class="q-pa-none">
        <BackupRestores :client="client" :search="search" />
      </q-tab-panel>
      <q-tab-panel name="validation" class="q-pa-none">
        <BackupValidations :client="client" :search="search" />
      </q-tab-panel>
      <q-tab-panel name="reports" class="q-pa-none">
        <BackupReports :client="client" :site="site" :search="search" />
      </q-tab-panel>
    </q-tab-panels>
  </div>
</template>

<script>
import { fetchBackupSummary } from "@/api/backup";
import BackupHosts from "@/components/backup/BackupHosts.vue";
import BackupJobs from "@/components/backup/BackupJobs.vue";
import BackupLocations from "@/components/backup/BackupLocations.vue";
import BackupRuns from "@/components/backup/BackupRuns.vue";
import BackupRestores from "@/components/backup/BackupRestores.vue";
import BackupReports from "@/components/backup/BackupReports.vue";
import BackupValidations from "@/components/backup/BackupValidations.vue";

export default {
  name: "BackupTable",
  components: {
    BackupHosts,
    BackupJobs,
    BackupLocations,
    BackupRuns,
    BackupRestores,
    BackupReports,
    BackupValidations,
  },
  props: {
    client: { type: [String, Number], default: null },
    site: { type: [String, Number], default: null },
    search: { type: String, default: "" },
  },
  data() {
    return {
      sub: localStorage.getItem("backupSubTab") || "hosts",
      summary: {
        hosts: 0,
        protected: 0,
        stale: 0,
        failing: 0,
        running: 0,
        jobs: 0,
        locations: 0,
        stale_after_hours: 50,
      },
    };
  },
  computed: {
    cards() {
      const s = this.summary;
      return [
        { label: "Hosts in a job", value: s.hosts, cls: "" },
        {
          label: "Protected",
          value: s.protected,
          cls: s.protected ? "text-positive" : "",
        },
        {
          label: `Stale (>${s.stale_after_hours}h)`,
          value: s.stale,
          cls: s.stale ? "text-orange" : "",
        },
        {
          label: "Failing",
          value: s.failing,
          cls: s.failing ? "text-negative" : "",
        },
        { label: "Jobs", value: s.jobs, cls: "" },
        { label: "Locations", value: s.locations, cls: "" },
      ];
    },
  },
  watch: {
    sub(v) {
      localStorage.setItem("backupSubTab", v);
    },
    client() {
      this.refresh();
    },
    site() {
      this.refresh();
    },
  },
  mounted() {
    this.refresh();
  },
  methods: {
    async refresh() {
      const p = {};
      if (this.site) p.site = this.site;
      else if (this.client) p.client = this.client;
      try {
        this.summary = await fetchBackupSummary(p);
      } catch (e) {
        /* the interceptor already reported it */
      }
    },
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
