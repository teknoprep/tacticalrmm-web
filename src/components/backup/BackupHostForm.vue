<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 640px; max-width: 90vw">
      <q-bar>
        Backup jobs for {{ host.host }}
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-card-section class="q-pb-none text-caption bk-muted">
        {{ host.client_name }} / {{ host.site_name }} · {{ host.os }} ·
        {{ host.monitoring_type }}. A job's settings (paths, schedule, location,
        retention) are edited on the Backup Jobs tab; here you choose which jobs
        this host is in.
      </q-card-section>
      <q-card-section>
        <q-inner-loading :showing="loading" />
        <div v-if="!loading && !jobs.length" class="bk-muted">
          No backup jobs apply to this client yet. Create one on the Backup Jobs
          tab.
        </div>
        <q-list dense separator>
          <q-item v-for="j in jobs" :key="j.id" tag="label" :disable="!osOk(j)">
            <q-item-section side>
              <q-checkbox v-model="chosen" :val="j.id" :disable="!osOk(j)" />
            </q-item-section>
            <q-item-section side>
              <q-btn
                dense
                flat
                no-caps
                size="sm"
                icon="tune"
                label="Customize"
                :disable="!canCustomize(j)"
                @click.prevent.stop="customize(j)"
              >
                <q-tooltip>
                  {{
                    canCustomize(j)
                      ? "Change this job for this host only"
                      : "Tick the job for this host first"
                  }}
                </q-tooltip>
              </q-btn>
            </q-item-section>
            <q-item-section>
              <q-item-label>
                {{ j.name }}
                <q-badge
                  v-if="!j.enabled"
                  color="grey-7"
                  label="disabled"
                  class="q-ml-xs"
                />
              </q-item-label>
              <q-item-label caption>
                {{ j.client ? j.client_name : "All clients"
                }}{{ j.site_name ? ` / ${j.site_name}` : "" }} ·
                {{ scheduleText(j) }} {{ j.timezone }} →
                {{ j.backend_name || "no location" }}
              </q-item-label>
              <q-item-label caption>
                {{
                  (host.os === "windows" ? j.windows_paths : j.paths).join(
                    ", ",
                  ) || "no paths for this OS"
                }}
              </q-item-label>
              <q-item-label v-if="!osOk(j)" caption class="text-negative">
                {{ j.os_target }} only — cannot cover this {{ host.os }} host
              </q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn dense flat label="Cancel" v-close-popup />
        <q-btn
          dense
          flat
          label="Save"
          color="primary"
          :loading="saving"
          @click="save"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script>
import { ref, onMounted } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import { fetchBackupPolicies, saveBackupHostJobs } from "@/api/backup";
import { scheduleText } from "@/components/backup/backupFormat";
import BackupHostJobOverride from "@/components/backup/BackupHostJobOverride.vue";

export default {
  name: "BackupHostForm",
  props: { host: { type: Object, required: true } },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();
    const $q = useQuasar();
    const jobs = ref([]);
    const chosen = ref(props.host.jobs.map((j) => j.id));
    const loading = ref(true);
    const saving = ref(false);

    function inScope(j) {
      if (j.client && j.client !== props.host.client) return false;
      if (j.site && j.site !== props.host.site) return false;
      return true;
    }
    function osOk(j) {
      return j.os_target === "any" || j.os_target === props.host.os;
    }

    function canCustomize(j) {
      // ticked here, or already saved; the override saves through its own endpoint
      return (
        osOk(j) &&
        inScope(j) &&
        (chosen.value.includes(j.id) ||
          props.host.jobs.some((x) => x.id === j.id))
      );
    }
    function customize(j) {
      $q.dialog({
        component: BackupHostJobOverride,
        componentProps: {
          job: { id: j.id, name: j.name },
          host: {
            agent_id: props.host.agent_id,
            host: props.host.host,
            os: props.host.os,
          },
          saved: props.host.jobs.some((x) => x.id === j.id),
        },
      });
    }

    onMounted(async () => {
      try {
        const all = await fetchBackupPolicies({ site: props.host.site });
        jobs.value = all.filter(inScope);
      } finally {
        loading.value = false;
      }
    });

    async function save() {
      saving.value = true;
      try {
        const r = await saveBackupHostJobs(props.host.agent_id, chosen.value);
        $q.notify({
          type: "positive",
          message: r.changed.length
            ? `Updated: ${r.changed.join(", ")}`
            : "No change",
        });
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
      jobs,
      chosen,
      loading,
      saving,
      save,
      osOk,
      canCustomize,
      customize,
      scheduleText,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
