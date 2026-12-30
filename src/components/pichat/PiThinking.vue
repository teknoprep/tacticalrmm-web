<template>
  <div class="pi-thinking" :class="{ 'pi-thinking--live': active }">
    <span class="pi-thinking-mark" aria-hidden="true"></span>
    <span class="pi-thinking-label">{{ label }}</span>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { formatDuration } from "@/utils/transcriptGroups";

// "Thought for Ns" only. The model's raw reasoning text is never rendered here.
const props = defineProps({
  seconds: { type: Number, default: null },
  active: Boolean,
  startedAt: { type: Number, default: 0 },
  now: { type: Number, default: 0 },
});

const label = computed(() => {
  if (props.active) {
    const elapsed = props.startedAt ? Math.max(0, props.now - props.startedAt) : 0;
    return props.startedAt ? `Thinking for ${formatDuration(elapsed) || "0s"}` : "Thinking\u2026";
  }
  if (props.seconds == null) return "Thought";
  return `Thought for ${formatDuration(Math.max(1, props.seconds) * 1000)}`;
});
</script>

<style scoped>
.pi-thinking {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--t3);
  font-size: 12.5px;
  line-height: 1.4;
  min-width: 0;
}
.pi-thinking-mark {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--l4);
  flex: none;
}
.pi-thinking--live .pi-thinking-mark {
  background: var(--accent);
  animation: pi-think-pulse 1.2s ease-in-out infinite;
}
.pi-thinking--live {
  color: var(--t2);
}
@keyframes pi-think-pulse {
  0%,
  100% {
    opacity: 0.35;
    transform: scale(0.85);
  }
  50% {
    opacity: 1;
    transform: scale(1);
  }
}
</style>
