<template>
  <div class="row q-col-gutter-md">
    <div class="col-12 col-md-5">
      <q-card class="sec-card" flat bordered>
        <q-card-section class="row items-center q-py-sm">
          <q-icon name="auto_awesome" class="q-mr-sm text-deep-purple-7" />
          <div class="text-subtitle2">AI for scans</div>
          <q-space />
          <q-btn dense flat icon="refresh" @click="loadRelay"><q-tooltip>Re-check</q-tooltip></q-btn>
        </q-card-section>
        <q-separator />
        <q-card-section class="text-body2">
          <template v-if="relay.configured">
            <div><q-badge color="positive" label="BlueCloud relay connected" /></div>
            <div class="q-mt-sm"><span class="sec-muted">Account</span> {{ relay.username }}</div>
            <div><span class="sec-muted">Groups</span> {{ (relay.groups || []).join(", ") || "—" }}</div>
            <div class="text-caption sec-muted q-mt-sm">
              AI scans and "Build with AI" run on these groups through the relay; spend is metered there.
              The key is held server-side and is never shown here.
            </div>
          </template>
          <template v-else>
            <q-badge color="grey-7" label="not configured" />
            <div class="text-caption sec-muted q-mt-sm">
              AI scans fall back to the RMM's own AI providers. An administrator sets the relay through the API.
            </div>
          </template>
          <q-banner v-if="relay.error" dense class="bg-red-1 text-negative q-mt-sm">{{ relay.error }}</q-banner>
        </q-card-section>
      </q-card>
    </div>

    <div class="col-12 col-md-7">
      <q-card class="sec-card" flat bordered>
        <q-card-section class="row items-center q-py-sm">
          <q-icon name="bug_report" class="q-mr-sm text-negative" />
          <div class="text-subtitle2">CVE sources</div>
          <q-space />
          <q-btn dense flat no-caps color="primary" icon="add" label="Add feed" @click="addOpen = true" />
        </q-card-section>
        <q-separator />
        <q-list separator dense>
          <q-item v-for="s in sources" :key="s.id">
            <q-item-section avatar><q-icon :name="s.builtin ? 'verified' : 'link'" size="18px" /></q-item-section>
            <q-item-section>
              <q-item-label>{{ s.name }}</q-item-label>
              <q-item-label caption class="ellipsis">{{ s.url || (s.kind === "nvd" ? "per-CVE lookup" : "") }}</q-item-label>
            </q-item-section>
            <q-item-section side>
              <q-badge v-if="s.builtin" outline color="grey-7" label="built in" />
              <q-btn v-else dense flat round size="sm" icon="delete" color="negative" @click="remove(s)" />
            </q-item-section>
          </q-item>
        </q-list>
        <q-separator />
        <q-card-section>
          <q-input v-model="kevQuery" dense outlined label="Search CISA KEV" placeholder="vendor, product or CVE"
                   @keyup.enter="searchKev">
            <template #append><q-btn dense flat icon="search" @click="searchKev" /></template>
          </q-input>
          <q-list dense class="q-mt-xs" v-if="kevHits.length">
            <q-item v-for="h in kevHits" :key="h.cve" dense>
              <q-item-section>
                <q-item-label>
                  <a :href="`https://nvd.nist.gov/vuln/detail/${h.cve}`" target="_blank" rel="noopener">{{ h.cve }}</a>
                  · {{ h.vendor }} {{ h.product }}
                </q-item-label>
                <q-item-label caption>{{ h.name }} — added {{ h.added }}</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
        </q-card-section>
      </q-card>
    </div>

    <q-dialog v-model="addOpen" persistent>
      <q-card class="sec-card" style="width: 520px; max-width: 94vw">
        <q-card-section class="text-subtitle1">Add a custom CVE feed</q-card-section>
        <q-card-section class="column q-gutter-sm">
          <q-input v-model="newName" dense outlined label="Name" />
          <q-input v-model="newUrl" dense outlined label="JSON feed URL" placeholder="https://…" />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" v-close-popup />
          <q-btn unelevated no-caps color="primary" label="Add" @click="add" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script>
import { addCveSource, deleteCveSource, getCveSources, getRelay, searchKev as apiSearchKev } from "@/api/security";
import { errMsg } from "@/components/security/securityFormat";

export default {
  name: "SecuritySettings",
  data() {
    return { relay: {}, sources: [], kevQuery: "", kevHits: [], addOpen: false, newName: "", newUrl: "" };
  },
  mounted() {
    this.loadRelay();
    this.loadSources();
  },
  methods: {
    async loadRelay() {
      try {
        this.relay = await getRelay();
      } catch (e) {
        this.relay = { configured: false, error: errMsg(e) };
      }
    },
    async loadSources() {
      try {
        this.sources = (await getCveSources()).sources;
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      }
    },
    async searchKev() {
      if (!this.kevQuery.trim()) return;
      try {
        this.kevHits = (await apiSearchKev(this.kevQuery.trim())).matches;
        if (!this.kevHits.length) this.$q.notify({ type: "info", message: "No KEV entry matches." });
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      }
    },
    async add() {
      if (!/^https?:\/\//.test(this.newUrl.trim())) {
        this.$q.notify({ type: "warning", message: "Give a http(s) URL." });
        return;
      }
      try {
        await addCveSource({ name: this.newName.trim(), url: this.newUrl.trim(), kind: "url" });
        this.addOpen = false;
        this.newName = "";
        this.newUrl = "";
        this.loadSources();
      } catch (e) {
        this.$q.notify({ type: "negative", message: errMsg(e) });
      }
    },
    remove(s) {
      this.$q
        .dialog({ title: "Remove feed?", message: s.name, cancel: true, persistent: true, ok: { label: "Remove", color: "negative" } })
        .onOk(async () => {
          await deleteCveSource(s.id);
          this.loadSources();
        });
    },
  },
};
</script>
