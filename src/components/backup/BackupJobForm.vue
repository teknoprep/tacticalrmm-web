<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 760px; max-width: 95vw">
      <q-bar>
        {{ job && job.id ? `Edit job — ${job.name}` : "Add backup job" }}
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-form @submit="submit">
        <q-card-section
          class="bk-form"
          style="max-height: 75vh; overflow: auto"
        >
          <q-input
            outlined
            stack-label
            dense
            v-model="state.name"
            label="Name"
            hide-bottom-space
            :rules="[req]"
          />

          <div class="bk-heading">Scope</div>
          <div class="row q-col-gutter-x-sm">
            <q-select
              class="col-6"
              outlined
              stack-label
              dense
              v-model="state.client"
              :options="clientOptions"
              emit-value
              map-options
              label="Client"
              @update:model-value="onClient"
            />
            <q-select
              class="col-6"
              outlined
              stack-label
              dense
              v-model="state.site"
              :options="siteOptions"
              emit-value
              map-options
              label="Site"
              :disable="!state.client"
            />
          </div>
          <div class="row q-col-gutter-x-sm">
            <q-select
              class="col-6"
              outlined
              stack-label
              dense
              v-model="state.os_target"
              :options="osOptions"
              emit-value
              map-options
              label="Operating systems"
            />
            <q-select
              class="col-6"
              outlined
              stack-label
              dense
              v-model="state.target_mode"
              :options="modeOptions"
              emit-value
              map-options
              label="Hosts"
              hint="Individual hosts can be added or excluded on the Hosts tab"
            />
          </div>

          <div class="bk-heading">Location</div>
          <q-select
            outlined
            stack-label
            dense
            v-model="state.backend"
            :options="backendOptions"
            emit-value
            map-options
            label="Backup location"
            hide-bottom-space
            :rules="[
              (v) =>
                !!v || 'Pick a location (add one on the Backup Locations tab)',
            ]"
          >
            <template v-slot:option="scope">
              <q-item v-bind="scope.itemProps">
                <q-item-section>
                  <q-item-label>{{ scope.opt.label }}</q-item-label>
                  <q-item-label caption>{{ scope.opt.caption }}</q-item-label>
                </q-item-section>
              </q-item>
            </template>
          </q-select>

          <div class="bk-heading">What to back up</div>
          <div class="row q-col-gutter-x-sm">
            <q-select
              class="col-6"
              outlined
              stack-label
              dense
              v-model="state.backuptype"
              :options="typeOptions"
              emit-value
              map-options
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
            <q-select
              class="col-6"
              outlined
              stack-label
              dense
              v-model="state.consistency"
              :options="consistencyOptions"
              emit-value
              map-options
              label="Consistency"
              :hint="
                needsSnapshot
                  ? 'Image backups need Crash or App consistency'
                  : ''
              "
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
          <div class="row items-center no-wrap">
            <q-checkbox
              dense
              class="self-start"
              data-test="include-systemstate"
              v-model="state.include_systemstate"
              :disable="state.os_target === 'linux'"
              label="Include system state (Windows only, additive)"
            />
            <BackupInfo :text="INFO.systemState" />
          </div>
          <div class="bk-muted" data-test="systemstate-help">
            Captures registry hives, boot files and BCD, COM+, WMI, scheduled
            tasks, SYSVOL and AD DS (on a domain controller) as a separate small
            snapshot. It is file-based, read from a shadow copy: no extra
            software (no Windows Server Backup) has to be installed. A manifest
            lists what was captured and what is missing. Tick it when you need
            to restore AD or the registry into a rebuilt server without
            replaying the whole disk.
          </div>
          <div
            v-if="state.os_target === 'linux'"
            class="bk-muted"
            data-test="systemstate-linux"
          >
            Not available: this job targets Linux only, and system state only
            exists on Windows.
          </div>
          <div
            v-else-if="state.os_target === 'any'"
            class="bk-muted"
            data-test="systemstate-any"
          >
            Only the Windows hosts of this job act on it; Linux hosts log that
            it was skipped.
          </div>
          <div
            v-if="
              ['image', 'both'].includes(state.backuptype) &&
              state.os_target !== 'linux'
            "
            class="bk-muted"
            data-test="systemstate-image"
          >
            System state is already inside the image, but a separate system
            state snapshot is still useful for surgical restores.
          </div>
          <div class="row items-center no-wrap">
            <q-checkbox
              dense
              class="self-start"
              v-model="state.all_drives"
              label="All drives (choose per host)"
            />
            <BackupInfo :text="INFO.allDrives" />
          </div>
          <div v-if="state.all_drives" class="bk-note">
            Pick the drives per host in Hosts. Without a pick, every local drive
            is backed up (never devices, /proc, /sys, /run, /tmp, network or
            removable drives).
          </div>
          <div class="row q-col-gutter-x-sm">
            <div
              class="bk-stack"
              :class="state.os_target === 'linux' ? 'col-12' : 'col-6'"
              v-if="state.os_target !== 'windows'"
            >
              <q-input
                outlined
                stack-label
                dense
                autogrow
                type="textarea"
                input-style="min-height: 4.5em"
                v-model="text.paths"
                :disable="state.all_drives"
                :hint="state.all_drives ? allDrivesHint : ''"
                label="Linux paths (one per line)"
                placeholder="/etc&#10;/home&#10;/srv&#10;/var/lib/docker/volumes"
              />
              <q-input
                outlined
                stack-label
                dense
                autogrow
                type="textarea"
                input-style="min-height: 4.5em"
                v-model="text.excludes"
                label="Linux excludes"
                placeholder="*.tmp&#10;/var/cache"
              />
            </div>
            <div
              class="bk-stack"
              :class="state.os_target === 'windows' ? 'col-12' : 'col-6'"
              v-if="state.os_target !== 'linux'"
            >
              <q-input
                outlined
                stack-label
                dense
                autogrow
                type="textarea"
                input-style="min-height: 4.5em"
                v-model="text.windows_paths"
                :disable="state.all_drives"
                :hint="
                  state.all_drives
                    ? allDrivesHint
                    : 'Default set; a path that does not exist on a host is skipped (logged), never an error. All drives adds every fixed volume.'
                "
                label="Windows paths (one per line)"
                placeholder="C:\Users&#10;D:\Shares"
              />
              <q-input
                outlined
                stack-label
                dense
                autogrow
                type="textarea"
                input-style="min-height: 4.5em"
                v-model="text.windows_excludes"
                label="Windows excludes"
                placeholder="*.tmp&#10;C:\Users\*\AppData\Local\Temp"
              />
            </div>
          </div>

          <div class="bk-heading">When</div>
          <div class="row q-col-gutter-x-sm items-start">
            <q-input
              class="col-3"
              outlined
              stack-label
              dense
              v-model="state.schedule_time"
              label="Start (HH:MM)"
              mask="##:##"
              hide-bottom-space
              :rules="[
                (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) || 'HH:MM, 24h',
              ]"
            />
            <q-select
              class="col-5"
              outlined
              stack-label
              dense
              v-model="state.timezone"
              :options="tzFiltered"
              use-input
              input-debounce="0"
              label="Time zone"
              @filter="filterTz"
            />
            <q-input
              class="col-4"
              outlined
              stack-label
              dense
              v-model.number="jitterMin"
              type="number"
              min="0"
              label="Spread starts over (min)"
            >
              <template v-slot:append>
                <BackupInfo :text="INFO.jitter" />
              </template>
            </q-input>
          </div>
          <div class="bk-days">
            <q-btn-toggle
              v-model="dayPreset"
              dense
              no-caps
              flat
              toggle-color="primary"
              :options="[
                { label: 'Every day', value: 'all' },
                { label: 'Weekdays', value: 'weekdays' },
                { label: 'Custom', value: 'custom' },
              ]"
              @update:model-value="applyPreset"
            />
            <q-checkbox
              v-for="(d, i) in DAYS"
              :key="d"
              dense
              :label="d"
              :model-value="state.schedule_days.includes(i)"
              @update:model-value="toggleDay(i, $event)"
            />
          </div>

          <div class="bk-heading">Keep<BackupInfo :text="INFO.keep" /></div>
          <div class="row q-col-gutter-x-sm">
            <q-input
              class="col-3"
              outlined
              stack-label
              dense
              v-model.number="state.keep_daily"
              type="number"
              min="0"
              label="Daily"
            />
            <q-input
              class="col-3"
              outlined
              stack-label
              dense
              v-model.number="state.keep_weekly"
              type="number"
              min="0"
              label="Weekly"
            />
            <q-input
              class="col-3"
              outlined
              stack-label
              dense
              v-model.number="state.keep_monthly"
              type="number"
              min="0"
              label="Monthly"
            />
            <q-input
              class="col-3"
              outlined
              stack-label
              dense
              v-model.number="state.timeout_minutes"
              type="number"
              min="10"
              :disable="noTimeout"
              label="Run timeout (minutes)"
            />
          </div>
          <div class="row items-center no-wrap">
            <q-checkbox
              dense
              class="self-start"
              v-model="noTimeout"
              label="Never time out (no limit)"
            />
            <BackupInfo :text="INFO.timeout" />
          </div>
          <div class="bk-note">
            How long a run may take before it is stopped; a run includes waiting
            for the host's lock. With no limit a run can go on for days and is
            only ended when it finishes, is stopped by hand, or its agent goes
            offline.
          </div>
          <div class="bk-note">
            Every restore point is a full, self-contained backup (deduplicated).
            Pruning and a sample read-back check run on Sundays.
          </div>
          <div class="row items-center no-wrap">
            <q-checkbox
              dense
              class="self-start"
              v-model="state.include_docker_config"
              label="Include Docker configs"
            />
            <BackupInfo :text="INFO.dockerConfig" />
          </div>
          <div class="bk-note">
            Backs up /docker, /etc/docker, detected compose files and an export
            of containers, images and compose config. Needs Docker on the host;
            ignored on hosts without Docker.
          </div>
          <BackupMediaPicker
            v-model:mode="state.include_media"
            v-model:paths="state.media_paths"
            :host-options="mediaHostOptions"
          />
          <div class="bk-heading">Email results</div>
          <div class="row q-col-gutter-x-sm items-start">
            <q-select
              class="col-5"
              outlined
              stack-label
              dense
              v-model="state.notify_mode"
              :options="notifyOptions"
              emit-value
              map-options
              label="Email results"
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
            <q-select
              class="col-7"
              outlined
              stack-label
              dense
              multiple
              use-input
              use-chips
              hide-dropdown-icon
              new-value-mode="add-unique"
              input-debounce="0"
              v-model="state.notify_recipients"
              label="Recipients (type an address, press Enter)"
              :disable="state.notify_mode === 'none'"
              :rules="[recipientsOk]"
              hide-bottom-space
            />
          </div>
          <div class="bk-note">
            Sent after each run of this job, plain text, one email per job per
            check. With no recipients nothing is sent. Company-wide email alerts
            (Email Reports) may also fire for the same runs.
          </div>
          <q-toggle
            dense
            class="self-start"
            v-model="state.enabled"
            label="Enabled"
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn dense flat label="Cancel" v-close-popup />
          <q-btn
            dense
            flat
            label="Save"
            color="primary"
            type="submit"
            :loading="saving"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, computed, onMounted, watch } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import {
  saveBackupPolicy,
  fetchBackupStorage,
  fetchBackupHosts,
} from "@/api/backup";
import { fetchClients } from "@/api/clients";
import {
  DAYS,
  INFO,
  withInfo,
  optionsInfo,
} from "@/components/backup/backupFormat";
import BackupInfo from "@/components/backup/BackupInfo.vue";
import BackupMediaPicker from "@/components/backup/BackupMediaPicker.vue";

const lines = (t) =>
  (t || "")
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);

function allTimezones() {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch (e) {
    return [
      "UTC",
      "America/New_York",
      "America/Chicago",
      "America/Denver",
      "America/Los_Angeles",
    ];
  }
}

export default {
  name: "BackupJobForm",
  components: { BackupInfo, BackupMediaPicker },
  props: {
    job: { type: Object, default: null },
    defaultClient: { type: Number, default: null },
  },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();
    const $q = useQuasar();
    const j = props.job || {};
    const state = ref({
      id: j.id,
      name: j.name || "",
      client: j.name !== undefined ? j.client : props.defaultClient,
      site: j.site || null,
      backend: j.backend || null,
      os_target: j.os_target || "any",
      target_mode: j.target_mode || "servers",
      target_agents: j.target_agents || [],
      exclude_agents: j.exclude_agents || [],
      schedule_time: j.schedule_time || "22:00",
      schedule_days: j.schedule_days
        ? [...j.schedule_days]
        : [0, 1, 2, 3, 4, 5, 6],
      timezone:
        j.timezone ||
        Intl.DateTimeFormat().resolvedOptions().timeZone ||
        "America/New_York",
      jitter_seconds: j.jitter_seconds ?? 1800,
      timeout_minutes:
        j.timeout_minutes === undefined ? 360 : (j.timeout_minutes ?? null),
      keep_daily: j.keep_daily ?? 14,
      keep_weekly: j.keep_weekly ?? 8,
      keep_monthly: j.keep_monthly ?? 12,
      enabled: j.enabled === undefined ? true : j.enabled,
      include_docker_config: !!j.include_docker_config,
      include_media: j.include_media || "none",
      media_paths: (j.media_paths || []).map((m) => ({ ...m })),
      // a legacy "systemstate" type is files + the checkbox (the server migrated it already)
      backuptype:
        !j.backuptype || j.backuptype === "systemstate"
          ? "files"
          : j.backuptype,
      include_systemstate:
        !!j.include_systemstate || j.backuptype === "systemstate",
      all_drives: !!j.all_drives,
      consistency: j.consistency || "none",
      notify_mode: j.notify_mode || "none",
      notify_recipients: [...(j.notify_recipients || [])],
    });
    const text = ref({
      paths: (
        j.paths || [
          "/etc",
          "/home",
          "/root",
          "/srv",
          "/opt",
          "/var/lib/docker/volumes",
        ]
      ).join("\n"),
      excludes: (j.excludes || ["*.tmp", "/var/cache", "/var/tmp"]).join("\n"),
      windows_paths: (
        j.windows_paths || [
          "C:\\Users",
          "C:\\ProgramData",
          "C:\\inetpub",
          "C:\\Shares",
          "C:\\srv",
        ]
      ).join("\n"),
      windows_excludes: (
        j.windows_excludes || [
          "*.tmp",
          "C:\\Users\\*\\AppData\\Local\\Temp",
          "pagefile.sys",
          "hiberfil.sys",
        ]
      ).join("\n"),
    });
    // null or 0 = no limit; the number field keeps the last value while the box is ticked
    const lastTimeout = ref(state.value.timeout_minutes || 360);
    const noTimeout = computed({
      get: () => !state.value.timeout_minutes,
      set: (v) => {
        if (v) {
          lastTimeout.value = state.value.timeout_minutes || lastTimeout.value;
          state.value.timeout_minutes = null;
        } else {
          state.value.timeout_minutes = lastTimeout.value || 360;
        }
      },
    });
    const jitterMin = ref(Math.round(state.value.jitter_seconds / 60));
    const days = state.value.schedule_days;
    const dayPreset = ref(
      days.length === 7
        ? "all"
        : days.length === 5 && days.every((d) => d < 5)
          ? "weekdays"
          : "custom",
    );

    const clients = ref([]);
    const backends = ref([]);
    const saving = ref(false);
    const tzAll = allTimezones();
    const tzFiltered = ref(tzAll);

    const clientOptions = computed(() => [
      { label: "All clients (global job — superusers only)", value: null },
      ...clients.value.map((c) => ({ label: c.name, value: c.id })),
    ]);
    const siteOptions = computed(() => {
      const c = clients.value.find((x) => x.id === state.value.client);
      return [
        { label: "All sites", value: null },
        ...((c && c.sites) || []).map((s) => ({ label: s.name, value: s.id })),
      ];
    });
    const backendOptions = computed(() =>
      backends.value
        .filter(
          (b) => b.enabled && (!b.client || b.client === state.value.client),
        )
        .map((b) => ({
          label: `${b.name}${b.client ? "" : " (global)"}`,
          caption: `${b.provider_display} · ${b.display}`,
          value: b.id,
        })),
    );
    const osOptions = [
      { label: "Linux and Windows", value: "any" },
      { label: "Linux only", value: "linux" },
      { label: "Windows only", value: "windows" },
    ];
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
    const needsSnapshot = computed(
      () =>
        ["image", "both"].includes(state.value.backuptype) &&
        state.value.consistency === "none",
    );
    const allDrivesHint = "Pick the drives per host in Hosts";
    const recipientsOk = () =>
      state.value.notify_mode === "none" ||
      state.value.notify_recipients.length > 0 ||
      "Add at least one recipient";
    const modeOptions = [
      { label: "All servers in scope", value: "servers" },
      { label: "Only hosts picked on the Hosts tab", value: "selected" },
    ];

    // hosts the media scan can ask "what is connected?" (the job's own scope: client, site, OS)
    const hosts = ref([]);
    const mediaHostOptions = computed(() =>
      hosts.value
        .filter(
          (h) =>
            (state.value.client === null || h.client === state.value.client) &&
            (!state.value.site || h.site === state.value.site) &&
            (state.value.os_target === "any" || h.os === state.value.os_target),
        )
        .map((h) => ({
          label: `${h.host} (${h.os}, ${h.client_name}${h.agent_status === "online" ? "" : ", offline"})`,
          value: h.agent_id,
        })),
    );

    onMounted(async () => {
      const [c, b] = await Promise.all([fetchClients(), fetchBackupStorage()]);
      clients.value = c || [];
      backends.value = b || [];
      try {
        hosts.value = (await fetchBackupHosts({ all: "1" })) || [];
      } catch (e) {
        hosts.value = [];
      }
    });

    watch(
      () => state.value.os_target,
      (v) => {
        if (v === "linux") state.value.include_systemstate = false;
      },
    );

    function onClient() {
      state.value.site = null;
      const b = backends.value.find((x) => x.id === state.value.backend);
      if (b && b.client && b.client !== state.value.client)
        state.value.backend = null;
    }
    function toggleDay(i, on) {
      const s = new Set(state.value.schedule_days);
      if (on) s.add(i);
      else s.delete(i);
      state.value.schedule_days = [...s].sort();
      dayPreset.value = "custom";
    }
    function applyPreset(v) {
      if (v === "all") state.value.schedule_days = [0, 1, 2, 3, 4, 5, 6];
      if (v === "weekdays") state.value.schedule_days = [0, 1, 2, 3, 4];
    }
    function filterTz(val, update) {
      update(() => {
        const n = val.toLowerCase();
        tzFiltered.value = n
          ? tzAll.filter((t) => t.toLowerCase().includes(n))
          : tzAll;
      });
    }
    const req = (v) =>
      (v !== null && v !== undefined && String(v).trim().length > 0) ||
      "*Required";

    async function submit() {
      if (
        state.value.include_media === "selected" &&
        !state.value.media_paths.length
      ) {
        $q.notify({
          type: "negative",
          message:
            "Removable & network media: tick at least one volume, or choose all connected media.",
        });
        return;
      }
      saving.value = true;
      const payload = {
        ...state.value,
        media_paths:
          state.value.include_media === "selected"
            ? state.value.media_paths
            : [],
        jitter_seconds: Math.max(0, Number(jitterMin.value) || 0) * 60,
        timeout_minutes: noTimeout.value
          ? null
          : Math.max(10, Number(state.value.timeout_minutes) || 360),
        paths: lines(text.value.paths),
        excludes: lines(text.value.excludes),
        windows_paths: lines(text.value.windows_paths),
        windows_excludes: lines(text.value.windows_excludes),
      };
      try {
        await saveBackupPolicy(payload);
        $q.notify({ type: "positive", message: `${payload.name} saved` });
        onDialogOK();
      } catch (e) {
        /* interceptor notifies */
      } finally {
        saving.value = false;
      }
    }

    return {
      dialogRef,
      onDialogHide,
      state,
      text,
      jitterMin,
      dayPreset,
      clientOptions,
      siteOptions,
      backendOptions,
      osOptions,
      modeOptions,
      typeOptions,
      noTimeout,
      consistencyOptions,
      notifyOptions,
      needsSnapshot,
      mediaHostOptions,
      allDrivesHint,
      recipientsOk,
      tzFiltered,
      saving,
      DAYS,
      INFO,
      optionsInfo,
      onClient,
      toggleDay,
      applyPreset,
      filterTz,
      submit,
      req,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
