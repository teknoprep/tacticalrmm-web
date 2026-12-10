<template>
  <div>
    <div class="row items-center q-gutter-sm q-mb-xs">
      <q-btn dense flat icon="refresh" @click="load"
        ><q-tooltip>Refresh</q-tooltip></q-btn
      >
      <q-btn
        dense
        flat
        no-caps
        color="primary"
        icon="add"
        label="Add location"
        @click="edit(null)"
      />
      <q-space />
      <span class="text-caption bk-muted">
        Where backups are stored. A location belongs to one client, or is global
        (superusers only).
      </span>
    </div>
    <div style="overflow-x: auto">
      <q-table
        dense
        flat
        class="bk-rows"
        :rows="filteredRows"
        :columns="columns"
        row-key="id"
        :loading="loading"
        :pagination="{ rowsPerPage: 50 }"
        no-data-label="No backup locations yet — add one, then create a backup job that uses it"
        @row-dblclick="(e, row) => rowDblClickTarget(e) && edit(row)"
      >
        <template v-slot:body-cell-name="props">
          <q-td :props="props">
            <q-icon
              :name="providerIcon(props.row.provider)"
              size="xs"
              class="q-mr-xs"
            />
            <span class="text-weight-medium">{{ props.row.name }}</span>
            <q-badge
              v-if="!props.row.enabled"
              color="grey-7"
              label="disabled"
              class="q-ml-xs"
            />
          </q-td>
        </template>
        <template v-slot:body-cell-client_name="props">
          <q-td :props="props">
            <span v-if="props.row.client_name">{{
              props.row.client_name
            }}</span>
            <span v-else class="bk-muted">global</span>
          </q-td>
        </template>
        <template v-slot:body-cell-display="props">
          <q-td :props="props"
            ><code>{{ props.row.display }}</code></q-td
          >
        </template>
        <template v-slot:body-cell-secret="props">
          <q-td :props="props">
            <q-icon
              :name="props.row.has_secret ? 'lock' : 'lock_open'"
              :color="props.row.has_secret ? 'positive' : 'grey'"
              size="xs"
            >
              <q-tooltip>{{
                props.row.has_secret
                  ? "Credential stored (encrypted)"
                  : "No credential stored"
              }}</q-tooltip>
            </q-icon>
            <span class="q-ml-xs text-caption">{{ props.row.username }}</span>
          </q-td>
        </template>
        <template v-slot:body-cell-bandwidth_kbps="props">
          <q-td :props="props">
            {{
              props.row.bandwidth_kbps
                ? `${props.row.bandwidth_kbps} KiB/s`
                : "unlimited"
            }}
          </q-td>
        </template>
        <template v-slot:body-cell-actions="props">
          <q-td :props="props" class="bk-actions">
            <q-btn
              dense
              flat
              size="sm"
              icon="mdi-folder-search-outline"
              @click="browse(props.row)"
              ><q-tooltip>Browse backups</q-tooltip></q-btn
            >
            <q-btn dense flat size="sm" icon="edit" @click="edit(props.row)"
              ><q-tooltip>Edit</q-tooltip></q-btn
            >
            <q-btn
              dense
              flat
              size="sm"
              icon="delete"
              color="negative"
              @click="remove(props.row)"
            >
              <q-tooltip>Delete</q-tooltip>
            </q-btn>
          </q-td>
        </template>
      </q-table>
    </div>
  </div>
</template>

<script>
import { fetchBackupStorage, deleteBackupStorage } from "@/api/backup";
import {
  providerIcon,
  rowDblClickTarget,
} from "@/components/backup/backupFormat";
import BackupLocationForm from "@/components/backup/BackupLocationForm.vue";
import BackupBrowseDialog from "@/components/backup/BackupBrowseDialog.vue";

export default {
  name: "BackupLocations",
  props: {
    client: { type: [String, Number], default: null },
    search: { type: String, default: "" },
  },
  emits: ["changed"],
  data() {
    return {
      loading: false,
      rows: [],
      columns: [
        {
          name: "name",
          label: "Name",
          field: "name",
          align: "left",
          sortable: true,
        },
        {
          name: "provider_display",
          label: "Type",
          field: "provider_display",
          align: "left",
          sortable: true,
        },
        {
          name: "client_name",
          label: "Client",
          field: "client_name",
          align: "left",
          sortable: true,
        },
        { name: "display", label: "Where", field: "display", align: "left" },
        { name: "secret", label: "Login", field: "username", align: "left" },
        {
          name: "bandwidth_kbps",
          label: "Upload limit",
          field: "bandwidth_kbps",
          align: "left",
        },
        {
          name: "jobs",
          label: "Jobs",
          field: "jobs",
          align: "left",
          sortable: true,
        },
        {
          name: "actions",
          label: "",
          field: "id",
          align: "right",
          style: "width: 120px; min-width: 120px",
          headerStyle: "width: 120px; min-width: 120px",
        },
      ],
    };
  },
  computed: {
    filteredRows() {
      const q = (this.search || "").trim().toLowerCase();
      if (!q) return this.rows;
      return this.rows.filter((r) =>
        [r.name, r.provider_display, r.client_name, r.display, r.username]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q)),
      );
    },
  },
  watch: {
    client() {
      this.load();
    },
  },
  mounted() {
    this.load();
  },
  methods: {
    rowDblClickTarget,
    providerIcon,
    async load() {
      this.loading = true;
      try {
        this.rows = await fetchBackupStorage(
          this.client ? { client: this.client } : {},
        );
      } catch (e) {
        this.rows = [];
      } finally {
        this.loading = false;
      }
    },
    browse(row) {
      this.$q.dialog({
        component: BackupBrowseDialog,
        componentProps: {
          storageId: row.id,
          storageName: row.name,
          client: row.client,
        },
      });
    },
    edit(row) {
      this.$q
        .dialog({
          component: BackupLocationForm,
          componentProps: {
            location: row,
            defaultClient: this.client ? Number(this.client) : null,
          },
        })
        .onOk(() => {
          this.load();
          this.$emit("changed");
        });
    },
    remove(row) {
      this.$q
        .dialog({
          title: `Delete ${row.name}?`,
          message:
            "Only the location record is deleted, never the backups stored there. " +
            "It is refused while a job uses it or hosts have repositories on it.",
          cancel: true,
          ok: { label: "Delete", color: "negative", flat: true },
        })
        .onOk(async () => {
          try {
            await deleteBackupStorage(row.id);
            this.$q.notify({
              type: "positive",
              message: `${row.name} deleted`,
            });
            this.load();
            this.$emit("changed");
          } catch (e) {
            /* interceptor notifies */
          }
        });
    },
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
