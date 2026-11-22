<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 620px; max-width: 90vw">
      <q-bar>
        {{ rule ? `Edit email report — ${rule.name}` : "Add email report" }}
        <q-space />
        <q-btn dense flat icon="close" v-close-popup />
      </q-bar>
      <q-form @submit="submit">
        <q-card-section class="bk-form">
          <q-input
            outlined
            stack-label
            dense
            v-model="state.name"
            label="Name"
            hide-bottom-space
            :rules="[req]"
          />
          <q-select
            outlined
            stack-label
            dense
            v-model="state.client"
            :options="clientOptions"
            emit-value
            map-options
            label="Client"
            hint="Which hosts the report covers. All clients = the MSP overview (superusers only)."
          />
          <q-input
            outlined
            stack-label
            dense
            autogrow
            type="textarea"
            v-model="recipientsText"
            label="Recipients"
            placeholder="one address per line"
            hide-bottom-space
            :rules="[req]"
            hint="Sent through the RMM's SMTP settings (Settings → Global Settings → Email Alerts)."
          />

          <q-toggle
            dense
            class="self-start"
            v-model="state.failures"
            label="Email at once when a backup fails"
          />
          <q-toggle
            dense
            class="self-start"
            v-model="state.digest"
            label="Scheduled report (health, problems, CSV attached)"
          />
          <template v-if="state.digest">
            <div class="row q-col-gutter-x-sm items-start">
              <q-input
                class="col-3"
                outlined
                stack-label
                dense
                v-model="state.digest_time"
                label="At (HH:MM)"
                mask="##:##"
                hide-bottom-space
                :rules="[
                  (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) || 'HH:MM, 24h',
                ]"
              />
              <q-select
                class="col-9"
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
            </div>
            <div class="bk-days">
              <q-checkbox
                v-for="(d, i) in DAYS"
                :key="d"
                dense
                :label="d"
                :model-value="state.digest_days.includes(i)"
                @update:model-value="(v) => toggleDay(i, v)"
              />
            </div>
            <q-toggle
              dense
              class="self-start"
              v-model="state.only_problems"
              label="Only send when something needs attention"
            />
          </template>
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
import { ref, computed, onMounted } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import { saveBackupNotify } from "@/api/backup";
import { fetchClients } from "@/api/clients";
import { DAYS } from "@/components/backup/backupFormat";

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
  name: "BackupNotifyForm",
  props: {
    rule: { type: Object, default: null },
    defaultClient: { type: Number, default: null },
  },
  emits: [...useDialogPluginComponent.emits],
  setup(props) {
    const { dialogRef, onDialogHide, onDialogOK } = useDialogPluginComponent();
    const $q = useQuasar();
    const r = props.rule || {};
    const state = ref({
      id: r.id,
      name: r.name || "",
      client: r.id ? r.client : props.defaultClient,
      digest: r.digest === undefined ? true : r.digest,
      digest_time: r.digest_time || "07:00",
      digest_days: r.digest_days ? [...r.digest_days] : [0, 1, 2, 3, 4],
      timezone:
        r.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      only_problems: !!r.only_problems,
      failures: r.failures === undefined ? true : r.failures,
      enabled: r.enabled === undefined ? true : r.enabled,
    });
    const recipientsText = ref((r.recipients || []).join("\n"));
    const clients = ref([]);
    const saving = ref(false);
    const tzAll = allTimezones();
    const tzFiltered = ref(tzAll);

    const clientOptions = computed(() => [
      { label: "All clients (MSP overview)", value: null },
      ...clients.value.map((c) => ({ label: c.name, value: c.id })),
    ]);

    onMounted(async () => {
      clients.value = (await fetchClients()) || [];
    });

    function filterTz(val, update) {
      update(() => {
        const q = val.toLowerCase();
        tzFiltered.value = q
          ? tzAll.filter((z) => z.toLowerCase().includes(q))
          : tzAll;
      });
    }

    function toggleDay(i, on) {
      const s = new Set(state.value.digest_days);
      if (on) s.add(i);
      else s.delete(i);
      state.value.digest_days = [...s].sort();
    }

    const req = (v) =>
      (v !== null && v !== undefined && String(v).trim().length > 0) ||
      "*Required";

    async function submit() {
      saving.value = true;
      const payload = {
        ...state.value,
        recipients: recipientsText.value
          .split(/[\s,;]+/)
          .map((x) => x.trim())
          .filter(Boolean),
      };
      try {
        await saveBackupNotify(payload);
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
      recipientsText,
      clientOptions,
      tzFiltered,
      filterTz,
      toggleDay,
      saving,
      submit,
      req,
      DAYS,
    };
  },
};
</script>

<style lang="sass" src="./backupForm.sass"></style>
