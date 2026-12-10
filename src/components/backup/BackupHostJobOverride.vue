<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 760px; max-width: 95vw">
      <q-bar>
        Customize {{ job.name }} for {{ host.host }}
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section class="q-pb-none text-caption bk-muted">
        Only this host is changed. A field with Inherit on follows the job
        (shown greyed); switch Inherit off to give this host its own value.
        <BackupInfo title="Inherit" :text="INFO.inherit" />
      </q-card-section>
      <q-card-section class="bk-form" style="max-height: 68vh; overflow: auto">
        <q-inner-loading :showing="loading" />
        <div v-if="problem" class="text-negative text-caption">
          With the current values this host would fail to run: {{ problem }}
        </div>

        <div class="bk-ov-row">
          <q-toggle
            class="bk-ov-inherit"
            dense
            v-model="inh.scheduled"
            label="Inherit"
            @update:model-value="(v) => onInherit('scheduled', v)"
          />
          <q-toggle
            class="bk-ov-field"
            dense
            :class="{ 'bk-muted': inh.scheduled }"
            :disable="inh.scheduled"
            :model-value="shown('scheduled')"
            @update:model-value="(v) => (own.scheduled = v)"
            label="Run on schedule (off = only 'Run now')"
          />
        </div>

        <div class="bk-ov-row">
          <q-toggle
            class="bk-ov-inherit"
            dense
            v-model="inh.backuptype"
            label="Inherit"
            @update:model-value="(v) => onInherit('backuptype', v)"
          />
          <q-select
            class="bk-ov-field"
            :class="{ 'bk-muted': inh.backuptype }"
            outlined
            stack-label
            dense
            emit-value
            map-options
            :disable="inh.backuptype"
            :model-value="shown('backuptype')"
            @update:model-value="(v) => (own.backuptype = v)"
            :options="typeOptions"
            label="Backup type"
          >
            <template v-slot:append>
              <BackupInfo
                title="Backup type"
                :text="optionsInfo(typeOptions)"
              />
            </template>
            <template v-slot:option="scope">
              <q-item v-bind="scope.itemProps">
                <q-item-section>{{ scope.opt.label }}</q-item-section>
                <q-item-section v-if="scope.opt.info" side>
                  <BackupInfo :text="scope.opt.info" />
                </q-item-section>
              </q-item>
            </template>
          </q-select>
        </div>
        <div
          v-if="['image', 'both'].includes(shown('backuptype'))"
          class="bk-muted"
          data-test="systemstate-image"
        >
          System state is already inside the image, but a separate system state
          snapshot is still useful for surgical restores.
        </div>
        <div v-if="!saved" class="bk-note text-orange-9">
          This host is not saved in the job yet — save the job to apply the
          override.
        </div>

        <div class="bk-ov-row">
          <q-toggle
            class="bk-ov-inherit"
            dense
            v-model="inh.include_systemstate"
            label="Inherit"
            @update:model-value="(v) => onInherit('include_systemstate', v)"
          />
          <q-checkbox
            class="bk-ov-field"
            dense
            :class="{ 'bk-muted': inh.include_systemstate }"
            :disable="inh.include_systemstate || os !== 'windows'"
            :model-value="!!shown('include_systemstate')"
            @update:model-value="(v) => (own.include_systemstate = v)"
            label="Include system state (Windows only, additive)"
          >
            <BackupInfo :text="INFO.systemState" />
          </q-checkbox>
        </div>
        <div class="bk-muted" data-test="systemstate-help">
          Captures registry hives, boot files and BCD, COM+, WMI, scheduled
          tasks, SYSVOL and AD DS (on a domain controller) as a separate small
          snapshot. It is file-based, read from a shadow copy: no extra software
          (no Windows Server Backup) has to be installed. A manifest lists what
          was captured and what is missing. Tick it when you need to restore AD
          or the registry into a rebuilt server without replaying the whole
          disk.
        </div>
        <div
          v-if="os !== 'windows'"
          class="bk-muted"
          data-test="systemstate-os"
        >
          Not available: this host is not a Windows host, so system state is
          skipped here.
        </div>

        <div class="bk-ov-row">
          <q-toggle
            class="bk-ov-inherit"
            dense
            v-model="inh.all_drives"
            label="Inherit"
            @update:model-value="(v) => onInherit('all_drives', v)"
          />
          <q-checkbox
            class="bk-ov-field"
            dense
            :class="{ 'bk-muted': inh.all_drives }"
            :disable="inh.all_drives"
            :model-value="!!shown('all_drives')"
            @update:model-value="(v) => (own.all_drives = v)"
            label="All drives"
          >
            <BackupInfo :text="INFO.allDrives" />
          </q-checkbox>
        </div>

        <div class="bk-ov-row">
          <q-toggle
            class="bk-ov-inherit"
            dense
            v-model="inh.paths"
            label="Inherit"
            @update:model-value="(v) => onInherit('paths', v)"
          />
          <div class="bk-ov-field">
            <q-select
              :class="{ 'bk-muted': inh.paths }"
              outlined
              stack-label
              dense
              multiple
              use-chips
              use-input
              hide-dropdown-icon
              new-value-mode="add-unique"
              input-debounce="0"
              :disable="inh.paths"
              :model-value="shown('paths') || []"
              @update:model-value="(v) => (own.paths = v)"
              @new-value="addPath"
              :options="driveOptions"
              :label="
                os === 'windows' ? 'Drives / paths' : 'Mount points / paths'
              "
              :hint="
                inh.paths
                  ? ''
                  : 'Picking drives here turns off All drives for this host'
              "
            />
            <div v-if="!inh.paths" class="bk-note q-mt-xs">
              {{ pickerNote }}
            </div>
          </div>
        </div>

        <div class="bk-ov-row">
          <q-toggle
            class="bk-ov-inherit"
            dense
            v-model="inh.excludes"
            label="Inherit"
            @update:model-value="(v) => onInherit('excludes', v)"
          />
          <q-input
            class="bk-ov-field"
            :class="{ 'bk-muted': inh.excludes }"
            outlined
            stack-label
            dense
            autogrow
            type="textarea"
            :disable="inh.excludes"
            :model-value="excludesText"
            @update:model-value="(v) => (excludesEdit = v)"
            label="Excludes (one per line)"
          />
        </div>

        <div class="bk-ov-row">
          <q-toggle
            class="bk-ov-inherit"
            dense
            v-model="inh.consistency"
            label="Inherit"
            @update:model-value="(v) => onInherit('consistency', v)"
          />
          <q-select
            class="bk-ov-field"
            :class="{ 'bk-muted': inh.consistency }"
            outlined
            stack-label
            dense
            emit-value
            map-options
            :disable="inh.consistency"
            :model-value="shown('consistency')"
            @update:model-value="(v) => (own.consistency = v)"
            :options="consistencyOptions"
            label="Consistency"
          >
            <template v-slot:append>
              <BackupInfo
                title="Consistency"
                :text="optionsInfo(consistencyOptions)"
              />
            </template>
            <template v-slot:option="scope">
              <q-item v-bind="scope.itemProps">
                <q-item-section>{{ scope.opt.label }}</q-item-section>
                <q-item-section v-if="scope.opt.info" side>
                  <BackupInfo :text="scope.opt.info" />
                </q-item-section>
              </q-item>
            </template>
          </q-select>
        </div>

        <div class="bk-ov-row">
          <q-toggle
            class="bk-ov-inherit"
            dense
            v-model="inh.db_hooks"
            label="Inherit"
            @update:model-value="(v) => onInherit('db_hooks', v)"
          />
          <q-input
            class="bk-ov-field"
            :class="{ 'bk-muted': inh.db_hooks }"
            outlined
            stack-label
            dense
            autogrow
            type="textarea"
            :disable="inh.db_hooks"
            :model-value="hooksText"
            @update:model-value="(v) => (hooksEdit = v)"
            label="Database hooks (JSON list)"
            placeholder='[{"type":"postgres","database":"odoo"}]'
          />
        </div>

        <div class="bk-ov-row">
          <q-toggle
            class="bk-ov-inherit"
            dense
            v-model="inh.include_docker_config"
            label="Inherit"
            @update:model-value="(v) => onInherit('include_docker_config', v)"
          />
          <q-checkbox
            class="bk-ov-field"
            dense
            :class="{ 'bk-muted': inh.include_docker_config }"
            :disable="inh.include_docker_config"
            :model-value="!!shown('include_docker_config')"
            @update:model-value="(v) => (own.include_docker_config = v)"
            label="Include Docker configs"
          >
            <BackupInfo :text="INFO.dockerConfig" />
          </q-checkbox>
        </div>

        <div class="bk-ov-row">
          <q-toggle
            class="bk-ov-inherit"
            dense
            v-model="inh.include_media"
            label="Inherit"
            @update:model-value="(v) => onInherit('include_media', v)"
          />
          <BackupMediaPicker
            class="bk-ov-field"
            :class="{ 'bk-muted': inh.include_media }"
            :disable="inh.include_media"
            :host-id="host.agent_id"
            :mode="mediaMode"
            :paths="mediaPaths"
            @update:mode="(v) => (own.include_media = v)"
            @update:paths="(v) => (own.media_paths = v)"
          />
        </div>

        <div class="bk-ov-row">
          <q-toggle
            class="bk-ov-inherit"
            dense
            v-model="inh.notify_mode"
            label="Inherit"
            @update:model-value="(v) => onInherit('notify_mode', v)"
          />
          <q-select
            class="bk-ov-field"
            :class="{ 'bk-muted': inh.notify_mode }"
            outlined
            stack-label
            dense
            emit-value
            map-options
            :disable="inh.notify_mode"
            :model-value="shown('notify_mode')"
            @update:model-value="(v) => (own.notify_mode = v)"
            :options="notifyOptions"
            label="Email results (recipients come from the job)"
          >
            <template v-slot:append>
              <BackupInfo
                title="Email results"
                :text="optionsInfo(notifyOptions)"
              />
            </template>
            <template v-slot:option="scope">
              <q-item v-bind="scope.itemProps">
                <q-item-section>{{ scope.opt.label }}</q-item-section>
                <q-item-section v-if="scope.opt.info" side>
                  <BackupInfo :text="scope.opt.info" />
                </q-item-section>
              </q-item>
            </template>
          </q-select>
        </div>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn
          v-if="exists"
          dense
          flat
          no-caps
          color="negative"
          label="Remove customization"
          :loading="saving"
          @click="remove"
        />
        <q-space />
        <q-btn dense flat label="Cancel" v-close-popup />
        <q-btn
          dense
          flat
          label="Save"
          color="primary"
          :loading="saving"
          :disable="loading"
          @click="save"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, reactive, computed, onMounted } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import {
  fetchBackupHostOverride,
  saveBackupHostOverride,
  deleteBackupHostOverride,
} from "@/api/backup";
import { INFO, withInfo, optionsInfo } from "@/components/backup/backupFormat";
import BackupInfo from "@/components/backup/BackupInfo.vue";
import BackupMediaPicker from "@/components/backup/BackupMediaPicker.vue";

// every field the override can set; null on the server = inherit
const FIELDS = [
  "scheduled",
  "backuptype",
  "include_systemstate",
  "all_drives",
  "paths",
  "excludes",
  "consistency",
  "db_hooks",
  "include_docker_config",
  "include_media", // media_paths travels with it (own.media_paths) and is never a field of its own
  "notify_mode",
];
const lines = (t) =>
  (t || "")
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
// raw devices and pseudo filesystems are never backed up; the runner refuses them too
const NEVER = /^\/(dev|proc|sys|run|tmp)(\/|$)|^\/var\/tmp(\/|$)/;

export default {
  name: "BackupHostJobOverride",
  components: { BackupInfo, BackupMediaPicker },
  props: {
    job: { type: Object, required: true }, // { id, name }
    host: { type: Object, required: true }, // { agent_id, host, os }
    saved: { type: Boolean, default: true }, // false: ticked, membership not saved yet
  },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();
    const $q = useQuasar();

    const loading = ref(true);
    const saving = ref(false);
    const exists = ref(false);
    const problem = ref("");
    const os = ref(props.host.os);
    const inherited = ref({});
    const volumes = ref([]);
    const disks = ref([]);
    const inh = reactive(Object.fromEntries(FIELDS.map((f) => [f, true])));
    const own = reactive({
      ...Object.fromEntries(FIELDS.map((f) => [f, null])),
      media_paths: [],
    });
    const excludesEdit = ref(null); // text while editing; null = not touched
    const mediaMode = computed(() => shown("include_media") || "none");
    const mediaPaths = computed(() =>
      inh.include_media
        ? inherited.value.media_paths || []
        : own.media_paths || [],
    );
    const hooksEdit = ref(null);

    function shown(f) {
      return inh[f] ? inherited.value[f] : own[f];
    }
    const excludesText = computed(() =>
      excludesEdit.value !== null
        ? excludesEdit.value
        : (shown("excludes") || []).join("\n"),
    );
    const hooksText = computed(() =>
      hooksEdit.value !== null
        ? hooksEdit.value
        : (shown("db_hooks") || []).length
          ? JSON.stringify(shown("db_hooks"))
          : "",
    );
    function onInherit(f, on) {
      if (!on) {
        // start from what the job says, so nothing changes until the operator edits it
        own[f] = clone(inherited.value[f]);
        if (f === "include_media") {
          own.include_media = inherited.value.include_media || "none";
          own.media_paths = clone(inherited.value.media_paths) || [];
        }
        if (f === "excludes") excludesEdit.value = null;
        if (f === "db_hooks") hooksEdit.value = null;
      }
    }

    const typeOptions = computed(() =>
      withInfo(
        [
          { label: "Files", value: "files" },
          { label: "Image", value: "image" },
          { label: "Files and image", value: "both" },
        ],
        INFO.type,
      ),
    );
    const consistencyOptions = withInfo(
      [
        { label: "None (plain backup)", value: "none" },
        { label: "Crash-consistent snapshot", value: "crash" },
        { label: "App-consistent (database hooks)", value: "app" },
      ],
      INFO.consistency,
    );
    const notifyOptions = withInfo(
      [
        { label: "No email", value: "none" },
        { label: "Failures only", value: "fail" },
        { label: "Failures and successes", value: "always" },
      ],
      INFO.notify,
    );

    // Drives to pick from: the agent's disks (Windows drive letters) and the volumes the
    // runner saw on its last run (both OSes). A Linux disk's device name (/dev/sda1) is not a
    // path to back up, so on Linux only the mount points the runner reported are offered.
    const driveOptions = computed(() => {
      const set = new Set();
      if (os.value === "windows") {
        for (const d of disks.value)
          if (d.device && /^[A-Za-z]:/.test(d.device))
            set.add(`${d.device.slice(0, 2).toUpperCase()}\\`);
      }
      for (const v of volumes.value) if (v.path) set.add(v.path);
      for (const p of own.paths || []) set.add(p);
      return [...set];
    });
    const pickerNote = computed(() => {
      const n = [];
      if (!disks.value.length && os.value === "windows")
        n.push("No disk list is known for this agent yet: type drives.");
      if (!volumes.value.length)
        n.push("No backup run has reported its volumes yet.");
      else n.push("Volumes seen on the last run are listed.");
      n.push(
        os.value === "windows"
          ? "Type a path like D:\\Data and press Enter to add it."
          : "Type a path like /srv and press Enter to add it.",
      );
      return n.join(" ");
    });
    function addPath(val, done) {
      const v = (val || "").trim();
      if (!v) return done();
      if (os.value !== "windows" && NEVER.test(v)) {
        $q.notify({
          type: "warning",
          message: `${v} is never backed up (devices and pseudo filesystems)`,
        });
        return done();
      }
      done(v, "add-unique");
    }

    function apply(d) {
      exists.value = !!d.exists;
      problem.value = d.problem || "";
      os.value = d.os || props.host.os;
      inherited.value = d.inherited || {};
      volumes.value = d.volumes_seen || [];
      disks.value = d.disks || [];
      for (const f of FIELDS) {
        inh[f] = d[f] === null || d[f] === undefined;
        own[f] = inh[f] ? null : clone(d[f]);
      }
      own.media_paths = inh.include_media ? [] : clone(d.media_paths) || [];
      excludesEdit.value = null;
      hooksEdit.value = null;
    }

    async function load() {
      loading.value = true;
      try {
        apply(await fetchBackupHostOverride(props.job.id, props.host.agent_id));
      } catch (e) {
        /* interceptor notifies */
      } finally {
        loading.value = false;
      }
    }

    async function save() {
      const payload = {};
      for (const f of FIELDS) payload[f] = inh[f] ? null : clone(own[f]);
      if (!inh.include_media && own.include_media === "selected") {
        if (!own.media_paths.length) {
          $q.notify({
            type: "negative",
            message:
              "Removable & network media: tick at least one volume, or choose all connected media.",
          });
          return;
        }
        payload.media_paths = clone(own.media_paths);
      } else {
        payload.media_paths = [];
      }
      if (!inh.excludes) payload.excludes = lines(excludesText.value);
      if (!inh.db_hooks) {
        const t = (hooksText.value || "").trim();
        try {
          payload.db_hooks = t ? JSON.parse(t) : [];
        } catch (e) {
          $q.notify({
            type: "negative",
            message: "Database hooks must be a JSON list",
          });
          return;
        }
      }
      saving.value = true;
      try {
        await saveBackupHostOverride(
          props.job.id,
          props.host.agent_id,
          payload,
        );
        $q.notify({
          type: "positive",
          message: `${props.host.host}: saved`,
        });
        onDialogOK();
      } catch (e) {
        /* interceptor notifies */
      } finally {
        saving.value = false;
      }
    }

    async function remove() {
      saving.value = true;
      try {
        await deleteBackupHostOverride(props.job.id, props.host.agent_id);
        $q.notify({
          type: "positive",
          message: `${props.host.host}: back to the job's settings`,
        });
        onDialogOK();
      } catch (e) {
        /* interceptor notifies */
      } finally {
        saving.value = false;
      }
    }

    onMounted(load);

    return {
      dialogRef,
      onDialogHide,
      loading,
      saving,
      exists,
      problem,
      os,
      inh,
      own,
      shown,
      onInherit,
      excludesText,
      excludesEdit,
      mediaMode,
      mediaPaths,
      hooksText,
      hooksEdit,
      INFO,
      optionsInfo,
      typeOptions,
      consistencyOptions,
      notifyOptions,
      driveOptions,
      pickerNote,
      addPath,
      save,
      remove,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
