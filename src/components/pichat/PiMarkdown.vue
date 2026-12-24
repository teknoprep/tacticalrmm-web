<template>
  <div class="pi-md" v-html="html"></div>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from "vue";
import { renderChatMarkdown } from "@/utils/chatMarkdown";

const props = defineProps({
  source: { type: String, default: "" },
  streaming: Boolean,
});

const html = ref("");
let timer = null;
const THROTTLE_MS = 90;

function render(final) {
  html.value = renderChatMarkdown(props.source, { cache: final });
}

function schedule() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    render(!props.streaming);
  }, THROTTLE_MS);
}

function flush(final) {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  render(final);
}

onMounted(() => render(!props.streaming));

watch(
  () => props.source,
  () => {
    if (props.streaming) schedule();
    else flush(true);
  },
);

watch(
  () => props.streaming,
  (now) => {
    if (!now) flush(true);
  },
);

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
});
</script>
