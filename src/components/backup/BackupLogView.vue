<template>
  <div class="column no-wrap bk-logview">
    <div class="row items-center q-gutter-xs q-mb-xs">
      <q-btn
        dense
        flat
        no-caps
        size="sm"
        icon="content_copy"
        label="Copy"
        :disable="!text"
        @click="copy"
      />
      <q-btn
        dense
        flat
        no-caps
        size="sm"
        icon="download"
        label="Download"
        :disable="!text"
        @click="download"
      />
      <q-btn
        dense
        flat
        no-caps
        size="sm"
        icon="wrap_text"
        label="Wrap lines"
        :color="wrap ? 'primary' : undefined"
        :aria-pressed="wrap"
        @click="wrap = !wrap"
      />
    </div>
    <pre
      class="q-ma-none bk-logbody"
      :style="{ whiteSpace: wrap ? 'pre-wrap' : 'pre' }"
      >{{ text || empty }}</pre
    >
  </div>
</template>

<script>
import { ref } from "vue";
import { useQuasar, copyToClipboard } from "quasar";

export default {
  name: "BackupLogView",
  props: {
    text: { type: String, default: "" },
    empty: { type: String, default: "" },
    filename: { type: String, default: "backup" },
  },
  setup(props) {
    const $q = useQuasar();
    const wrap = ref(false);
    async function copy() {
      try {
        await copyToClipboard(props.text);
        $q.notify({ type: "positive", message: "Copied", timeout: 1000 });
      } catch (e) {
        $q.notify({ type: "negative", message: "Copy failed" });
      }
    }
    function download() {
      const blob = new Blob([props.text], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${props.filename}.log`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return { wrap, copy, download };
  },
};
</script>

<style lang="sass">
.bk-logview
  min-height: 0
.bk-logbody
  font-family: monospace
  font-size: 12px
  overflow: auto
  max-height: calc(85vh - 150px)
  user-select: text
</style>
