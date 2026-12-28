<template>
  <q-dialog :model-value="modelValue" persistent @update:model-value="(v) => $emit('update:modelValue', v)"
            @show="open">
    <q-card class="sec-card" style="width: 1000px; max-width: 96vw">
      <q-card-section class="row items-center q-py-sm">
        <q-icon name="playlist_play" size="sm" class="q-mr-sm text-primary" />
        <div class="text-h6">{{ planId ? form.name || "Scan plan" : "New scan plan" }}</div>
        <q-space />
        <q-toggle v-model="form.enabled" label="Enabled" class="q-mr-sm" />
        <q-btn dense flat round icon="close" v-close-popup />
      </q-card-section>
      <q-separator />

      <q-card-section class="q-pb-none">
        <div class="row q-col-gutter-sm">
          <div class="col-12 col-md-5">
            <q-input v-model="form.name" dense outlined label="Plan name" autofocus />
          </div>
          <div class="col-12 col-md-4">
            <q-select v-model="form.site_id" :options="siteOptions" dense outlined emit-value map-options
                      label="Site" />
          </div>
          <div class="col-12 col-md-3 row items-center">
            <q-badge v-if="selectedSite && selectedSite.scope && selectedSite.scope.active" color="positive"
                     :label="`scope active until ${selectedSite.scope.valid_until}`" />
            <q-badge v-else color="orange-8" label="no active scope — set it on the Scopes tab" />
          </div>
          <div class="col-12">
            <q-input v-model="form.description" dense outlined autogrow label="Description (optional)" />
          </div>
        </div>
      </q-card-section>

      <q-tabs v-model="tab" dense no-caps align="left" active-color="primary" indicator-color="primary"
              class="sec-muted q-mt-sm">
        <q-tab name="scans" icon="list" :label="`Scans (${steps.length})`" />
        <q-tab name="schedule" icon="schedule" label="Schedule & report" />
        <q-tab name="last" icon="history" label="Last run" :disable="!(planId || localId)" />
      </q-tabs>
      <q-separator />

      <q-tab-panels v-model="tab" animated style="min-height: 320px; max-height: 60vh; overflow: auto">
        <!-- ----------------------------------------------------------------- schedule -->
        <q-tab-panel name="schedule" class="q-pa-sm">
          <div class="row q-col-gutter-sm">
            <div class="col-12 col-md-4">
              <q-select v-model="form.schedule.kind" :options="scheduleKinds" dense outlined emit-value map-options
                        label="Run automatically" />
            </div>
            <div v-if="form.schedule.kind === 'hours'" class="col-12 col-md-3">
              <q-input v-model.number="form.schedule.every_hours" type="number" min="1" max="168" dense outlined
                       label="Every N hours (1-168)" />
            </div>
            <div v-if="form.schedule.kind === 'weekly'" class="col-12 col-md-3">
              <q-select v-model="form.schedule.weekday" :options="weekdays" dense outlined emit-value map-options
                        label="Weekday" />
            </div>
            <div v-if="form.schedule.kind === 'daily' || form.schedule.kind === 'weekly'" class="col-12 col-md-3">
              <q-input v-model="form.schedule.time" dense outlined mask="##:##" fill-mask label="Time (HH:MM UTC)" />
            </div>
            <div class="col-12 text-caption sec-muted">
              <template v-if="form.schedule.kind !== 'off' && nextRun">Next run: {{ fmtDate(nextRun) }}</template>
              <template v-else-if="form.schedule.kind !== 'off'">Next run is set when you save.</template>
              <template v-else>Not scheduled. Use Run or Save &amp; run to start it by hand.</template>
            </div>
            <div class="col-12 col-md-5">
              <q-select v-model="form.report_mode" :options="reportModes" dense outlined emit-value map-options
                        label="Report" />
            </div>
          </div>
        </q-tab-panel>

        <!-- ----------------------------------------------------------------- scans -->
        <q-tab-panel name="scans" class="q-pa-sm">
          <div class="row items-center q-gutter-sm q-mb-sm">
            <q-btn-toggle v-model="addKind" dense no-caps unelevated toggle-color="primary"
                          :options="[{ label: 'Scripted', value: 'scripted' }, { label: 'AI', value: 'ai' }]" />
            <q-btn dense unelevated no-caps color="primary" icon="add" label="Add scan" @click="openStep(null)" />
            <q-space />
            <span class="text-caption sec-muted">
              Scans run top to bottom. An AI scan reads the findings of the scans above it and, with no
              targets of its own, uses theirs.
            </span>
          </div>

          <div v-if="!steps.length" class="sec-dim q-pa-md">
            No scans yet. Pick Scripted or AI and press Add scan.
          </div>

          <q-list bordered separator class="rounded-borders" v-else>
            <q-expansion-item v-for="(s, i) in steps" :key="s._key" dense switch-toggle-side
                              expand-separator header-class="q-py-xs">
              <template #header>
                <q-item-section avatar style="min-width: 0">
                  <q-badge :color="s.kind === 'ai' ? 'deep-purple-7' : 'teal-7'"
                           :label="`${i + 1} · ${s.kind === 'ai' ? 'AI' : 'scripted'}`" />
                </q-item-section>
                <q-item-section @dblclick.stop="openStep(i)">
                  <q-item-label class="text-weight-medium">{{ stepTitle(s) }}</q-item-label>
                  <q-item-label caption>{{ targetText(s, i) }}
                    <q-tooltip>Double-click to edit this scan</q-tooltip></q-item-label>
                </q-item-section>
                <q-item-section side>
                  <div class="row items-center no-wrap">
                    <q-badge v-if="!s.enabled" color="grey" label="off" class="q-mr-sm" />
                    <q-btn dense flat round size="sm" icon="arrow_upward" :disable="i === 0"
                           @click.stop="move(i, -1)" />
                    <q-btn dense flat round size="sm" icon="arrow_downward" :disable="i === steps.length - 1"
                           @click.stop="move(i, 1)" />
                    <q-btn dense flat round size="sm" icon="edit" color="primary" @click.stop="openStep(i)" />
                    <q-btn dense flat round size="sm" icon="delete" color="negative"
                           @click.stop="confirmDelete(i)" />
                  </div>
                </q-item-section>
              </template>
              <q-card class="sec-card" flat>
                <q-card-section class="q-pt-xs text-body2">
                  <div class="row q-col-gutter-md">
                    <div class="col-12 col-sm-4">
                      <div class="text-caption sec-muted">Type</div>
                      {{ s.kind === "ai" ? "AI scan" : "Scripted scan" }}
                    </div>
                    <div class="col-12 col-sm-4" v-if="s.kind === 'scripted'">
                      <div class="text-caption sec-muted">Profile</div>
                      {{ profileLabel(s.profile) }}
                    </div>
                    <div class="col-12 col-sm-4" v-if="s.kind === 'scripted'">
                      <div class="text-caption sec-muted">Scanner host</div>
                      {{ hostAgentLabel(s.host_agent_pk, s.host_agent_name) }}
                    </div>
                    <div class="col-12 col-sm-8" v-else>
                      <div class="text-caption sec-muted">Model</div>
                      {{ modelLabel(s) }}
                      <q-icon v-if="isLocked(s)" name="lock" size="14px" class="q-ml-xs">
                        <q-tooltip>Set by someone with wider AI access — you can run it, not switch to it</q-tooltip>
                      </q-icon>
                    </div>
                    <div class="col-12">
                      <div class="text-caption sec-muted">Targets</div>
                      <span class="text-mono">{{ targetText(s, i) }}</span>
                    </div>
                    <template v-if="s.kind === 'ai'">
                      <div class="col-12">
                        <div class="text-caption sec-muted">CVE references</div>
                        <q-chip v-for="(c, ci) in s.cve_sources" :key="ci" dense :icon="cveIcon(c)">
                          {{ cveLabel(c) }}
                        </q-chip>
                        <span v-if="!s.cve_sources.length" class="sec-dim">none</span>
                      </div>
                      <div class="col-12">
                        <div class="text-caption sec-muted">Brief</div>
                        <div style="white-space: pre-wrap">{{ s.prompt || "—" }}</div>
                      </div>
                    </template>
                  </div>
                </q-card-section>
              </q-card>
            </q-expansion-item>
          </q-list>
        </q-tab-panel>

        <!-- ----------------------------------------------------------------- last run -->
        <q-tab-panel name="last" class="q-pa-sm">
          <div v-if="!lastRun" class="sec-dim q-pa-md">This plan has not been run yet.</div>
          <template v-else>
            <div class="row items-center q-gutter-sm q-mb-sm">
              <q-badge :color="stateColor(lastRun.state)" :label="lastRun.state" />
              <span>{{ fmtDate(lastRun.started) }}</span>
              <template v-for="sev in severities" :key="sev">
                <q-badge v-if="lastRun.counts[sev]" :color="severityColor(sev)"
                         :label="`${lastRun.counts[sev]} ${sev}`" />
              </template>
            </div>
            <q-banner v-for="(err, ei) in lastRun.errors" :key="ei" dense class="bg-red-1 text-negative q-mb-xs">
              {{ err }}
            </q-banner>
            <q-table dense flat :rows="lastFindings" :columns="findingColumns" row-key="id"
                     :pagination="{ rowsPerPage: 0, sortBy: 'sev', descending: false }"
                     :rows-per-page-options="[0]" no-data-label="No findings in the last run">
              <template v-slot:body-cell-sev="props">
                <q-td :props="props">
                  <q-badge :color="severityColor(props.row.severity)" :label="props.row.severity" />
                </q-td>
              </template>
              <template v-slot:body-cell-kind="props">
                <q-td :props="props">
                  <q-badge outline :color="props.row.kind === 'ai' ? 'deep-purple-7' : 'teal-7'"
                           :label="props.row.kind === 'ai' ? 'AI' : 'scripted'" />
                </q-td>
              </template>
            </q-table>
          </template>
        </q-tab-panel>
      </q-tab-panels>

      <q-separator />
      <q-card-actions align="right">
        <q-btn flat no-caps label="Cancel" v-close-popup />
        <q-btn outline no-caps color="primary" label="Save" :loading="saving" @click="save(false)" />
        <q-btn unelevated no-caps color="positive" icon="play_arrow" label="Save & run" :loading="running"
               :disable="!form.enabled" @click="save(true)" />
      </q-card-actions>
    </q-card>

    <!-- ------------------------------------------------------------------- scan editor -->
    <q-dialog v-model="stepOpen" persistent>
      <q-card class="sec-card" style="width: 760px; max-width: 94vw">
        <q-card-section class="row items-center q-py-sm">
          <div class="text-subtitle1">{{ stepIndex === null ? "Add scan" : `Edit scan ${stepIndex + 1}` }}</div>
          <q-space />
          <q-btn-toggle v-model="draft.kind" dense no-caps unelevated toggle-color="primary"
                        :options="[{ label: 'Scripted', value: 'scripted' }, { label: 'AI', value: 'ai' }]"
                        class="q-mr-sm" />
          <q-btn dense flat round icon="close" v-close-popup />
        </q-card-section>
        <q-separator />
        <q-card-section class="column q-gutter-sm">
          <div class="row q-col-gutter-sm">
            <div class="col-12 col-sm-8">
              <q-input v-model="draft.name" dense outlined label="Name (optional)" />
            </div>
            <div class="col-12 col-sm-4 row items-center">
              <q-toggle v-model="draft.enabled" label="Enabled" />
            </div>
          </div>
          <q-input v-model="draft.targetsText" type="textarea" autogrow outlined
                   :label="draft.kind === 'ai' ? 'Targets (empty = use the scans above)' : 'Targets — IPs or CIDRs'"
                   hint="One per line or comma separated">
            <template #append>
              <q-btn dense flat no-caps size="sm" color="primary" icon="shield" label="Scope ranges"
                     @click="fillScope">
                <q-tooltip>Add every range this site's scope allows</q-tooltip>
              </q-btn>
            </template>
          </q-input>
          <q-select v-model="draft.pickRange" :options="rangeOptions" dense outlined clearable
                    emit-value map-options label="Add a range found on this client"
                    :option-disable="(o) => o.disabled" @update:model-value="pickRange"
                    class="q-mt-xs">
            <template #option="scope">
              <q-item v-bind="scope.itemProps">
                <q-item-section>
                  <q-item-label>{{ scope.opt.label }}</q-item-label>
                  <q-item-label caption>{{ scope.opt.caption }}</q-item-label>
                </q-item-section>
              </q-item>
            </template>
          </q-select>
          <div class="row items-center q-gutter-xs text-caption">
            <span class="sec-muted">Scope allows:</span>
            <template v-if="allowedRanges.length">
              <q-chip v-for="r in allowedRanges" :key="r" dense outline color="primary" :label="r"
                      clickable @click="addTarget(r)" />
            </template>
            <span v-else class="text-orange-9">no active scope for this site — Scopes tab</span>
          </div>
          <div v-for="bad in badTargets" :key="bad" class="text-caption text-negative">
            <q-icon name="error" size="14px" /> {{ bad }} is not inside this site's scope
            <span v-if="allowedRanges.length">({{ allowedRanges.join(", ") }})</span> — the scan will be refused.
          </div>

          <q-select v-if="draft.kind === 'scripted'" v-model="draft.profile" :options="profileOptions" dense
                    outlined emit-value map-options label="Profile" />
          <q-select v-if="draft.kind === 'scripted'" v-model="draft.host_agent_pk"
                    :options="hostAgentOptions" dense outlined emit-value map-options clearable
                    label="Scanner host — run this scan from an RMM agent"
                    hint="Leave empty for the local worker. A chosen agent installs nmap/nuclei on first use and scans from its own network.">
            <template #option="scope">
              <q-item v-bind="scope.itemProps">
                <q-item-section>
                  <q-item-label>{{ scope.opt.label }}</q-item-label>
                  <q-item-label caption>{{ scope.opt.caption }}</q-item-label>
                </q-item-section>
              </q-item>
            </template>
          </q-select>

          <template v-else>
            <q-select :model-value="draft.model" :options="modelOptions" dense outlined emit-value map-options
                      label="AI model" :option-disable="(o) => o.locked && o.value !== draft.originalModel"
                      @update:model-value="(v) => (draft.model = v)">
              <template #option="scope">
                <q-item v-bind="scope.itemProps">
                  <q-item-section>
                    <q-item-label>
                      {{ scope.opt.label }}
                      <q-icon v-if="scope.opt.locked" name="lock" size="14px" class="q-ml-xs" />
                    </q-item-label>
                    <q-item-label caption>{{ scope.opt.caption }}</q-item-label>
                  </q-item-section>
                </q-item>
              </template>
            </q-select>

            <div class="row items-center q-gutter-xs">
              <div class="text-caption q-mr-xs">CVE references</div>
              <q-chip v-for="(c, ci) in draft.cve_sources" :key="ci" dense removable :icon="cveIcon(c)"
                      @remove="draft.cve_sources.splice(ci, 1)">
                {{ cveLabel(c) }}
              </q-chip>
            </div>
            <div class="row q-col-gutter-sm">
              <div class="col-12 col-sm-4">
                <q-input v-model="draft.kevTerm" dense outlined label="CISA KEV (current)"
                         placeholder="optional filter, e.g. nginx" @keyup.enter="addKev">
                  <template #append><q-btn dense flat icon="add" @click="addKev" /></template>
                </q-input>
              </div>
              <div class="col-12 col-sm-4">
                <q-input v-model="draft.cveInput" dense outlined label="Specific CVE" placeholder="CVE-2021-44228"
                         @keyup.enter="addSpecificCve">
                  <template #append><q-btn dense flat icon="add" @click="addSpecificCve" /></template>
                </q-input>
              </div>
              <div class="col-12 col-sm-4">
                <q-select v-model="draft.customSource" :options="customSourceOptions" dense outlined emit-value
                          map-options label="Custom CVE feed" @update:model-value="addCustomCve" />
              </div>
            </div>

            <q-input v-model="draft.prompt" type="textarea" outlined autogrow label="Brief — what the AI looks for"
                     input-style="min-height: 120px"
                     hint="Services, exposure, what matters to this client, what to ignore" />
            <div class="row q-col-gutter-sm items-center">
              <div class="col">
                <q-input v-model="draft.goal" dense outlined
                         label="Describe the intent and let AI write the brief" />
              </div>
              <div class="col-auto">
                <q-btn dense unelevated no-caps color="deep-purple-7" icon="auto_awesome" label="Build with AI"
                       :loading="draft.building" @click="buildPrompt" />
              </div>
            </div>
          </template>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn unelevated no-caps color="primary" label="Save scan" @click="commitStep" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-dialog>
</template>

<script>
import {
  buildAiPrompt,
  fetchHostAgents,
  fetchRanges,
  createPlan,
  fetchFindings,
  fetchPlan,
  fetchSecurityOverview,
  fetchSecuritySites,
  getAiModels,
  getCveSources,
  fetchPlanRun,
  queuePlan,
  updatePlan,
} from "@/api/security";
import {
  SEVERITIES,
  errMsg,
  fmtDate,
  parseList,
  scopeParams,
  severityColor,
  stateColor,
  WEEKDAYS,
} from "@/components/security/securityFormat";

let key = 0;
const emptySchedule = () => ({ kind: "off", every_hours: 24, time: "02:00", weekday: 0 });
const emptyForm = (siteId) => ({
  name: "",
  site_id: siteId || null,
  description: "",
  enabled: true,
  schedule: emptySchedule(),
  report_mode: "ai_on_change",
});
const blankDraft = (kind, model) => ({
  kind,
  name: "",
  enabled: true,
  profile: "baseline",
  targetsText: "",
  model,
  originalModel: "",
  host_agent_pk: null,
  prompt: "",
  cve_sources: kind === "ai" ? [{ kind: "cisa_kev", value: "" }] : [],
  kevTerm: "",
  cveInput: "",
  customSource: null,
  goal: "",
  building: false,
});

export default {
  name: "SecurityPlanForm",
  beforeUnmount() {
    this.stopPoll();
  },
  props: {
    modelValue: { type: Boolean, default: false },
    planId: { type: Number, default: null },
    client: { type: [String, Number], default: null },
    site: { type: [String, Number], default: null },
  },
  emits: ["update:modelValue", "saved"],
  data() {
    return {
      tab: "scans",
      localId: null,
      form: emptyForm(null),
      steps: [],
      sites: [],
      catalog: { models: [], groups: [], default: null },
      ranges: [],
      hostAgents: [],
      cveSources: [],
      profiles: {},
      lastRun: null,
      lastFindings: [],
      saving: false,
      running: false,
      pollTimer: null,
      nextRun: null,
      weekdays: WEEKDAYS,
      scheduleKinds: [
        { value: "off", label: "Off (manual only)" },
        { value: "hours", label: "Every N hours" },
        { value: "daily", label: "Daily" },
        { value: "weekly", label: "Weekly" },
      ],
      reportModes: [
        { value: "ai", label: "AI summary every run" },
        { value: "ai_on_change", label: "AI summary only when findings changed" },
        { value: "deterministic", label: "Deterministic (no AI)" },
      ],
      addKind: "scripted",
      stepOpen: false,
      stepIndex: null,
      draft: blankDraft("scripted", ""),
      severities: SEVERITIES,
      findingColumns: [
        { name: "sev", label: "Severity", field: (r) => SEVERITIES.indexOf(r.severity), align: "left", sortable: true },
        { name: "endpoint", label: "Endpoint", field: (r) => `${r.host}:${r.port || ""}`, align: "left", sortable: true },
        { name: "name", label: "Finding", field: "name", align: "left", sortable: true },
        { name: "kind", label: "Source", field: "kind", align: "left", sortable: true },
        { name: "status", label: "Status", field: "status", align: "left", sortable: true },
      ],
    };
  },
  computed: {
    siteOptions() {
      return this.sites.map((s) => ({ value: s.id, label: `${s.client} / ${s.name}` }));
    },
    selectedSite() {
      return this.sites.find((s) => s.id === this.form.site_id) || null;
    },
    profileOptions() {
      return Object.entries(this.profiles).map(([value, label]) => ({ value, label }));
    },
    hostAgentOptions() {
      return [
        { value: null, label: "Local worker (RMM server)", caption: "default" },
        ...(this.hostAgents || []).map((a) => ({
          value: a.id,
          label: `${a.hostname} — ${a.client} / ${a.site}`,
          caption: `${a.plat} · ${a.status}${a.os ? ` · ${a.os}` : ""}`,
        })),
      ];
    },
    modelOptions() {
      const out = (this.catalog.models || []).map((m) => ({
        value: `${m.provider}|${m.model_id}`,
        label: m.label + (m.is_default ? " ★" : ""),
        caption: m.usable ? (m.provider === "relay" ? "BlueCloud relay" : `${m.provider}/${m.model_id}`) : m.reason,
        locked: !m.usable,
      }));
      for (const g of this.catalog.groups || []) {
        out.push({ value: `group:${g.id}`, label: g.label, caption: "agent group", locked: false });
      }
      // a model set by someone else that is no longer in the catalogue still shows
      for (const s of this.steps) {
        const v = this.modelValueOf(s);
        if (s.kind === "ai" && v && !out.some((o) => o.value === v)) {
          out.push({ value: v, label: s.ai_model_label || s.ai_model_id, caption: "set by another user", locked: true });
        }
      }
      return out;
    },
    customSourceOptions() {
      return this.cveSources.filter((s) => s.kind === "url").map((s) => ({ value: s.url, label: s.name }));
    },
    defaultModel() {
      const d = this.catalog.default;
      return d ? `${d.provider}|${d.model_id}` : "";
    },
    // Every WAN/LAN range the client's agents report, so a target can be picked rather than
    // typed. Ones outside the scope are shown but disabled, with the reason.
    rangeOptions() {
      return (this.ranges || [])
        .filter((r) => !this.form.site_id || r.site_id === this.form.site_id)
        .map((r) => ({
          value: r.cidr,
          label: `${r.kind === "wan" ? "WAN" : "LAN"} ${r.cidr}`,
          caption: `${r.site} · seen on ${r.seen_on.join(", ")}${this.inAnyRange(r.cidr) ? "" : " · not in the scope"}`,
          disabled: !this.inAnyRange(r.cidr),
        }));
    },
    allowedRanges() {
      const sc = (this.selectedSite && this.selectedSite.scope) || null;
      return sc && sc.active ? sc.allowed_cidrs || [] : [];
    },
    badTargets() {
      const targets = parseList(this.draft.targetsText);
      return targets.filter((t) => !this.inAnyRange(t));
    },
  },
  methods: {
    severityColor,
    stateColor,
    fmtDate,
    async open() {
      this.tab = "scans";
      this.localId = null;
      this.nextRun = null;
      this.stopPoll();
      this.lastRun = null;
      this.lastFindings = [];
      const [sites, catalog, cves, overview, ranges, agents] = await Promise.all([
        fetchSecuritySites(scopeParams(this.client, this.site)).catch(() => ({ sites: [] })),
        getAiModels().catch(() => ({ models: [], groups: [], default: null })),
        getCveSources().catch(() => ({ sources: [] })),
        fetchSecurityOverview({}).catch(() => ({ profiles: {} })),
        fetchRanges(scopeParams(this.client, this.site)).catch(() => ({ ranges: [] })),
        fetchHostAgents({}).catch(() => ({ agents: [] })),
      ]);
      this.sites = sites.sites;
      this.catalog = catalog;
      this.cveSources = cves.sources;
      this.profiles = overview.profiles || {};
      this.ranges = ranges.ranges || [];
      this.hostAgents = agents.agents || [];
      if (this.planId) {
        const { plan } = await fetchPlan(this.planId);
        this.form = {
          name: plan.name,
          site_id: plan.site_id,
          description: plan.description,
          enabled: plan.enabled,
          schedule: { ...emptySchedule(), ...Object.fromEntries(Object.entries(plan.schedule || {}).filter(([, v]) => v !== null)) },
          report_mode: plan.report_mode || "ai_on_change",
        };
        this.nextRun = plan.next_run;
        if (!this.sites.some((s) => s.id === plan.site_id)) {
          this.sites.push({ id: plan.site_id, client: plan.client_name, name: plan.site_name, public_ips: [], scope: null });
        }
        this.steps = (plan.steps || []).map((s) => ({ ...s, _key: ++key }));
        this.lastRun = plan.last_run;
        if (plan.last_run) {
          this.lastFindings = (await fetchFindings({ plan: plan.id })).findings;
        }
      } else {
        const preset = this.site ? Number(this.site) : this.sites.length === 1 ? this.sites[0].id : null;
        this.form = emptyForm(preset);
        this.steps = [];
      }
    },
    // ---------------------------------------------------------------- display helpers
    modelValueOf(s) {
      if (s.ai_group_id) return `group:${s.ai_group_id}`;
      return s.ai_model_id ? `${s.ai_provider}|${s.ai_model_id}` : "";
    },
    isLocked(s) {
      const v = this.modelValueOf(s);
      const opt = this.modelOptions.find((o) => o.value === v);
      return Boolean(opt && opt.locked);
    },
    modelLabel(s) {
      if (s.ai_model_label) return s.ai_model_label;
      if (s.ai_model_id) return s.ai_model_id;
      return this.catalog.default ? `${this.catalog.default.label} (default)` : "default model";
    },
    profileLabel(p) {
      const l = this.profiles[p];
      return l ? l.split(" — ")[0] : p;
    },
    hostAgentLabel(pk, name) {
      if (!pk) return "Local worker";
      const a = (this.hostAgents || []).find((x) => x.id === pk);
      return a ? `${a.hostname} (${a.client} / ${a.site})` : name || `Agent ${pk}`;
    },
    stepTitle(s) {
      return s.name || (s.kind === "ai" ? this.modelLabel(s) : this.profileLabel(s.profile));
    },
    targetText(s, i) {
      if ((s.targets || []).length) return s.targets.join(", ");
      if (s.kind === "ai") {
        const above = [...new Set(this.steps.slice(0, i).flatMap((x) => x.targets || []))];
        return above.length ? `uses scans above: ${above.join(", ")}` : "no targets — add a scan above it";
      }
      return "no targets";
    },
    cveIcon(c) {
      return c.kind === "cisa_kev" ? "verified" : c.kind === "cve" ? "bug_report" : "link";
    },
    cveLabel(c) {
      if (c.kind === "cisa_kev") return c.value ? `CISA KEV · ${c.value}` : "CISA KEV (current)";
      return c.value;
    },
    // ---------------------------------------------------------------- steps
    move(i, d) {
      const j = i + d;
      const copy = [...this.steps];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      this.steps = copy;
    },
    confirmDelete(i) {
      const s = this.steps[i];
      this.$q
        .dialog({
          title: "Delete this scan?",
          message: `Scan ${i + 1} — ${this.stepTitle(s)}. Nothing is saved until you press Save.`,
          cancel: true,
          persistent: true,
          ok: { label: "Delete", color: "negative" },
        })
        .onOk(() => this.steps.splice(i, 1));
    },
    openStep(i) {
      this.stepIndex = i;
      if (i === null) {
        this.draft = blankDraft(this.addKind, this.defaultModel);
      } else {
        const s = this.steps[i];
        const model = this.modelValueOf(s) || this.defaultModel;
        this.draft = {
          ...blankDraft(s.kind, model),
          name: s.name,
          enabled: s.enabled,
          profile: s.profile || "baseline",
          targetsText: (s.targets || []).join("\n"),
          originalModel: this.modelValueOf(s),
          host_agent_pk: s.host_agent_pk || null,
          prompt: s.prompt || "",
          cve_sources: JSON.parse(JSON.stringify(s.cve_sources || [])),
        };
      }
      this.stepOpen = true;
    },
    commitStep() {
      const d = this.draft;
      const targets = parseList(d.targetsText);
      if (d.kind === "scripted" && !targets.length) {
        this.$q.notify({ type: "warning", message: "A scripted scan needs at least one target." });
        return;
      }
      if (this.badTargets.length) {
        this.$q.notify({
          type: "negative",
          message: `${this.badTargets[0]} is outside this site's scope — remove it or widen the scope.`,
          caption: this.allowedRanges.length ? `Allowed: ${this.allowedRanges.join(", ")}` : "",
        });
        return;
      }
      const group = /^group:(\d+)$/.exec(d.model || "");
      const [provider, modelId] = (d.model || "").split("|");
      const opt = this.modelOptions.find((o) => o.value === d.model);
      const step = {
        _key: this.stepIndex === null ? ++key : this.steps[this.stepIndex]._key,
        kind: d.kind,
        name: d.name,
        enabled: d.enabled,
        profile: d.kind === "scripted" ? d.profile : "baseline",
        host_agent_pk: d.kind === "scripted" ? d.host_agent_pk || null : null,
        host_agent_name: d.kind === "scripted" ? (this.hostAgents.find((a) => a.id === d.host_agent_pk) || {}).hostname || "" : "",
        targets,
        ai_group_id: d.kind === "ai" && group ? Number(group[1]) : null,
        ai_provider: d.kind === "ai" && !group ? provider || "" : "",
        ai_model_id: d.kind === "ai" && !group ? modelId || "" : "",
        ai_model_label: d.kind === "ai" && opt ? opt.label.replace(/ ★$/, "") : "",
        prompt: d.kind === "ai" ? d.prompt : "",
        cve_sources: d.kind === "ai" ? d.cve_sources : [],
      };
      if (this.stepIndex === null) this.steps.push(step);
      else this.steps.splice(this.stepIndex, 1, step);
      this.stepOpen = false;
    },
    addCve(item) {
      const k = (c) => `${c.kind}|${c.value || ""}`;
      if (!this.draft.cve_sources.some((c) => k(c) === k(item))) this.draft.cve_sources.push(item);
    },
    addKev() {
      this.addCve({ kind: "cisa_kev", value: (this.draft.kevTerm || "").trim() });
      this.draft.kevTerm = "";
    },
    addSpecificCve() {
      const v = (this.draft.cveInput || "").trim().toUpperCase();
      if (!/^CVE-\d{4}-\d{4,}$/.test(v)) {
        this.$q.notify({ type: "warning", message: "CVE ids look like CVE-2021-44228" });
        return;
      }
      this.addCve({ kind: "cve", value: v });
      this.draft.cveInput = "";
    },
    addCustomCve(url) {
      if (url) this.addCve({ kind: "url", value: url });
      this.draft.customSource = null;
    },
    // A target typed by hand must sit inside the site's scope or the run is refused, so
    // check it here too and offer the scope's own ranges as one-click chips.
    ipv4ToInt(ip) {
      const parts = String(ip).trim().split(".");
      if (parts.length !== 4) return null;
      let n = 0;
      for (const part of parts) {
        const v = Number(part);
        if (!Number.isInteger(v) || v < 0 || v > 255) return null;
        n = n * 256 + v;
      }
      return n;
    },
    rangeOf(cidr) {
      const [ip, bits] = String(cidr).trim().split("/");
      const base = this.ipv4ToInt(ip);
      if (base === null) return null;
      const b = bits === undefined ? 32 : Number(bits);
      if (!Number.isInteger(b) || b < 0 || b > 32) return null;
      const size = 2 ** (32 - b);
      const start = Math.floor(base / size) * size;
      return { start, end: start + size - 1 };
    },
    inAnyRange(target) {
      const ranges = this.allowedRanges;
      if (!ranges.length) return true;
      const t = this.rangeOf(target);
      if (!t) return false;
      return ranges.some((r) => {
        const rr = this.rangeOf(r);
        return rr && t.start >= rr.start && t.end <= rr.end;
      });
    },
    fillScope() {
      if (!this.allowedRanges.length) {
        this.$q.notify({ type: "warning", message: "This site has no active scope — set one on the Scopes tab." });
        return;
      }
      this.draft.targetsText = [...new Set([...parseList(this.draft.targetsText), ...this.allowedRanges])].join("\n");
    },
    addTarget(value) {
      this.draft.targetsText = [...new Set([...parseList(this.draft.targetsText), value])].join("\n");
    },
    pickRange(value) {
      if (!value) return;
      if (!this.inAnyRange(value)) {
        this.$q.notify({
          type: "warning",
          message: `${value} is not in this site's scope — add it on the Scopes tab first.`,
        });
        return;
      }
      this.addTarget(value);
      this.draft.pickRange = null;
    },
    async buildPrompt() {
      if (!(this.draft.goal || "").trim()) {
        this.$q.notify({ type: "warning", message: "Describe the intent first." });
        return;
      }
      this.draft.building = true;
      try {
        const [provider, modelId] = (this.draft.model || "").split("|");
        const r = await buildAiPrompt(this.draft.goal, provider || "", modelId || "");
        this.draft.prompt = r.prompt;
        this.$q.notify({ type: "positive", message: `Brief written by ${r.built_by}` });
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      } finally {
        this.draft.building = false;
      }
    },
    // ---------------------------------------------------------------- save / run
    payload() {
      return {
        name: this.form.name,
        site_id: this.form.site_id,
        description: this.form.description,
        enabled: this.form.enabled,
        report_mode: this.form.report_mode,
        schedule: {
          kind: this.form.schedule.kind,
          every_hours: this.form.schedule.kind === "hours" ? this.form.schedule.every_hours : null,
          time: ["daily", "weekly"].includes(this.form.schedule.kind) ? this.form.schedule.time : null,
          weekday: this.form.schedule.kind === "weekly" ? this.form.schedule.weekday : null,
        },
        steps: this.steps.map((s, i) => ({
          position: i,
          kind: s.kind,
          name: s.name,
          enabled: s.enabled,
          profile: s.profile,
          host_agent_pk: s.host_agent_pk || null,
          host_agent_name: s.host_agent_name || "",
          targets: s.targets,
          ai_group_id: s.ai_group_id,
          ai_provider: s.ai_provider,
          ai_model_id: s.ai_model_id,
          ai_model_label: s.ai_model_label,
          prompt: s.prompt,
          cve_sources: s.cve_sources,
        })),
      };
    },
    async save(andRun) {
      if (!this.form.name.trim() || !this.form.site_id) {
        this.$q.notify({ type: "warning", message: "A plan needs a name and a site." });
        return;
      }
      this.saving = true;
      let id = this.planId || this.localId;
      try {
        const r = id ? await updatePlan(id, this.payload()) : await createPlan(this.payload());
        id = r.plan.id;
        this.nextRun = r.plan.next_run;
        this.localId = id; // a second Save must update, not create another plan
        this.$emit("saved");
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
        this.saving = false;
        return;
      }
      this.saving = false;
      if (!andRun) {
        this.$q.notify({ type: "positive", message: "Scan plan saved" });
        this.$emit("update:modelValue", false);
        return;
      }
      this.running = true;
      try {
        const { run } = await queuePlan(id);
        this.$q.notify({ type: "info", message: "Run queued — the worker picks it up shortly" });
        await this.pollRun(run.id);
        const { plan } = await fetchPlan(id);
        this.lastRun = plan.last_run;
        this.lastFindings = (await fetchFindings({ plan: id })).findings;
        this.tab = "last";
        this.$emit("saved");
      } catch (e) {
        const msg = e?.response?.status === 409 ? "This plan already has a run queued or running." : errMsg(e);
        this.$q.notify({ type: e?.response?.status === 409 ? "warning" : "negative", message: msg });
      } finally {
        this.stopPoll();
        this.running = false;
      }
    },
    // Poll the queued run every 5 s until it is done or failed.
    pollRun(runId) {
      return new Promise((resolve, reject) => {
        const tick = async () => {
          try {
            const { run } = await fetchPlanRun(runId);
            if (run.status === "done") {
              this.$q.notify({ type: "positive", message: "Run finished" });
              this.stopPoll();
              resolve(run);
            } else if (run.status === "failed") {
              this.$q.notify({ type: "negative", message: `Run failed${run.error ? `: ${run.error}` : ""}` });
              this.stopPoll();
              resolve(run);
            }
          } catch (e) {
            this.stopPoll();
            reject(e);
          }
        };
        this.stopPoll();
        this.pollTimer = setInterval(tick, 5000);
      });
    },
    stopPoll() {
      if (this.pollTimer) clearInterval(this.pollTimer);
      this.pollTimer = null;
    },
  },
};
</script>
