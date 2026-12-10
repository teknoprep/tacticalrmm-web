<template>
  <div class="bk-media" data-test="media-picker">
    <div class="row items-center no-wrap">
      <q-checkbox
        dense
        class="self-start"
        data-test="include-media"
        :disable="disable"
        :model-value="enabled"
        label="Include removable & network media"
        @update:model-value="setEnabled"
      />
      <BackupInfo :text="INFO.media" />
    </div>
    <div v-if="!enabled" class="bk-note">
      Off: USB drives and network shares are never backed up.
    </div>
    <template v-else>
      <div class="bk-media-modes">
        <div class="row items-center no-wrap">
          <q-radio
            dense
            data-test="media-all"
            :disable="disable"
            :model-value="mode"
            val="all"
            label="All connected network & removable media (auto-detect on every run)"
            @update:model-value="setMode"
          />
          <BackupInfo :text="INFO.mediaAll" />
        </div>
        <div class="row items-center no-wrap">
          <q-radio
            dense
            data-test="media-selected"
            :disable="disable"
            :model-value="mode"
            val="selected"
            label="Only the media I select"
            @update:model-value="setMode"
          />
          <BackupInfo :text="INFO.mediaSelected" />
        </div>
      </div>

      <div v-if="mode === 'selected'" class="bk-media-select">
        <div class="row items-center q-col-gutter-x-sm no-wrap">
          <q-select
            v-if="!hostId"
            class="col"
            outlined
            stack-label
            dense
            emit-value
            map-options
            :disable="disable"
            :options="hostOptions"
            v-model="picked"
            label="Scan which host"
            :hint="
              hostOptions.length
                ? 'The volumes below are the ones connected to this host'
                : 'No host in scope yet'
            "
          />
          <div v-else class="col text-caption bk-muted">
            Volumes connected to this host.
          </div>
          <q-btn
            dense
            no-caps
            outline
            color="primary"
            icon="usb"
            label="Scan now"
            data-test="media-scan"
            :loading="scanning"
            :disable="disable || !hostValue"
            @click="scanNow"
          />
        </div>
        <div class="bk-note" data-test="media-scanned">
          {{ scanText }}
        </div>
        <div v-if="scanError" class="text-negative text-caption">
          {{ scanError }}
        </div>

        <q-markup-table
          v-if="rows.length"
          dense
          flat
          bordered
          class="bk-media-table"
          data-test="media-table"
        >
          <thead>
            <tr>
              <th class="text-left" style="width: 36px">
                <q-checkbox
                  dense
                  data-test="media-select-all"
                  :disable="disable"
                  :model-value="allState"
                  toggle-indeterminate
                  @update:model-value="setAll"
                />
              </th>
              <th class="text-left">Kind</th>
              <th class="text-left">Path / label</th>
              <th class="text-left">Filesystem</th>
              <th class="text-right">Size</th>
              <th class="text-right">Free</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="r in rows"
              :key="r.key"
              :class="{ 'bk-muted': !r.present }"
            >
              <td>
                <q-checkbox
                  dense
                  :disable="disable"
                  :model-value="isPicked(r)"
                  @update:model-value="(v) => toggle(r, v)"
                />
              </td>
              <td>
                <q-badge
                  :color="kindColor(r.kind)"
                  :label="r.kind"
                  class="text-capitalize"
                />
              </td>
              <td style="word-break: break-all">
                {{ r.path }}
                <div v-if="r.label || r.device" class="text-caption bk-muted">
                  {{ r.label || r.device }}
                </div>
                <div v-if="!r.present" class="text-caption text-orange-9">
                  not connected at the last scan
                </div>
              </td>
              <td>{{ r.fs || "—" }}</td>
              <td class="text-right">{{ humanBytes(r.size) }}</td>
              <td class="text-right">{{ humanBytes(r.free) }}</td>
            </tr>
          </tbody>
        </q-markup-table>
        <div v-else-if="!scanning" class="bk-note" data-test="media-empty">
          {{
            latest
              ? "No removable or network volume was connected at the last scan."
              : "Nothing scanned yet: press Scan now."
          }}
        </div>
        <div
          v-if="mode === 'selected' && !paths.length"
          class="text-orange-9 text-caption"
        >
          Tick at least one volume, or choose all connected media.
        </div>
      </div>

      <div class="bk-note text-orange-9" data-test="media-warning">
        <q-icon name="warning" size="14px" />
        Backing up a network share reads all of it over the network from the
        host and uploads it again to the backup location, so it can be slow and
        use a lot of bandwidth. Removable drives are read directly.
      </div>
    </template>
  </div>
</template>

<script>
import { ref, computed, watch, onMounted, onBeforeUnmount } from "vue";
import {
  scanBackupMedia,
  fetchBackupMediaScan,
  fetchBackupMediaScans,
} from "@/api/backup";
import { INFO, agoText, humanBytes } from "@/components/backup/backupFormat";
import BackupInfo from "@/components/backup/BackupInfo.vue";

const key = (p) => String(p || "").toLowerCase();

export default {
  name: "BackupMediaPicker",
  components: { BackupInfo },
  props: {
    mode: { type: String, default: "none" }, // none | all | selected
    paths: { type: Array, default: () => [] }, // [{kind, path, label, fs, size}]
    hostId: { type: String, default: "" }, // fixed host (agent_id); else the picker below
    hostOptions: { type: Array, default: () => [] }, // [{label, value}] when hostId is empty
    disable: { type: Boolean, default: false },
  },
  emits: ["update:mode", "update:paths"],
  setup(props, { emit }) {
    const enabled = computed(() => props.mode !== "none");
    const picked = ref(null);
    const latest = ref(null); // {id, results, scanned_at}
    const scanning = ref(false);
    const scanError = ref("");
    const now = ref(Date.now());
    let tick = null;
    let alive = true;

    const hostValue = computed(() => props.hostId || picked.value || "");
    watch(
      () => props.hostOptions,
      (opts) => {
        if (!props.hostId && !opts.some((o) => o.value === picked.value))
          picked.value = opts.length ? opts[0].value : null;
      },
      { immediate: true },
    );

    function setEnabled(v) {
      emit(
        "update:mode",
        v ? (props.mode === "none" ? "selected" : props.mode) : "none",
      );
    }
    function setMode(v) {
      emit("update:mode", v);
    }

    async function loadCached() {
      latest.value = null;
      scanError.value = "";
      if (!hostValue.value) return;
      try {
        const d = await fetchBackupMediaScans(hostValue.value);
        if (alive) latest.value = d.latest || null;
      } catch (e) {
        /* no cache yet is fine */
      }
    }
    watch(
      [hostValue, () => props.mode],
      () => {
        if (props.mode === "selected") loadCached();
      },
      { immediate: true },
    );

    async function scanNow() {
      scanError.value = "";
      scanning.value = true;
      try {
        const { id } = await scanBackupMedia(hostValue.value);
        for (let i = 0; i < 45 && alive; i++) {
          await new Promise((r) => setTimeout(r, 2000));
          let d;
          try {
            d = await fetchBackupMediaScan(id);
          } catch (e) {
            continue;
          }
          if (d.status === "done") {
            latest.value = d;
            return;
          }
          if (["error", "expired"].includes(d.status)) {
            scanError.value = d.error || "The scan did not finish.";
            return;
          }
        }
        if (alive)
          scanError.value = "The host did not answer in time. Try again.";
      } catch (e) {
        /* the interceptor shows the reason (offline, no permission) */
      } finally {
        scanning.value = false;
      }
    }

    const scanText = computed(() => {
      if (scanning.value) return "Scanning the host…";
      if (!latest.value) return "Not scanned yet.";
      return `Scanned ${agoText(latest.value.scanned_at, now.value)}`;
    });

    // rows = what the last scan saw, plus saved selections that were not seen (kept, flagged, never silently dropped)
    const rows = computed(() => {
      const out = [];
      const seen = new Set();
      for (const v of (latest.value && latest.value.results) || []) {
        seen.add(key(v.path));
        out.push({ ...v, key: key(v.path), present: true });
      }
      for (const p of props.paths) {
        if (seen.has(key(p.path))) continue;
        out.push({ ...p, key: key(p.path), present: false });
      }
      return out;
    });
    const pickedKeys = computed(
      () => new Set(props.paths.map((p) => key(p.path))),
    );
    const isPicked = (r) => pickedKeys.value.has(r.key);
    const entry = (r) => ({
      kind: r.kind,
      path: r.path,
      label: r.label || "",
      fs: r.fs || "",
      size: r.size ?? null,
    });
    function emitFrom(keys) {
      emit(
        "update:paths",
        rows.value.filter((r) => keys.has(r.key)).map(entry),
      );
    }
    function toggle(r, on) {
      const k = new Set(pickedKeys.value);
      if (on) k.add(r.key);
      else k.delete(r.key);
      emitFrom(k);
    }
    const allState = computed(() => {
      if (!rows.value.length) return false;
      const n = rows.value.filter(isPicked).length;
      return n === 0 ? false : n === rows.value.length ? true : null;
    });
    function setAll(v) {
      emitFrom(v ? new Set(rows.value.map((r) => r.key)) : new Set());
    }
    const kindColor = (k) =>
      ({ removable: "teal", network: "indigo", fixed: "grey-7" })[k] ||
      "grey-7";

    onMounted(() => {
      tick = setInterval(() => (now.value = Date.now()), 30000);
    });
    onBeforeUnmount(() => {
      alive = false;
      if (tick) clearInterval(tick);
    });

    return {
      INFO,
      humanBytes,
      enabled,
      picked,
      latest,
      scanning,
      scanError,
      hostValue,
      setEnabled,
      setMode,
      scanNow,
      scanText,
      rows,
      isPicked,
      toggle,
      allState,
      setAll,
      kindColor,
    };
  },
};
</script>

<style lang="sass">
.bk-media
  display: flex
  flex-direction: column
  gap: 8px
.bk-media-modes
  display: flex
  flex-direction: column
  gap: 4px
  padding-left: 24px
.bk-media-select
  display: flex
  flex-direction: column
  gap: 8px
  padding-left: 24px
.bk-media-table
  max-height: 260px
</style>
