<template>
  <q-card flat bordered class="bk-summary">
    <q-card-section class="q-py-sm">
      <div class="row q-col-gutter-md">
        <div class="col-12 col-sm-6 col-md-3">
          <div class="text-caption bk-muted">Duration</div>
          <div v-if="s.duration_seconds != null">
            {{ formatDuration(s.duration_seconds) }}
          </div>
          <div v-else class="bk-muted">unknown</div>
        </div>
        <div class="col-12 col-sm-6 col-md-3">
          <div class="text-caption bk-muted">Files</div>
          <div class="row q-gutter-xs items-center">
            <q-chip dense square color="grey-7" text-color="white">
              total {{ fileVal(f.total) }}
            </q-chip>
            <q-chip dense square color="positive" text-color="white">
              new {{ fileVal(f.new) }}
            </q-chip>
            <q-chip dense square color="orange-9" text-color="white">
              changed {{ fileVal(f.changed) }}
            </q-chip>
            <q-chip dense square color="grey-7" text-color="white">
              unmodified {{ fileVal(f.unmodified) }}
            </q-chip>
            <q-chip dense square color="negative" text-color="white">
              deleted {{ fileVal(f.deleted) }}
            </q-chip>
          </div>
        </div>
        <div class="col-12 col-sm-6 col-md-3">
          <div class="text-caption bk-muted">Bytes</div>
          <div>
            new
            <span v-if="b.new != null">{{ humanBytes(b.new) }}</span>
            <span v-else class="bk-muted">unknown</span>
            · removed
            <span v-if="b.removed != null">{{ humanBytes(b.removed) }}</span>
            <span v-else class="bk-muted">unknown</span>
          </div>
        </div>
        <div class="col-12 col-sm-6 col-md-3">
          <div class="text-caption bk-muted">Parent snapshot</div>
          <div v-if="s.parent_short" class="text-mono">
            {{ s.parent_short }}
            <q-tooltip>{{ s.parent }}</q-tooltip>
          </div>
          <div v-else class="bk-muted">unknown</div>
        </div>
      </div>
      <div class="q-mt-sm">
        <div class="text-caption bk-muted">Warnings</div>
        <ul v-if="warnings.length" class="bk-list">
          <li v-for="(w, i) in warnings" :key="i">{{ w }}</li>
        </ul>
        <div v-else-if="known" class="bk-muted">none</div>
        <div v-else class="bk-muted">unknown</div>
      </div>
      <div class="q-mt-sm">
        <div class="text-caption bk-muted">Skipped paths</div>
        <ul v-if="skipped.length" class="bk-list bk-skipped">
          <li v-for="(x, i) in skipped" :key="i">
            <span class="text-mono">{{ x.path }}</span>
            <span class="bk-muted"> — {{ x.reason || "no reason given" }}</span>
          </li>
        </ul>
        <div v-else-if="known" class="bk-muted">none</div>
        <div v-else class="bk-muted">unknown</div>
      </div>
    </q-card-section>
  </q-card>
</template>

<script>
import { humanBytes, formatDuration } from "@/components/backup/backupFormat";

// The run summary exactly as the server computed it (run.summary). Nothing is derived here:
// a value the runner did not report is null and is shown as "unknown".
export default {
  name: "BackupRunSummary",
  props: { summary: { type: Object, default: () => ({}) } },
  computed: {
    s() {
      return this.summary || {};
    },
    f() {
      return this.s.files || {};
    },
    b() {
      return this.s.bytes || {};
    },
    warnings() {
      return this.s.warnings || [];
    },
    skipped() {
      return this.s.skipped || [];
    },
    // old runs (before the summary existed) report no files section at all
    known() {
      return this.f.total != null || this.f.changed != null;
    },
  },
  methods: {
    humanBytes,
    formatDuration,
    fileVal(v) {
      return v == null ? "unknown" : v;
    },
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
