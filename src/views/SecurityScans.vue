<template>
  <div class="q-px-sm q-pt-xs">
    <div class="row q-col-gutter-sm q-mb-sm">
      <div class="col" v-for="c in cards" :key="c.label">
        <q-card class="sec-card" flat bordered>
          <q-card-section class="q-py-xs">
            <div class="text-caption sec-muted text-uppercase">{{ c.label }}</div>
            <div class="text-h6" :class="c.cls">{{ c.value }}</div>
          </q-card-section>
        </q-card>
      </div>
    </div>

    <div class="text-caption q-mb-xs" :class="worker.alive ? 'sec-muted' : 'text-negative'">
      <q-icon :name="worker.alive ? 'check_circle' : 'warning'" :color="worker.alive ? 'positive' : 'negative'" />
      <template v-if="worker.alive">Worker online — queued and scheduled scans will run.</template>
      <template v-else>Worker offline — queued and scheduled scans will not start until it is back.</template>
    </div>

    <q-tabs
      v-model="sub"
      dense
      no-caps
      inline-label
      align="left"
      active-color="primary"
      indicator-color="primary"
      class="sec-muted"
    >
      <q-tab name="ask" icon="forum" label="Ask AI" />
      <q-tab name="plans" icon="playlist_play" label="Scan Plans" />
      <q-tab name="findings" icon="report_problem" label="Findings" />
      <q-tab name="history" icon="history" label="History" />
      <q-tab name="reports" icon="description" label="Reports" />
      <q-tab name="scopes" icon="verified_user" label="Scopes" />
      <q-tab name="settings" icon="tune" label="Settings" />
    </q-tabs>
    <q-separator />

    <q-tab-panels v-model="sub" keep-alive animated class="q-pt-sm">
      <q-tab-panel name="ask" class="q-pa-none">
        <SecurityChat :client="client" :site="site" />
      </q-tab-panel>
      <q-tab-panel name="plans" class="q-pa-none">
        <SecurityPlans :client="client" :site="site" :search="search" @changed="refresh" />
      </q-tab-panel>
      <q-tab-panel name="findings" class="q-pa-none">
        <SecurityFindings :client="client" :site="site" :search="search" @changed="refresh" />
      </q-tab-panel>
      <q-tab-panel name="history" class="q-pa-none">
        <SecurityRuns :client="client" :site="site" :search="search" />
      </q-tab-panel>
      <q-tab-panel name="reports" class="q-pa-none">
        <SecurityReports :client="client" :site="site" :search="search" />
      </q-tab-panel>
      <q-tab-panel name="scopes" class="q-pa-none">
        <SecurityScopes :client="client" :site="site" :search="search" @changed="refresh" />
      </q-tab-panel>
      <q-tab-panel name="settings" class="q-pa-none">
        <SecuritySettings />
      </q-tab-panel>
    </q-tab-panels>
  </div>
</template>

<script>
import { fetchSecurityOverview } from "@/api/security";
import { ago, scopeParams } from "@/components/security/securityFormat";
import SecurityChat from "@/components/security/SecurityChat.vue";
import SecurityPlans from "@/components/security/SecurityPlans.vue";
import SecurityFindings from "@/components/security/SecurityFindings.vue";
import SecurityRuns from "@/components/security/SecurityRuns.vue";
import SecurityReports from "@/components/security/SecurityReports.vue";
import SecurityScopes from "@/components/security/SecurityScopes.vue";
import SecuritySettings from "@/components/security/SecuritySettings.vue";

export default {
  name: "SecurityScans",
  components: { SecurityChat, SecurityPlans, SecurityFindings, SecurityRuns, SecurityReports, SecurityScopes, SecuritySettings },
  props: {
    client: { type: [String, Number], default: null },
    site: { type: [String, Number], default: null },
    search: { type: String, default: "" },
  },
  data() {
    return {
      sub: ["ask", "plans", "findings", "history", "reports", "scopes", "settings"].includes(
        localStorage.getItem("securitySubTab")
      )
        ? localStorage.getItem("securitySubTab")
        : "ask",
      summary: {
        plans: 0,
        enabled_plans: 0,
        sites: 0,
        active_scopes: 0,
        open_findings: 0,
        by_severity: {},
        last_run: null,
        ai: { relay: false },
        worker: { alive: false },
      },
    };
  },
  computed: {
    worker() {
      return this.summary.worker || { alive: false };
    },
    cards() {
      const s = this.summary;
      const sev = s.by_severity || {};
      const urgent = (sev.critical || 0) + (sev.high || 0);
      return [
        { label: "Scan plans", value: `${s.enabled_plans}/${s.plans}`, cls: "" },
        { label: "Active scopes", value: `${s.active_scopes}/${s.sites}`, cls: s.active_scopes ? "text-positive" : "" },
        { label: "Open findings", value: s.open_findings, cls: s.open_findings ? "text-orange-9" : "" },
        { label: "Critical + high", value: urgent, cls: urgent ? "text-negative" : "" },
        { label: "Last run", value: ago(s.last_run), cls: "" },
        {
          label: "AI",
          value: s.ai && s.ai.relay ? "BlueCloud relay" : "not configured",
          cls: s.ai && s.ai.relay ? "text-positive" : "sec-muted",
        },
      ];
    },
  },
  watch: {
    sub(v) {
      localStorage.setItem("securitySubTab", v);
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
      try {
        this.summary = await fetchSecurityOverview(scopeParams(this.client, this.site));
      } catch (e) {
        /* the axios interceptor reports it */
      }
    },
  },
};
</script>
