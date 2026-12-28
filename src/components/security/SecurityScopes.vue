<template>
  <div>
    <div class="row items-center q-gutter-sm q-mb-xs">
      <q-btn dense flat icon="refresh" @click="load"><q-tooltip>Refresh</q-tooltip></q-btn>
      <q-space />
      <span class="text-caption sec-muted">
        Double-click a site to edit its scope. Nothing is scanned outside it: authoriser, reference, dates, ranges.
      </span>
    </div>
    <q-table
      dense
      flat
      :rows="filteredRows"
      :columns="columns"
      row-key="id"
      :loading="loading"
      :pagination="{ rowsPerPage: 50 }"
      no-data-label="No sites in this selection"
      @row-dblclick="(e, row) => edit(row)"
    >
      <template v-slot:body-cell-site="props">
        <q-td :props="props">
          <span class="text-weight-medium">{{ props.row.client }} / {{ props.row.name }}</span>
          <div class="text-caption sec-muted">
            {{ props.row.agent_count }} agents{{ props.row.public_ips.length ? ` · WAN ${props.row.public_ips.join(", ")}` : "" }}
          </div>
        </q-td>
      </template>
      <template v-slot:body-cell-status="props">
        <q-td :props="props">
          <q-badge :color="statusColor(props.row.scope)" :label="props.row.scope ? props.row.scope.status : 'no scope'" />
          <div v-if="props.row.scope" class="text-caption sec-muted">
            {{ props.row.scope.valid_from }} → {{ props.row.scope.valid_until }}
          </div>
        </q-td>
      </template>
      <template v-slot:body-cell-ranges="props">
        <q-td :props="props">
          <span class="text-mono">{{ props.row.scope ? props.row.scope.allowed_cidrs.join(", ") : "—" }}</span>
          <div v-if="props.row.scope && props.row.scope.excluded_cidrs.length" class="text-caption sec-muted">
            excluding {{ props.row.scope.excluded_cidrs.join(", ") }}
          </div>
        </q-td>
      </template>
      <template v-slot:body-cell-auth="props">
        <q-td :props="props">
          <template v-if="props.row.scope">
            {{ props.row.scope.authorized_by }}
            <div class="text-caption sec-muted ellipsis" style="max-width: 240px">{{ props.row.scope.authorization_ref }}</div>
          </template>
          <span v-else class="sec-dim">—</span>
        </q-td>
      </template>
      <template v-slot:body-cell-actions="props">
        <q-td :props="props" auto-width>
          <q-btn dense flat size="sm" icon="edit" @click="edit(props.row)"><q-tooltip>Edit scope</q-tooltip></q-btn>
        </q-td>
      </template>
    </q-table>

    <q-dialog v-model="formOpen" persistent>
      <q-card class="sec-card" style="width: 640px; max-width: 94vw">
        <q-card-section class="row items-center q-py-sm">
          <q-icon name="verified_user" class="q-mr-sm text-primary" />
          <div class="text-subtitle1">Scope · {{ editing.client }} / {{ editing.name }}</div>
          <q-space />
          <q-btn dense flat round icon="close" v-close-popup />
        </q-card-section>
        <q-separator />
        <q-card-section class="row q-col-gutter-sm">
          <div class="col-12 col-sm-6"><q-input v-model="form.authorized_by" dense outlined label="Authorised by" /></div>
          <div class="col-12 col-sm-6">
            <q-input v-model="form.authorization_ref" dense outlined label="Authorisation reference"
                     hint="SOW / signed email / ticket" />
          </div>
          <div class="col-6"><q-input v-model="form.valid_from" type="date" dense outlined label="Valid from" /></div>
          <div class="col-6"><q-input v-model="form.valid_until" type="date" dense outlined label="Valid until" /></div>
          <div class="col-12">
            <q-input v-model="form.allowed_cidrs" dense outlined label="Allowed ranges" hint="IPs / CIDRs">
              <template #append>
                <q-btn dense flat no-caps size="sm" color="primary" icon="shield" label="All scope ranges"
                       @click="addAll" />
              </template>
            </q-input>
          </div>
          <div class="col-12" v-if="clientRanges.length">
            <div class="text-caption sec-muted q-mb-xs">
              Found on this client — click to allow:
            </div>
            <q-chip v-for="r in clientRanges" :key="r.cidr" dense outline
                    :color="r.kind === 'wan' ? 'primary' : 'teal-7'"
                    :icon="r.kind === 'wan' ? 'public' : 'lan'" :label="r.label"
                    clickable @click="addRange(r)">
              <q-tooltip>{{ r.site }} · seen on {{ r.seen_on.join(", ") }}</q-tooltip>
            </q-chip>
          </div>
          <div class="col-12">
            <q-input v-model="form.excluded_cidrs" dense outlined label="Excluded ranges" hint="OT / fragile / third-party" />
          </div>
          <div class="col-12"><q-toggle v-model="form.enabled" label="Scope enabled" /></div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn unelevated no-caps color="primary" label="Save scope" :loading="saving" @click="save" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script>
import { fetchRanges, fetchSecuritySites, saveScope } from "@/api/security";
import { errMsg, parseList, scopeParams } from "@/components/security/securityFormat";

const day = (n = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

export default {
  name: "SecurityScopes",
  props: {
    client: { type: [String, Number], default: null },
    site: { type: [String, Number], default: null },
    search: { type: String, default: "" },
  },
  emits: ["changed"],
  data() {
    return {
      loading: false,
      saving: false,
      rows: [],
      ranges: [],
      formOpen: false,
      editing: {},
      form: {},
      columns: [
        { name: "site", label: "Site", field: (r) => `${r.client} ${r.name}`, align: "left", sortable: true },
        { name: "status", label: "Scope", field: (r) => (r.scope ? r.scope.status : ""), align: "left", sortable: true },
        { name: "ranges", label: "Allowed ranges", field: "id", align: "left" },
        { name: "auth", label: "Authorised by", field: (r) => (r.scope ? r.scope.authorized_by : ""), align: "left", sortable: true },
        { name: "actions", label: "", field: "id", align: "right" },
      ],
    };
  },
  computed: {
    clientRanges() {
      // Ranges reported by the agents of the site being edited (plus its client's WAN).
      if (!this.editing || !this.editing.id) return this.ranges;
      return this.ranges.filter((r) => r.site_id === this.editing.id);
    },
    filteredRows() {
      const q = (this.search || "").toLowerCase().trim();
      if (!q) return this.rows;
      return this.rows.filter((r) =>
        [r.client, r.name, ...(r.public_ips || []), ...((r.scope || {}).allowed_cidrs || [])]
          .join(" ")
          .toLowerCase()
          .includes(q)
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
    statusColor(scope) {
      if (!scope) return "grey-6";
      return scope.active ? "positive" : "orange-8";
    },
    async load() {
      this.loading = true;
      try {
        const params = scopeParams(this.client, this.site);
        const [sites, ranges] = await Promise.all([
          fetchSecuritySites(params),
          fetchRanges(params).catch(() => ({ ranges: [] })),
        ]);
        this.rows = sites.sites;
        this.ranges = ranges.ranges || [];
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      } finally {
        this.loading = false;
      }
    },
    edit(row) {
      this.editing = row;
      const s = row.scope;
      this.form = s
        ? {
            authorized_by: s.authorized_by,
            authorization_ref: s.authorization_ref,
            valid_from: s.valid_from || day(0),
            valid_until: s.valid_until || day(90),
            allowed_cidrs: s.allowed_cidrs.join(", "),
            excluded_cidrs: s.excluded_cidrs.join(", "),
            enabled: s.enabled,
          }
        : {
            authorized_by: "",
            authorization_ref: "",
            valid_from: day(0),
            valid_until: day(90),
            allowed_cidrs: "",
            excluded_cidrs: "",
            enabled: true,
          };
      this.formOpen = true;
    },
    addRange(r) {
      const cur = parseList(this.form.allowed_cidrs);
      this.form.allowed_cidrs = [...new Set([...cur, r.cidr])].join(", ");
    },
    addAll() {
      const cur = parseList(this.form.allowed_cidrs);
      this.form.allowed_cidrs = [...new Set([...cur, ...this.clientRanges.map((r) => r.cidr)])].join(", ");
    },
    async save() {
      this.saving = true;
      try {
        const r = await saveScope({
          site_id: this.editing.id,
          ...this.form,
          allowed_cidrs: parseList(this.form.allowed_cidrs),
          excluded_cidrs: parseList(this.form.excluded_cidrs),
        });
        this.$q.notify({ type: "positive", message: `Scope saved (${r.scope.status})` });
        this.formOpen = false;
        this.load();
        this.$emit("changed");
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      } finally {
        this.saving = false;
      }
    },
  },
};
</script>
