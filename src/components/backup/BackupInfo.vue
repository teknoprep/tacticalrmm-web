<template>
  <span
    class="bk-info"
    role="button"
    tabindex="0"
    :aria-label="ariaText"
    :aria-expanded="open ? 'true' : 'false'"
    @pointerdown="onPointerDown"
    @pointerenter="onEnter"
    @pointerleave="onLeave"
    @click.stop.prevent="onClick"
    @keydown.enter.stop.prevent="toggle"
    @keydown.space.stop.prevent="toggle"
    @keydown.esc.stop="close"
    @focus="open = true"
    @blur="close"
    @mousedown.stop
  >
    <q-icon name="info_outline" size="16px" class="bk-muted" />
    <q-menu
      v-model="open"
      no-focus
      no-refocus
      anchor="bottom middle"
      self="top middle"
      class="bk-info-pop"
      @click.stop
    >
      <div class="bk-info-body">
        <div v-if="title" class="text-weight-medium q-mb-xs">{{ title }}</div>
        <!-- text comes from the constants in backupFormat.js, never from user input -->
        <div v-html="text"></div>
      </div>
    </q-menu>
  </span>
</template>

<script>
import { ref, computed } from "vue";

export default {
  name: "BackupInfo",
  props: {
    text: { type: String, required: true },
    title: { type: String, default: "" },
  },
  setup(props) {
    const open = ref(false);
    let pointer = "mouse";
    const ariaText = computed(() => {
      const plain = props.text.replace(/<[^>]*>/g, "");
      return `${props.title ? props.title + ": " : "Explain: "}${plain}`;
    });
    function onPointerDown(e) {
      pointer = e.pointerType || "mouse";
    }
    function onEnter(e) {
      if (e.pointerType === "mouse") open.value = true;
    }
    function onLeave(e) {
      if (e.pointerType === "mouse") open.value = false;
    }
    function onClick() {
      // mouse: hover already opened it, a click keeps it; touch: a tap toggles
      open.value = pointer === "mouse" ? true : !open.value;
    }
    function toggle() {
      open.value = !open.value;
    }
    function close() {
      open.value = false;
    }
    return {
      open,
      ariaText,
      onPointerDown,
      onEnter,
      onLeave,
      onClick,
      toggle,
      close,
    };
  },
};
</script>

<style lang="sass">
.bk-info
  display: inline-flex
  vertical-align: middle
  margin-left: 4px
  cursor: help
  border-radius: 50%
  outline: none
  &:focus-visible
    box-shadow: 0 0 0 2px var(--q-primary)
.bk-info-pop
  max-width: 380px
  font-size: 0.8125rem
  line-height: 1.4
  font-weight: 400
  white-space: normal
.bk-info-body
  padding: 8px 12px
  white-space: normal
  ul
    margin: 4px 0 0
    padding-left: 18px
</style>
