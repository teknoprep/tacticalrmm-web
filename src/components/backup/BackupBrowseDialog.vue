<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 1000px; max-width: 95vw">
      <q-bar>
        Browse backups — {{ storageName }}
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section v-if="working" class="row items-center q-gutter-sm">
        <q-spinner size="sm" /> <span>Working…</span>
      </q-card-section>
      <q-card-section v-if="message" class="text-negative">{{
        message
      }}</q-card-section>

      <!-- step 1: host -->
      <q-card-section v-if="step === 1">
        <q-select
          v-model="host"
          dense
          outlined
          :options="hosts"
          option-label="host"
          label="Host (agent)"
          :loading="hostsLoading"
          @update:model-value="loadSnapshots"
        />
        <div v-if="hostsNote" class="text-caption text-warning q-mt-xs">
          {{ hostsNote }}
        </div>
        <div v-else class="text-caption bk-muted q-mt-xs">
          Only hosts that have a backup in this location.
        </div>
        <div v-if="!hostsLoading && !hosts.length" class="text-caption q-mt-xs">
          No backups found yet.
        </div>
      </q-card-section>

      <!-- step 2: snapshots -->
      <q-card-section v-if="step === 2">
        <q-btn
          flat
          dense
          no-caps
          icon="arrow_back"
          label="Hosts"
          @click="step = 1"
        />
        <div class="text-caption bk-muted q-mt-xs">
          Size is the logical size of everything in the snapshot; Added is what
          this snapshot newly wrote (deduplicated).
        </div>
        <q-table
          dense
          flat
          :rows="snapshots"
          :columns="snapCols"
          row-key="id"
          :pagination="{ rowsPerPage: 15 }"
          no-data-label="No snapshots found"
          @row-click="(e, row) => openSnapshot(row)"
        >
          <template v-slot:body-cell-type="props">
            <q-td :props="props"
              ><q-chip dense square color="grey-7" text-color="white">{{
                kindOf(props.row)
              }}</q-chip></q-td
            >
          </template>
          <template v-slot:body-cell-size="props">
            <q-td :props="props" class="text-no-wrap">{{
              sizeText(props.row)
            }}</q-td>
          </template>
          <template v-slot:body-cell-added="props">
            <q-td :props="props" class="text-no-wrap">{{
              humanBytes(props.row.added)
            }}</q-td>
          </template>
        </q-table>
      </q-card-section>

      <!-- step 3: tree -->
      <q-card-section v-if="step === 3">
        <q-btn
          flat
          dense
          no-caps
          icon="arrow_back"
          label="Snapshots"
          @click="step = 2"
        />
        <span class="q-ml-sm text-caption"
          >{{ snapshot.short_id }} — {{ snapshot.time }}</span
        >
        <q-banner v-if="truncated" dense class="bg-orange-2 text-black q-my-sm">
          Truncated at 5000 entries
        </q-banner>
        <div v-if="kindOf(snapshot) === 'image'" class="q-mt-sm text-caption">
          Disk image snapshot. Tick one image file to restore the whole image as
          a file, or use <b>Browse inside</b> to pick single files and folders
          (the image is opened read-only on a Proxmox host).
        </div>
        <q-tree
          :key="treeKey"
          v-model:ticked="ticked"
          v-model:expanded="expanded"
          :nodes="nodes"
          node-key="path"
          tick-strategy="strict"
          @lazy-load="onLazyLoad"
        >
          <template v-slot:default-header="prop">
            <div class="row items-center">
              <q-icon :name="prop.node.icon" class="q-mr-xs" />
              <span>{{ prop.node.label }}</span>
              <q-btn
                v-if="isImageNode(prop.node)"
                dense
                flat
                no-caps
                size="sm"
                color="primary"
                icon="folder_open"
                label="Browse inside"
                class="q-ml-sm"
                @click.stop="openImage(prop.node.path)"
              />
            </div>
          </template>
        </q-tree>
      </q-card-section>
      <q-card-actions v-if="step === 3" align="right">
        <q-btn
          v-if="host && host.os === 'windows'"
          flat
          no-caps
          color="primary"
          icon="settings_backup_restore"
          label="Restore system state…"
          data-test="restore-systemstate"
          @click="restoreSystemState"
        >
          <q-tooltip
            >Windows only: restore registry, AD and SYSVOL state (wbadmin if
            installed, else manual steps) (needs a reboot afterwards)</q-tooltip
          >
        </q-btn>
        <q-btn
          flat
          no-caps
          color="primary"
          icon="dns"
          label="Restore whole server…"
          @click="restoreServer"
        >
          <q-tooltip
            >Rebuild the whole server: over the original, onto another agent,
            into a Proxmox VM or onto AWS</q-tooltip
          >
        </q-btn>
        <q-btn
          no-caps
          color="primary"
          label="Restore selected"
          :disable="
            kindOf(snapshot) === 'image'
              ? !(ticked.length === 1 && isImagePath(ticked[0]))
              : !ticked.length
          "
          @click="restore"
        />
      </q-card-actions>

      <!-- step 4: inside a disk image (read-only) -->
      <q-card-section v-if="step === 4">
        <q-btn
          flat
          dense
          no-caps
          icon="arrow_back"
          label="Snapshot"
          @click="leaveImage"
        />
        <span class="q-ml-sm text-caption"
          ><code>{{ imagePath }}</code></span
        >
        <q-chip dense square color="grey-8" text-color="white" icon="lock"
          >read-only image</q-chip
        >
        <q-banner
          v-if="session"
          dense
          :class="sessionEnded ? 'bg-red-2 text-black' : 'bg-blue-1 text-black'"
          class="q-my-sm"
        >
          <q-spinner v-if="sessionBusy" size="xs" class="q-mr-sm" />
          {{ bannerText }}
          <template v-slot:action>
            <q-btn
              v-if="!sessionEnded"
              flat
              dense
              no-caps
              color="negative"
              label="Cancel"
              @click="cancelSession"
            />
          </template>
        </q-banner>
        <q-banner
          v-if="sessionBusy"
          dense
          class="bg-orange-2 text-black q-mb-sm"
        >
          The first open can take several minutes: the image is dumped from the
          repository to scratch space on the Proxmox host and mounted read-only.
          Later folders open quickly. The session closes after
          {{ session ? session.idle_minutes : 30 }} minutes without use (or
          {{ session ? session.hard_cap_hours : 4 }} hours at most).
        </q-banner>
        <div v-if="session && notBrowsable.length" class="text-caption q-mb-sm">
          Not browsable:
          <span v-for="p in notBrowsable" :key="p.name" class="q-mr-sm"
            >{{ p.name || "image" }} ({{ p.fstype }}): {{ p.note }}</span
          >
        </div>
        <div v-if="hasNtfs" class="text-caption text-warning q-mb-sm">
          NTFS (Windows) files are restored with data and timestamps only — no
          ACLs, owners or alternate data streams.
        </div>
        <q-banner
          v-if="imgTruncated"
          dense
          class="bg-orange-2 text-black q-my-sm"
        >
          Truncated at 5000 entries
        </q-banner>
        <q-tree
          :key="imgTreeKey"
          v-model:ticked="imgTicked"
          v-model:expanded="imgExpanded"
          :nodes="imgNodes"
          node-key="path"
          tick-strategy="strict"
          @lazy-load="onImgLazyLoad"
        />
      </q-card-section>
      <q-card-actions v-if="step === 4" align="right">
        <q-btn
          no-caps
          color="primary"
          label="Restore selected"
          :disable="!imgTicked.length || sessionEnded"
          @click="restoreFromImage"
        />
      </q-card-actions>

      <!-- step 5: winimg backup: mount, then browse the mounted image (read-only) -->
      <q-card-section v-if="step === 5">
        <q-btn
          flat
          dense
          no-caps
          icon="arrow_back"
          label="Backups"
          data-test="wi-back"
          @click="leaveWinimg"
        />
        <span class="q-ml-sm text-caption"
          >{{ snapshot.hostname || (host && host.host) }} —
          {{ snapshot.id }}</span
        >
        <q-chip dense square color="grey-8" text-color="white" icon="lock"
          >read-only image</q-chip
        >
        <div v-if="!wiMounted" class="q-mt-sm">
          <q-btn
            no-caps
            color="primary"
            icon="eject"
            label="Mount"
            data-test="wi-mount"
            :loading="working"
            @click="mountWinimg"
          />
          <span class="q-ml-sm text-caption bk-muted"
            >Opens the backup image read-only so you can look at its
            files.</span
          >
        </div>
        <template v-else>
          <q-banner
            v-if="session"
            dense
            :class="
              sessionEnded ? 'bg-red-2 text-black' : 'bg-blue-1 text-black'
            "
            class="q-my-sm"
          >
            <q-spinner v-if="sessionBusy" size="xs" class="q-mr-sm" />
            {{ bannerText }}
          </q-banner>
          <q-btn
            flat
            dense
            no-caps
            color="negative"
            label="Unmount"
            data-test="wi-unmount"
            @click="unmountWinimg"
          />
          <q-banner
            v-if="imgTruncated"
            dense
            class="bg-orange-2 text-black q-my-sm"
          >
            Truncated at 5000 entries
          </q-banner>
          <q-breadcrumbs class="q-my-sm" data-test="wi-breadcrumb">
            <q-breadcrumbs-el
              v-for="(c, i) in wiCrumbs"
              :key="c.path"
              :label="c.label"
              :icon="i === 0 ? 'storage' : undefined"
              class="cursor-pointer"
              data-test="wi-crumb"
              @click="wiOpen(c.path)"
            />
          </q-breadcrumbs>
          <q-markup-table dense flat>
            <thead>
              <tr>
                <th style="width: 40px"></th>
                <th class="text-left">Name</th>
                <th class="text-left">Type</th>
                <th class="text-right">Size</th>
                <th class="text-left">Modified</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="e in wiEntries"
                :key="e.path"
                data-test="wi-row"
                :class="e.type === 'dir' ? 'cursor-pointer' : ''"
                @click="e.type === 'dir' && wiOpen(e.path)"
              >
                <td @click.stop>
                  <q-checkbox
                    v-model="wiSelected"
                    dense
                    :val="e.path"
                    data-test="wi-check"
                  />
                </td>
                <td class="text-left">
                  <q-icon
                    :name="e.type === 'dir' ? 'folder' : 'description'"
                    class="q-mr-xs"
                  />{{ e.name }}
                </td>
                <td class="text-left">
                  {{ e.type === "dir" ? "folder" : "file" }}
                </td>
                <td class="text-right text-no-wrap">
                  {{ e.type === "dir" ? "" : humanBytes(e.size) }}
                </td>
                <td class="text-left text-no-wrap">{{ e.mtime }}</td>
              </tr>
              <tr v-if="!wiEntries.length && !working">
                <td colspan="5" class="text-caption">This folder is empty.</td>
              </tr>
            </tbody>
          </q-markup-table>
          <div class="q-mt-md">
            <div class="text-caption bk-muted">
              Restore the {{ wiSelected.length }} selected item(s) to an agent.
            </div>
            <q-select
              v-model="wiAgent"
              dense
              outlined
              emit-value
              map-options
              :options="wiAgentOptions"
              label="Target agent"
              class="q-mt-xs"
              data-test="wi-agent"
            />
            <q-input
              v-model="wiDest"
              dense
              outlined
              label="Destination folder (e.g. C:\Restored)"
              class="q-mt-xs"
              data-test="wi-dest"
            />
            <q-checkbox
              v-model="wiOverwrite"
              dense
              label="Overwrite existing files"
              class="q-mt-xs"
              data-test="wi-overwrite"
            />
            <div>
              <q-btn
                no-caps
                color="primary"
                icon="settings_backup_restore"
                label="Restore"
                class="q-mt-sm"
                data-test="wi-restore"
                :disable="
                  !wiSelected.length ||
                  !wiAgent ||
                  !wiDest.trim() ||
                  sessionEnded
                "
                @click="wiConfirm = true"
              />
            </div>
          </div>
          <q-dialog v-model="wiConfirm">
            <q-card v-if="wiConfirm" data-test="wi-confirm">
              <q-card-section>
                Restore {{ wiSelected.length }} item(s) to
                <code>{{ wiDest }}</code> on {{ wiAgent }}.
                {{
                  wiOverwrite
                    ? "Existing files WILL be overwritten."
                    : "Existing files are kept."
                }}
              </q-card-section>
              <q-card-actions align="right">
                <q-btn flat no-caps label="Cancel" v-close-popup />
                <q-btn
                  no-caps
                  color="primary"
                  label="Confirm restore"
                  data-test="wi-confirm-ok"
                  @click="doWinimgRestore"
                />
              </q-card-actions>
            </q-card>
          </q-dialog>
        </template>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import {
  browseBackupStorage,
  cancelImageSession,
  fetchBackupBrowse,
  fetchImageSession,
  keepAliveImageSession,
  fetchBackupHosts,
  fetchBackupStorageHosts,
  restoreImageFiles,
} from "@/api/backup";
import { fetchAgents } from "@/api/agents";
import { humanBytes } from "@/components/backup/backupFormat";
import BackupRestoreForm from "@/components/backup/BackupRestoreForm.vue";

const POLL_MS = 3000;
const MAX_MS = 120000;

export default {
  name: "BackupBrowseDialog",
  props: {
    storageId: { type: Number, required: true },
    storageName: { type: String, default: "" },
    client: { type: [Number, String], default: null },
    agentId: { type: String, default: "" },
  },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const $q = useQuasar();
    const { dialogRef, onDialogHide } = useDialogPluginComponent();
    const step = ref(1);
    const hosts = ref([]);
    const hostsLoading = ref(false);
    const host = ref(null);
    const hostsNote = ref("");
    const snapshots = ref([]);
    const snapshot = ref({});
    const nodes = ref([]);
    const ticked = ref([]);
    const expanded = ref([]);
    const treeKey = ref(0);
    const truncated = ref(false);
    const working = ref(false);
    const message = ref("");
    let stopped = false;
    let sessionTimer = null;
    let tickTimer = null;
    let lastKeepAlive = 0;
    // inside an image
    const imagePath = ref("");
    const session = ref(null);
    const sessionAt = ref(0);
    const nowTick = ref(Date.now());
    const imgNodes = ref([]);
    const imgTicked = ref([]);
    const imgExpanded = ref([]);
    const imgTreeKey = ref(0);
    const imgTruncated = ref(false);
    onBeforeUnmount(() => {
      stopped = true;
      stopSessionTimers();
    });

    const snapCols = [
      {
        name: "time",
        label: "Time",
        field: "time",
        align: "left",
        sortable: true,
      },
      { name: "short_id", label: "ID", field: "short_id", align: "left" },
      { name: "hostname", label: "Host", field: "hostname", align: "left" },
      {
        name: "tags",
        label: "Tags",
        field: (r) => (r.tags || []).join(", "),
        align: "left",
      },
      { name: "type", label: "Type", field: "id", align: "left" },
      { name: "size", label: "Size", field: "size", align: "right" },
      { name: "added", label: "Added", field: "added", align: "right" },
    ];
    const kindOf = (s) => ((s.tags || []).includes("image") ? "image" : "file");
    // logical size; an image snapshot with no known size says "image", never 0 B
    const sizeText = (s) =>
      s.size == null && kindOf(s) === "image" ? "image" : humanBytes(s.size);

    // dispatch a browse op, poll until done; resolves to the final result object or null
    async function run(body) {
      message.value = "";
      working.value = true;
      try {
        let r = await browseBackupStorage(props.storageId, body);
        const t0 = Date.now();
        while (r.status === "pending" || r.status === "dispatched") {
          if (stopped) return null;
          if (Date.now() - t0 > MAX_MS) {
            message.value =
              "The host did not answer within 2 minutes. Try again later.";
            return null;
          }
          await new Promise((res) => setTimeout(res, POLL_MS));
          r = await fetchBackupBrowse(r.id, { offset: 0, limit: 1000 });
        }
        if (r.status !== "done") {
          message.value = r.error || `Browse failed (${r.status})`;
          return null;
        }
        // the API answers {snapshots: [...]} or {entries: [...]}, paged (max 1000 per call)
        const key = body.op === "ls" ? "entries" : "snapshots";
        const all = [...(r[key] || [])];
        while (all.length < r.total && !stopped) {
          const page = await fetchBackupBrowse(r.id, {
            offset: all.length,
            limit: 1000,
          });
          if (!(page[key] || []).length) break;
          all.push(...page[key]);
        }
        r = { ...r, [key]: all };
        return r;
      } catch (e) {
        const d = e && e.response && e.response.data;
        message.value =
          e && e.response && e.response.status === 409
            ? "The agent is offline."
            : (d && d.detail) || "Browse request failed.";
        return null;
      } finally {
        working.value = false;
      }
    }

    async function loadSnapshots() {
      if (!host.value) return;
      const r = await run({
        agent_id: host.value.agent_id,
        op: "snapshots",
        snapshot_id: "",
        path: "",
      });
      if (!r) return;
      snapshots.value = r.snapshots || [];
      step.value = 2;
    }

    const toNode = (it) => ({
      label: it.name,
      path: it.path,
      lazy: it.type === "dir",
      icon: it.type === "dir" ? "folder" : "description",
    });

    async function ls(path) {
      const r = await run({
        agent_id: host.value.agent_id,
        op: "ls",
        snapshot_id: snapshot.value.id,
        path,
      });
      if (!r) return null;
      if (r.truncated) truncated.value = true;
      return (r.entries || []).map(toNode);
    }

    async function openSnapshot(row) {
      snapshot.value = row;
      if ((row.tags || []).includes("winimg")) {
        // winimg backups are block images: nothing to list until mounted
        resetWinimg();
        message.value = "";
        step.value = 5;
        return;
      }
      ticked.value = [];
      expanded.value = [];
      truncated.value = false;
      nodes.value = [];
      treeKey.value++;
      const kids = await ls("/");
      if (!kids) return;
      nodes.value = kids;
      step.value = 3;
    }

    async function onLazyLoad({ node, done, fail }) {
      const kids = await ls(node.path);
      if (kids) done(kids);
      else fail();
    }

    const IMAGE_RE = /\.(img|vhdx)$/i;
    const isImagePath = (p) => IMAGE_RE.test(p || "");
    const isImageNode = (n) =>
      kindOf(snapshot.value) === "image" && !n.lazy && isImagePath(n.path);

    // ---- inside a disk image: one session on a Proxmox host answers folder listings
    const SESSION_ENDED = ["expired", "error", "cancelled"];
    const sessionEnded = computed(
      () => !!session.value && SESSION_ENDED.includes(session.value.status),
    );
    const sessionBusy = computed(
      () =>
        !!session.value &&
        ["pending", "dispatched", "mounting"].includes(session.value.status),
    );
    const secondsLeft = computed(() => {
      if (!session.value || session.value.status !== "ready") return 0;
      return Math.max(
        0,
        session.value.seconds_left -
          Math.floor((nowTick.value - sessionAt.value) / 1000),
      );
    });
    const bannerText = computed(() => {
      const s = session.value;
      if (!s) return "";
      if (s.status === "pending" || s.status === "dispatched")
        return "Starting the image session on the Proxmox host…";
      if (s.status === "mounting")
        return "Dumping the image from the repository and mounting it read-only…";
      if (s.status === "ready") {
        const m = Math.floor(secondsLeft.value / 60);
        const sec = String(secondsLeft.value % 60).padStart(2, "0");
        return `Ready — read-only image on ${s.host}. Closes in ${m}:${sec} (idle timeout, extended by every click).`;
      }
      return `Session ${s.status}${s.error ? ": " + s.error : ""}. Click Snapshot and Browse inside to open it again.`;
    });
    const notBrowsable = computed(() =>
      ((session.value && session.value.parts) || []).filter(
        (p) => !p.browsable,
      ),
    );
    const hasNtfs = computed(() =>
      ((session.value && session.value.parts) || []).some(
        (p) => p.fstype === "ntfs" && p.browsable,
      ),
    );

    function stopSessionTimers() {
      if (sessionTimer) clearInterval(sessionTimer);
      if (tickTimer) clearInterval(tickTimer);
      sessionTimer = tickTimer = null;
    }
    function setSession(s) {
      if (s && typeof s === "object") {
        session.value = s;
        sessionAt.value = Date.now();
      }
    }
    function startSessionTimers() {
      stopSessionTimers();
      tickTimer = setInterval(() => (nowTick.value = Date.now()), 1000);
      sessionTimer = setInterval(async () => {
        if (!session.value || stopped) return;
        try {
          if (sessionEnded.value) return;
          // keep the session alive while the dialog is open and the user is picking files
          if (
            session.value.status === "ready" &&
            Date.now() - lastKeepAlive > 5 * 60 * 1000
          ) {
            lastKeepAlive = Date.now();
            setSession(await keepAliveImageSession(session.value.id));
          } else {
            setSession(await fetchImageSession(session.value.id));
          }
        } catch (e) {
          /* the next tick retries */
        }
      }, 3000);
    }

    // one folder level inside the image; waits as long as the session is alive (a first open dumps the image)
    async function ils(path, raw = false) {
      message.value = "";
      working.value = true;
      try {
        let r = await browseBackupStorage(props.storageId, {
          agent_id: host.value.agent_id,
          op: "ils",
          snapshot_id: snapshot.value.id,
          image_path: imagePath.value,
          path,
        });
        if (r.image_session && typeof r.image_session === "object") {
          setSession(r.image_session);
          startSessionTimers();
        }
        while (r.status === "pending" || r.status === "dispatched") {
          if (stopped) return null;
          if (sessionEnded.value) {
            message.value = bannerText.value;
            return null;
          }
          await new Promise((res) => setTimeout(res, POLL_MS));
          r = await fetchBackupBrowse(r.id, { offset: 0, limit: 1000 });
        }
        if (r.status !== "done") {
          message.value = r.error || `Browse failed (${r.status})`;
          return null;
        }
        const all = [...(r.entries || [])];
        while (all.length < r.total && !stopped) {
          const page = await fetchBackupBrowse(r.id, {
            offset: all.length,
            limit: 1000,
          });
          if (!(page.entries || []).length) break;
          all.push(...page.entries);
        }
        if (r.truncated) imgTruncated.value = true;
        if (session.value && session.value.status === "ready")
          lastKeepAlive = Date.now();
        return raw ? all : all.map(toNode);
      } catch (e) {
        const d = e && e.response && e.response.data;
        message.value = (d && d.detail) || "Browse request failed.";
        return null;
      } finally {
        working.value = false;
      }
    }

    // ---- winimg: Mount, then a folder browser on the mounted image
    const wiMounted = ref(false);
    const wiPath = ref("/");
    const wiEntries = ref([]);
    const wiCrumbs = computed(() => {
      const parts = wiPath.value.split("/").filter(Boolean);
      let acc = "";
      return [
        { label: "Root", path: "/" },
        ...parts.map((p) => ({ label: p, path: (acc += "/" + p) })),
      ];
    });
    const wiSelected = ref([]);
    const wiAgent = ref(null);
    const wiAgents = ref([]);
    const wiDest = ref("");
    const wiOverwrite = ref(false);
    const wiConfirm = ref(false);
    const wiAgentOptions = computed(() =>
      wiAgents.value.map((a) => ({
        label: a.hostname || a.agent_id,
        value: a.agent_id,
      })),
    );
    async function loadWiAgents() {
      try {
        wiAgents.value = (await fetchAgents({ detail: false })) || [];
      } catch (e) {
        wiAgents.value = [];
      }
    }
    async function doWinimgRestore() {
      wiConfirm.value = false;
      try {
        await restoreImageFiles({
          backend: props.storageId,
          agent_id: wiAgent.value,
          image_session: session.value.id,
          image_path: imagePath.value,
          paths: [...wiSelected.value],
          target_path: wiDest.value.trim(),
          overwrite: wiOverwrite.value,
        });
        $q.notify({ type: "positive", message: "Restore started" });
        wiSelected.value = [];
      } catch (e) {
        /* interceptor notifies */
      }
    }
    function resetWinimg() {
      wiSelected.value = [];
      stopSessionTimers();
      session.value = null;
      wiMounted.value = false;
      wiPath.value = "/";
      wiEntries.value = [];
      imgTruncated.value = false;
    }
    async function wiOpen(path) {
      const rows = await ils(path, true);
      if (!rows) return false;
      wiPath.value = path;
      wiEntries.value = [...rows].sort(
        (a, b) =>
          (a.type === "dir" ? 0 : 1) - (b.type === "dir" ? 0 : 1) ||
          String(a.name).localeCompare(String(b.name)),
      );
      return true;
    }
    async function mountWinimg() {
      imagePath.value = snapshot.value.id;
      imgTruncated.value = false;
      if (await wiOpen("/")) {
        wiMounted.value = true;
        loadWiAgents();
      } else stopSessionTimers(); // mount failed: the reason is in `message`
    }
    async function unmountWinimg() {
      stopSessionTimers();
      const s = session.value;
      if (s) {
        try {
          await cancelImageSession(s.id);
        } catch (e) {
          /* interceptor notifies */
        }
      }
      resetWinimg();
      message.value = "";
    }
    async function leaveWinimg() {
      if (wiMounted.value) await unmountWinimg();
      message.value = "";
      step.value = 2;
    }

    async function openImage(path) {
      imagePath.value = path;
      session.value = null;
      imgNodes.value = [];
      imgTicked.value = [];
      imgExpanded.value = [];
      imgTruncated.value = false;
      imgTreeKey.value++;
      step.value = 4;
      const kids = await ils("/");
      if (kids) imgNodes.value = kids;
    }
    async function onImgLazyLoad({ node, done, fail }) {
      const kids = await ils(node.path);
      if (kids) done(kids);
      else fail();
    }
    async function cancelSession() {
      if (!session.value) return;
      try {
        setSession(await cancelImageSession(session.value.id));
      } catch (e) {
        /* interceptor notifies */
      }
    }
    function leaveImage() {
      stopSessionTimers();
      message.value = "";
      step.value = 3;
    }
    function restoreFromImage() {
      $q.dialog({
        component: BackupRestoreForm,
        componentProps: {
          backend: props.storageId,
          agentId: host.value.agent_id,
          host: host.value.host,
          clientName: host.value.client_name || "",
          snapshot: snapshot.value,
          kind: "imagefiles",
          paths: [...imgTicked.value],
          imageSession: session.value ? session.value.id : null,
          imagePath: imagePath.value,
          ntfs: hasNtfs.value,
        },
      });
    }

    function restoreSystemState() {
      $q.dialog({
        component: BackupRestoreForm,
        componentProps: {
          backend: props.storageId,
          agentId: host.value.agent_id,
          host: host.value.host,
          clientName: host.value.client_name || "",
          snapshot: snapshot.value,
          kind: "systemstate",
          paths: [],
        },
      });
    }

    function restoreServer() {
      $q.dialog({
        component: BackupRestoreForm,
        componentProps: {
          backend: props.storageId,
          agentId: host.value.agent_id,
          host: host.value.host,
          clientName: host.value.client_name || "",
          snapshot: snapshot.value,
          kind: "server",
          paths: [],
        },
      });
    }

    function restore() {
      $q.dialog({
        component: BackupRestoreForm,
        componentProps: {
          backend: props.storageId,
          agentId: host.value.agent_id,
          host: host.value.host,
          snapshot: snapshot.value,
          kind: kindOf(snapshot.value) === "image" ? "image" : "files",
          paths: [...ticked.value],
        },
      });
    }

    onMounted(async () => {
      hostsLoading.value = true;
      try {
        hosts.value = await fetchBackupStorageHosts(props.storageId);
      } catch (e) {
        try {
          hosts.value = await fetchBackupHosts(
            props.client ? { client: props.client } : {},
          );
          hostsNote.value =
            "Could not load the list of hosts with backups; showing all hosts instead.";
        } catch (e2) {
          hosts.value = [];
        }
      } finally {
        hostsLoading.value = false;
      }
      if (props.agentId) {
        const h = hosts.value.find((x) => x.agent_id === props.agentId);
        if (h) {
          host.value = h;
          loadSnapshots();
        }
      }
    });

    return {
      dialogRef,
      onDialogHide,
      step,
      hosts,
      hostsLoading,
      host,
      hostsNote,
      snapshots,
      snapshot,
      restoreServer,
      restoreSystemState,
      nodes,
      ticked,
      expanded,
      treeKey,
      truncated,
      working,
      message,
      snapCols,
      kindOf,
      humanBytes,
      sizeText,
      loadSnapshots,
      openSnapshot,
      onLazyLoad,
      restore,
      isImageNode,
      isImagePath,
      imagePath,
      session,
      sessionEnded,
      sessionBusy,
      bannerText,
      notBrowsable,
      hasNtfs,
      imgNodes,
      imgTicked,
      imgExpanded,
      imgTreeKey,
      imgTruncated,
      openImage,
      onImgLazyLoad,
      cancelSession,
      leaveImage,
      restoreFromImage,
      wiMounted,
      wiPath,
      wiEntries,
      wiCrumbs,
      wiSelected,
      wiAgent,
      wiAgentOptions,
      wiDest,
      wiOverwrite,
      wiConfirm,
      doWinimgRestore,
      wiOpen,
      mountWinimg,
      unmountWinimg,
      leaveWinimg,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
