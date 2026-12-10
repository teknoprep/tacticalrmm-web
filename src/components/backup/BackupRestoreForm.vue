<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 640px; max-width: 95vw">
      <q-bar>
        Restore {{ title }} — {{ host }}
        <BackupInfo
          :title="`Restore ${title}`"
          :text="INFO.restoreKind[kind] || INFO.restoreKind.files"
        />
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section v-if="kind === 'server'" class="bk-form">
        <div class="text-caption bk-muted">
          Snapshot {{ snapshot.short_id }} ({{ snapshot.time }}) — the whole
          server, not selected files.
        </div>
        <div class="row items-center no-wrap">
          <q-btn-toggle
            v-model="tkind"
            no-caps
            dense
            unelevated
            toggle-color="primary"
            :options="targetKinds"
            @update:model-value="onTargetKind"
          />
          <BackupInfo title="Restore target" :text="optionsInfo(targetKinds)" />
        </div>

        <!-- (a) original agent, in place -->
        <template v-if="tkind === 'agent-original'">
          <q-banner dense class="bg-orange-2 text-black">
            This writes every file of the snapshot over the live server
            <b>{{ host }}</b
            >. It cannot be undone and files changed since the backup are lost.
            The agent's own program, settings and the backup tool's work folders
            are skipped. Rebuilding a server that is down or broken from bare
            metal is not possible this way: restore it to a Proxmox VM (or AWS)
            instead.
          </q-banner>
          <q-input
            v-model="confirm"
            dense
            outlined
            :label="`Type the hostname (${host}) to confirm`"
          >
            <template v-slot:append>
              <BackupInfo :text="INFO.confirmHost" />
            </template>
          </q-input>
        </template>

        <!-- (b) another agent -->
        <template v-if="tkind === 'agent-other'">
          <q-select
            v-model="otherAgent"
            dense
            outlined
            :options="otherAgents"
            option-label="host"
            label="Restore onto this agent"
            :loading="agentsLoading"
            hint="Same operating system as the source; same client unless you are a superuser"
          />
          <q-checkbox
            v-if="isSuper"
            v-model="allClients"
            dense
            label="Include agents of other clients (superuser)"
          />
          <q-checkbox
            v-model="otherOverwrite"
            dense
            label="Write over the originals on that agent"
          >
            <BackupInfo :text="INFO.target['agent-other']" />
          </q-checkbox>
          <q-input
            v-if="!otherOverwrite"
            v-model="otherTarget"
            dense
            outlined
            label="Target folder on that agent (new or empty)"
            :error="!!otherTargetError"
            :error-message="otherTargetError"
          />
          <q-banner dense class="bg-orange-2 text-black">
            <template v-if="otherOverwrite">
              This writes the source server's files over the other machine's
              files, including its network, name and fstab settings. It cannot
              be undone.
            </template>
            <template v-else>
              The files go into a new folder on the other machine, nothing is
              overwritten.
            </template>
            The target's own RMM agent, Mesh agent and backup folders are never
            restored, so it keeps its own identity.
          </q-banner>
          <q-input
            v-model="confirm"
            dense
            outlined
            :label="`Type the target hostname (${otherAgent ? otherAgent.host : '…'}) to confirm`"
          >
            <template v-slot:append>
              <BackupInfo :text="INFO.confirmHost" />
            </template>
          </q-input>
        </template>

        <!-- (c) Proxmox VM, kept -->
        <template v-if="tkind === 'proxmox'">
          <q-select
            v-model="pveHost"
            dense
            outlined
            :options="pveHosts"
            option-label="name"
            label="Proxmox host"
            :loading="agentsLoading"
          />
          <div class="row q-col-gutter-sm">
            <q-input
              class="col"
              v-model.number="pve.cores"
              type="number"
              dense
              outlined
              label="CPU cores"
            />
            <q-input
              class="col"
              v-model.number="pve.memory_mb"
              type="number"
              dense
              outlined
              label="Memory (MB)"
            />
            <q-input
              class="col"
              v-model.number="pve.disk_gb"
              type="number"
              dense
              outlined
              label="Disk (GB)"
              hint="0 = sized from the image"
            />
          </div>
          <q-input
            v-model="pve.vmid"
            dense
            outlined
            label="VM id (optional)"
            :hint="
              pveHost
                ? `Blank = first free id in ${pveHost.restore_vmid_min}–${pveHost.restore_vmid_max}`
                : 'Blank = first free id in the restore range'
            "
            :error="!!vmidError"
            :error-message="vmidError"
          >
            <template v-slot:append>
              <BackupInfo :text="INFO.vmid" />
            </template>
          </q-input>
          <div class="text-caption">
            Network of the restored VM
            <BackupInfo
              title="Network isolation"
              :text="optionsInfo(isolationOptions)"
            />
          </div>
          <q-option-group
            v-model="pve.isolation_mode"
            dense
            :options="isolationOptions"
          >
            <template v-slot:label="opt">
              <span>{{ opt.label }}<BackupInfo :text="opt.info" /></span>
            </template>
          </q-option-group>
          <q-select
            v-if="pve.isolation_mode === 'rule'"
            v-model="pveRule"
            dense
            outlined
            :options="rules"
            option-label="name"
            label="Isolation rule"
            hint="RMM and Mesh addresses are always removed from the list for a restored copy"
          >
            <template v-slot:append>
              <BackupInfo :text="INFO.isolationRule" />
            </template>
          </q-select>
          <q-toggle
            v-model="pve.keep"
            dense
            label="Keep the VM after a successful restore"
          >
            <BackupInfo :text="INFO.keepVm" />
          </q-toggle>
          <q-banner dense class="bg-orange-2 text-black">
            An empty VM is created in the host's restore range, the server is
            rebuilt on it and the VM is left stopped (it is never started for
            you). Before it can ever boot, its RMM agent and Mesh agent are
            switched off on the disk, so the copy cannot register as
            <b>{{ host }}</b
            >. If anything fails the VM is destroyed. Needs a disk image backup
            plus a file backup of the same run.
          </q-banner>
        </template>

        <!-- (d) AWS EC2 -->
        <template v-if="tkind === 'aws'">
          <q-banner v-if="!isSuper" dense class="bg-orange-2 text-black">
            Restoring to AWS needs a superuser.
          </q-banner>
          <template v-else>
            <q-select
              v-model="account"
              dense
              outlined
              :options="accounts"
              option-label="name"
              label="Cloud account"
              :loading="agentsLoading"
              @update:model-value="onAccount"
            />
            <div class="row q-col-gutter-sm">
              <q-input
                class="col"
                v-model="aws.region"
                dense
                outlined
                label="Region"
              />
              <q-select
                class="col"
                v-model="aws.instance_type"
                dense
                outlined
                :options="instanceTypes"
                label="Instance type"
              />
              <q-input
                class="col"
                v-model.number="aws.disk_gb"
                type="number"
                dense
                outlined
                label="Disk (GB)"
              />
            </div>
            <div class="row q-col-gutter-sm">
              <q-input
                class="col"
                v-model="aws.subnet_id"
                dense
                outlined
                label="Subnet id"
                hint="subnet-0123abcd"
              />
              <q-input
                class="col"
                v-model="aws.security_group_id"
                dense
                outlined
                label="Security group id"
                hint="sg-0123abcd"
              />
            </div>
            <q-toggle
              v-model="aws.keep"
              dense
              label="Keep the instance after a successful restore"
            >
              <BackupInfo :text="INFO.keepVm" />
            </q-toggle>
            <q-banner dense class="bg-orange-2 text-black">
              A helper machine is started in your subnet to rebuild the server
              on a new disk, then it is replaced by a new instance of the chosen
              type. This costs money while it runs. The security group must let
              the helper reach the RMM server and the backup location (outbound
              HTTPS); give it no inbound rules. A new instance is always
              created; an existing one is never touched. The RMM agent in the
              copy is switched off on its disk before it first boots. Everything
              created is tagged <code>rmm-restore</code> and is removed again if
              the restore fails. Windows needs an S3 import bucket configured on
              the server.
            </q-banner>
          </template>
        </template>
      </q-card-section>
      <q-card-section
        v-else-if="kind === 'systemstate'"
        class="bk-form"
        data-test="systemstate-restore"
      >
        <div class="text-caption bk-muted">
          <template v-if="snapshotIsState">
            System state snapshot {{ snapshot.short_id }} ({{ snapshot.time }}).
          </template>
          <template v-else>
            Uses the newest system state snapshot of {{ host }} on this location
            (the one you opened is not a system state snapshot).
          </template>
          Windows only. The snapshot is a set of files (registry hives, boot
          files, SYSVOL, AD DS …) with a manifest.json.
        </div>
        <q-banner
          v-if="ssTarget && ssTarget.wbadmin_available === true"
          dense
          rounded
          class="bg-green-1 text-green-10"
          data-test="systemstate-wbadmin-yes"
        >
          <b>{{ ssTarget.host }} has wbadmin.exe: supported restore.</b> The
          snapshot's backup folder is restored into a local staging folder on
          the target, then wbadmin recovers the system state from it (a snapshot
          made as files, without a wbadmin backup inside, still ends as the
          manual restore below).
        </q-banner>
        <q-banner
          v-else-if="ssTarget && ssTarget.wbadmin_available === false"
          dense
          rounded
          class="bg-orange-1 text-orange-10"
          data-test="systemstate-wbadmin-no"
        >
          <b>{{ ssTarget.host }} has no wbadmin.exe: manual restore.</b>
          Nothing is installed and nothing is applied to the running server. The
          files are restored to a folder on the target and the run ends with a
          warning that lists what you must put back yourself: registry hives
          under %SystemRoot%\System32\config from WinRE or offline, SYSVOL,
          BCD/boot files, the COM+ database and the WMI repository. For a domain
          controller, Active Directory must be restored from the NTDS copy with
          Microsoft's procedure or a supported tool; the agent cannot do that
          safely online.
        </q-banner>
        <q-banner
          v-else-if="ssTarget"
          dense
          rounded
          class="bg-grey-3"
          data-test="systemstate-wbadmin-unknown"
        >
          Not known yet whether {{ ssTarget.host }} has wbadmin.exe (it is
          reported by the host's next backup run). If it has, the supported
          wbadmin recovery runs; if not, the files are restored to a folder and
          the run ends with a warning listing the manual steps (registry hives
          from WinRE, SYSVOL, BCD/boot, COM+, WMI; AD from the NTDS copy with
          Microsoft's procedure).
        </q-banner>
        <q-select
          v-model="ssTarget"
          dense
          outlined
          :options="ssAgents"
          option-label="host"
          label="Restore onto this Windows agent"
          :loading="agentsLoading"
          hint="Its machine name must be the same as the backed-up server's"
        />
        <q-checkbox
          v-model="authSysvol"
          dense
          data-test="authsysvol"
          label="Authoritative SYSVOL restore (AD)"
        >
          <BackupInfo :text="INFO.authoritative" />
        </q-checkbox>
        <div class="bk-muted">
          Marks the restored SYSVOL as authoritative so it replicates to the
          other domain controllers. Leave it off unless you are recovering the
          only good copy.
        </div>
        <q-banner dense class="bg-orange-2 text-black" data-test="ss-warning">
          This restores the server's registry, Active Directory and SYSVOL state
          from the backup, replacing the current state. It is disruptive and
          cannot be undone. The server needs a reboot afterwards; RMM does not
          reboot it automatically.
        </q-banner>
        <q-checkbox
          v-model="ssAck"
          dense
          data-test="ss-ack"
          label="I understand: registry, AD and SYSVOL are replaced and the server needs a reboot"
        />
        <q-input
          v-model="confirm"
          dense
          outlined
          :label="`Type the hostname (${ssTarget ? ssTarget.host : host}) to confirm`"
        >
          <template v-slot:append>
            <BackupInfo :text="INFO.confirmHost" />
          </template>
        </q-input>
      </q-card-section>
      <q-card-section v-else class="q-gutter-sm">
        <div class="text-caption bk-muted">
          Snapshot {{ snapshot.short_id }} ({{ snapshot.time }}) —
          {{ paths.length }} item(s):
          <code>{{ paths[0] }}</code>
        </div>
        <template v-if="kind === 'imagefiles'">
          <div class="text-caption bk-muted">
            Read-only image <code>{{ imagePath }}</code> — the files are copied
            out of the mounted image on the Proxmox host, then restored to the
            target host below.
          </div>
          <q-select
            v-model="targetAgent"
            dense
            outlined
            :options="targetAgents"
            option-label="host"
            label="Restore to host (same client)"
            :loading="agentsLoading"
            @update:model-value="onTargetAgent"
          />
          <q-banner dense class="bg-orange-2 text-black">
            Files are restored into a new empty folder, never over the
            originals. They appear below the folder under a staging path
            (<code>…/rmm-extract/r&lt;id&gt;/&lt;partition&gt;/…</code>).
            <template v-if="ntfs">
              <b
                >NTFS (Windows) images carry data and timestamps only: no ACLs,
                owners or alternate data streams.</b
              >
            </template>
          </q-banner>
        </template>
        <q-checkbox
          v-if="kind !== 'imagefiles'"
          v-model="original"
          dense
          label="Restore to original location"
        >
          <BackupInfo :text="INFO.target['agent-original']" />
        </q-checkbox>
        <div v-if="original" class="text-negative text-weight-medium">
          This overwrites files on the live machine
        </div>
        <q-input
          v-if="original"
          v-model="confirm"
          dense
          outlined
          :label="`Type the hostname (${host}) to confirm`"
        >
          <template v-slot:append>
            <BackupInfo :text="INFO.confirmHost" />
          </template>
        </q-input>
        <q-input
          v-else
          v-model="target"
          dense
          outlined
          :label="
            kind === 'image'
              ? 'Target file path on the host'
              : kind === 'imagefiles'
                ? 'Target folder on the host'
                : 'Alternate target path on the host'
          "
          :error="!!targetError"
          :error-message="targetError"
        />
      </q-card-section>
      <q-card-actions align="right">
        <q-btn flat no-caps label="Cancel" v-close-popup />
        <q-btn
          no-caps
          color="primary"
          label="Restore"
          :disable="!valid"
          :loading="saving"
          @click="submit"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, computed, watch } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import {
  createBackupRestore,
  fetchBackupHosts,
  fetchValidationHosts,
  fetchIsolationRules,
  fetchCloudAccounts,
} from "@/api/backup";
import { INFO, withInfo, optionsInfo } from "@/components/backup/backupFormat";
import BackupInfo from "@/components/backup/BackupInfo.vue";

export default {
  name: "BackupRestoreForm",
  components: { BackupInfo },
  props: {
    backend: { type: [String, Number], required: true },
    agentId: { type: String, required: true },
    host: { type: String, required: true },
    snapshot: { type: Object, required: true },
    kind: { type: String, default: "files" },
    paths: { type: Array, default: () => [] },
    // kind "imagefiles": files from inside an image of a snapshot (read-only image session on a Proxmox host)
    imageSession: { type: Number, default: null },
    imagePath: { type: String, default: "" },
    clientName: { type: String, default: "" },
    ntfs: { type: Boolean, default: false },
  },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const $q = useQuasar();
    const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();
    const original = ref(false);
    const confirm = ref("");
    const saving = ref(false);
    const auto = Date.now().toString(36);
    const target = ref(
      props.kind === "image"
        ? `/var/tmp/rmm-restore/${auto}/image.img`
        : `/var/tmp/rmm-restore/${auto}`,
    );

    const title = computed(() =>
      props.kind === "image"
        ? "image"
        : props.kind === "imagefiles"
          ? "files from an image"
          : props.kind === "server"
            ? "whole server"
            : props.kind === "systemstate"
              ? "system state"
              : "files",
    );

    // ---- kind "systemstate": Windows only, typed confirmation + acknowledgement
    const ssTarget = ref(null);
    const ssAgents = ref([]);
    const ssAck = ref(false);
    const authSysvol = ref(false);
    const snapshotIsState = computed(() =>
      ((props.snapshot && props.snapshot.tags) || []).includes("systemstate"),
    );

    // ---- kind "server": where the whole server goes
    const targetKinds = withInfo(
      [
        { label: "Original agent", value: "agent-original" },
        { label: "Another agent", value: "agent-other" },
        { label: "Proxmox VM", value: "proxmox" },
        { label: "AWS", value: "aws" },
      ],
      INFO.target,
    );
    // a restored copy never gets isolation "none": only no network, or a rule (without RMM / Mesh addresses)
    const isolationOptions = withInfo(
      [
        { label: "No network at all", value: "no-network" },
        { label: "Only what an isolation rule allows", value: "rule" },
      ],
      INFO.isolation,
    );
    const tkind = ref("agent-original");
    const isSuper = ref(false);
    const allClients = ref(false);
    const allHosts = ref([]);
    const otherAgent = ref(null);
    const otherOverwrite = ref(false);
    const otherTarget = ref("");
    const pveHosts = ref([]);
    const pveHost = ref(null);
    const rules = ref([]);
    const pveRule = ref(null);
    const pve = ref({
      cores: 2,
      memory_mb: 4096,
      disk_gb: 0,
      vmid: "",
      keep: true,
      isolation_mode: "rule",
    });
    const accounts = ref([]);
    const account = ref(null);
    const aws = ref({
      region: "us-east-1",
      instance_type: "t3.large",
      disk_gb: 40,
      subnet_id: "",
      security_group_id: "",
      keep: true,
    });
    const instanceTypes = computed(() =>
      account.value ? account.value.instance_types || [] : [],
    );
    const sourceOs = computed(() => {
      const h = allHosts.value.find((x) => x.agent_id === props.agentId);
      return h ? h.os : "";
    });
    const otherAgents = computed(() =>
      allHosts.value.filter(
        (h) =>
          h.agent_id !== props.agentId &&
          (!sourceOs.value || h.os === sourceOs.value) &&
          (allClients.value ||
            !props.clientName ||
            h.client_name === props.clientName),
      ),
    );
    function onTargetKind() {
      confirm.value = "";
    }
    function onAccount(a) {
      if (!a) return;
      aws.value.region = a.region || aws.value.region;
      if (!(a.instance_types || []).includes(aws.value.instance_type))
        aws.value.instance_type = (a.instance_types || [])[0] || "";
    }
    watch(otherAgent, (a) => {
      otherTarget.value = a
        ? a.os === "windows"
          ? `C:\\RMMRestore\\${auto}`
          : `/var/tmp/rmm-restore/${auto}`
        : "";
    });
    async function loadServerTargets() {
      if (props.kind !== "server") return;
      agentsLoading.value = true;
      try {
        allHosts.value = await fetchBackupHosts({});
      } catch (e) {
        allHosts.value = [];
      }
      try {
        pveHosts.value = (await fetchValidationHosts()).filter(
          (h) => h.enabled,
        );
        pveHost.value = pveHosts.value[0] || null;
        rules.value = (await fetchIsolationRules()).filter((r) => r.enabled);
        pveRule.value = rules.value[0] || null;
      } catch (e) {
        pveHosts.value = [];
      }
      try {
        // only a superuser gets an answer; for everyone else AWS stays unavailable
        accounts.value = (await fetchCloudAccounts()).filter((a) => a.enabled);
        isSuper.value = true;
        account.value = accounts.value[0] || null;
        onAccount(account.value);
      } catch (e) {
        isSuper.value = false;
      }
      agentsLoading.value = false;
    }
    loadServerTargets();
    const otherTargetError = computed(() => {
      if (otherOverwrite.value) return "";
      const t = otherTarget.value.trim();
      if (!t) return "Target folder is required";
      if (t === "/")
        return "Use 'over the originals' for the original location";
      return "";
    });
    const vmidError = computed(() => {
      const v = String(pve.value.vmid || "").trim();
      if (!v) return "";
      const n = Number(v);
      const h = pveHost.value;
      if (!Number.isInteger(n)) return "Must be a number";
      if (h && (n < h.restore_vmid_min || n > h.restore_vmid_max))
        return `Must be inside ${h.restore_vmid_min}–${h.restore_vmid_max}`;
      return "";
    });
    const serverValid = computed(() => {
      if (tkind.value === "agent-original")
        return !!props.host && confirm.value === props.host;
      if (tkind.value === "agent-other")
        return (
          !!otherAgent.value &&
          !otherTargetError.value &&
          confirm.value === otherAgent.value.host
        );
      if (tkind.value === "proxmox")
        return (
          !!pveHost.value &&
          !vmidError.value &&
          (pve.value.isolation_mode !== "rule" || !!pveRule.value) &&
          pve.value.cores >= 1 &&
          pve.value.memory_mb >= 512
        );
      return (
        isSuper.value &&
        !!account.value &&
        !!aws.value.instance_type &&
        /^subnet-[0-9a-f]{8,17}$/.test(aws.value.subnet_id.trim()) &&
        /^sg-[0-9a-f]{8,17}$/.test(aws.value.security_group_id.trim()) &&
        aws.value.disk_gb >= 8
      );
    });
    function serverTarget() {
      if (tkind.value === "agent-original") return { kind: "agent-original" };
      if (tkind.value === "agent-other")
        return {
          kind: "agent-other",
          agent_id: otherAgent.value.agent_id,
          overwrite: otherOverwrite.value,
          target_path: otherOverwrite.value ? "" : otherTarget.value.trim(),
        };
      if (tkind.value === "proxmox") {
        const v = String(pve.value.vmid || "").trim();
        return {
          kind: "proxmox",
          validation_host: pveHost.value.id,
          cores: pve.value.cores,
          memory_mb: pve.value.memory_mb,
          disk_gb: pve.value.disk_gb || 0,
          vmid: v ? Number(v) : null,
          keep: pve.value.keep,
          isolation_mode: pve.value.isolation_mode,
          isolation_rule:
            pve.value.isolation_mode === "rule" ? pveRule.value.id : null,
        };
      }
      return {
        kind: "aws",
        cloud_account: account.value.id,
        region: aws.value.region.trim(),
        instance_type: aws.value.instance_type,
        subnet_id: aws.value.subnet_id.trim(),
        security_group_id: aws.value.security_group_id.trim(),
        disk_gb: aws.value.disk_gb,
        keep: aws.value.keep,
      };
    }
    const targetAgent = ref(null);
    const targetAgents = ref([]);
    const agentsLoading = ref(false);
    function onTargetAgent(a) {
      if (!a) return;
      const win = a.os === "windows";
      target.value = win
        ? `C:\\RMMRestore\\${auto}`
        : `/var/tmp/rmm-restore/${auto}`;
    }
    async function loadTargets() {
      if (props.kind !== "imagefiles") return;
      agentsLoading.value = true;
      try {
        const all = await fetchBackupHosts({});
        targetAgents.value = all.filter(
          (h) => !props.clientName || h.client_name === props.clientName,
        );
        targetAgent.value =
          targetAgents.value.find((h) => h.agent_id === props.agentId) ||
          targetAgents.value[0] ||
          null;
        onTargetAgent(targetAgent.value);
      } catch (e) {
        targetAgents.value = [];
      } finally {
        agentsLoading.value = false;
      }
    }
    loadTargets();
    async function loadSystemStateTargets() {
      if (props.kind !== "systemstate") return;
      agentsLoading.value = true;
      try {
        const all = await fetchBackupHosts({});
        ssAgents.value = all.filter(
          (h) =>
            h.os === "windows" &&
            (!props.clientName || h.client_name === props.clientName),
        );
        ssTarget.value =
          ssAgents.value.find((h) => h.agent_id === props.agentId) ||
          ssAgents.value[0] ||
          null;
      } catch (e) {
        ssAgents.value = [];
      } finally {
        agentsLoading.value = false;
      }
    }
    loadSystemStateTargets();
    watch(ssTarget, () => {
      confirm.value = "";
    });

    const targetError = computed(() => {
      if (original.value) return "";
      const t = target.value.trim();
      if (!t) return "Target path is required";
      if (props.kind === "image") {
        if (/^\/(dev|proc|sys)(\/|$)/.test(t))
          return "Block devices and /dev, /proc, /sys are not allowed";
        if (t.endsWith("/")) return "Image restore needs a file path";
      }
      return "";
    });
    const valid = computed(() => {
      if (props.kind === "server") return serverValid.value;
      if (props.kind === "systemstate")
        return (
          !!ssTarget.value &&
          ssAck.value &&
          confirm.value === ssTarget.value.host
        );
      if (!props.paths.length && props.kind !== "image") return false;
      if (props.kind === "imagefiles")
        return !!targetAgent.value && !targetError.value;
      if (original.value) return confirm.value === props.host;
      return !targetError.value;
    });

    async function submit() {
      saving.value = true;
      try {
        if (props.kind === "server") {
          const rs = await createBackupRestore({
            backend: props.backend,
            agent_id: props.agentId,
            snapshot_id: props.snapshot.id,
            snapshot_time: props.snapshot.time,
            kind: "server",
            confirm:
              tkind.value === "agent-original" || tkind.value === "agent-other"
                ? confirm.value
                : "",
            target: serverTarget(),
          });
          $q.notify({
            type: "positive",
            message: `Whole-server restore #${rs.id} requested`,
          });
          onDialogOK(rs);
          return;
        }
        if (props.kind === "systemstate") {
          const rs = await createBackupRestore({
            backend: props.backend,
            agent_id: props.agentId,
            kind: "systemstate",
            // empty = the newest snapshot tagged systemstate of this host
            systemstate_snapshot_id: snapshotIsState.value
              ? props.snapshot.id
              : null,
            target_agent_id: ssTarget.value.agent_id,
            authoritative_sysvol: authSysvol.value,
            confirm: confirm.value,
            acknowledge_systemstate: ssAck.value,
          });
          $q.notify({
            type: "positive",
            message: `System state restore #${rs.id} requested. Reboot the server when it finishes.`,
          });
          onDialogOK(rs);
          return;
        }
        const r = await createBackupRestore({
          backend: props.backend,
          agent_id:
            props.kind === "imagefiles" && targetAgent.value
              ? targetAgent.value.agent_id
              : props.agentId,
          image_session: props.imageSession,
          image_path: props.imagePath,
          snapshot_id: props.snapshot.id,
          snapshot_time: props.snapshot.time,
          kind: props.kind,
          paths: props.paths,
          target_path: original.value ? "" : target.value.trim(),
          overwrite: props.kind === "imagefiles" ? false : original.value,
          confirm: original.value ? confirm.value : "",
        });
        $q.notify({
          type: "positive",
          message: `Restore #${r.id} requested`,
        });
        onDialogOK(r);
      } catch (e) {
        /* interceptor notifies */
      } finally {
        saving.value = false;
      }
    }

    return {
      dialogRef,
      onDialogHide,
      original,
      confirm,
      target,
      targetError,
      valid,
      saving,
      submit,
      title,
      targetAgent,
      targetAgents,
      agentsLoading,
      onTargetAgent,
      INFO,
      optionsInfo,
      targetKinds,
      isolationOptions,
      tkind,
      isSuper,
      allClients,
      otherAgent,
      otherAgents,
      otherOverwrite,
      otherTarget,
      otherTargetError,
      pveHosts,
      pveHost,
      rules,
      pveRule,
      pve,
      vmidError,
      accounts,
      account,
      aws,
      instanceTypes,
      onTargetKind,
      onAccount,
      ssTarget,
      ssAgents,
      ssAck,
      authSysvol,
      snapshotIsState,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
