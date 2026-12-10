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
            <q-td :props="props">{{ humanBytes(props.row.size) }}</q-td>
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
        <div v-if="kindOf(snapshot) === 'image'" class="q-mt-sm">
          Disk image snapshot: the whole image is restored to a file.
        </div>
        <q-tree
          v-else
          :key="treeKey"
          v-model:ticked="ticked"
          v-model:expanded="expanded"
          :nodes="nodes"
          node-key="path"
          tick-strategy="strict"
          @lazy-load="onLazyLoad"
        />
      </q-card-section>
      <q-card-actions v-if="step === 3" align="right">
        <q-btn
          no-caps
          color="primary"
          label="Restore selected"
          :disable="kindOf(snapshot) !== 'image' && !ticked.length"
          @click="restore"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, onMounted, onBeforeUnmount } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import {
  browseBackupStorage,
  fetchBackupBrowse,
  fetchBackupHosts,
  fetchBackupStorageHosts,
} from "@/api/backup";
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
    onBeforeUnmount(() => (stopped = true));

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
    ];
    const kindOf = (s) => ((s.tags || []).includes("image") ? "image" : "file");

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
      ticked.value = [];
      expanded.value = [];
      truncated.value = false;
      nodes.value = [];
      treeKey.value++;
      if (kindOf(row) !== "image") {
        const kids = await ls("/");
        if (!kids) return;
        nodes.value = kids;
      }
      step.value = 3;
    }

    async function onLazyLoad({ node, done, fail }) {
      const kids = await ls(node.path);
      if (kids) done(kids);
      else fail();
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
      loadSnapshots,
      openSnapshot,
      onLazyLoad,
      restore,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
