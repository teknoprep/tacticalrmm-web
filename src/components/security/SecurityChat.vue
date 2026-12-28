<template>
  <div class="q-pa-sm">
    <q-banner v-if="!hasContext" dense class="sec-banner q-mb-sm">
      Pick a client above, then ask the AI to scan it.
    </q-banner>

    <div ref="chat" class="q-mb-sm" style="max-height: 55vh; overflow-y: auto">
      <div
        v-for="(m, i) in renderedMessages"
        :key="m._key || i"
        class="row q-mb-sm"
        :class="m._historyToggle ? 'justify-center' : m.role === 'user' ? 'justify-end' : 'justify-start'"
      >
        <q-card v-if="m._historyToggle" class="sec-card sec-bubble" flat bordered>
          <q-card-section class="q-py-xs q-px-sm row items-center no-wrap q-gutter-sm">
            <q-icon name="history" class="sec-muted" size="sm" />
            <span class="text-caption sec-muted">{{ historySummary }}</span>
            <q-btn
              flat
              dense
              size="sm"
              no-caps
              color="primary"
              :icon="historyExpanded ? 'expand_less' : 'expand_more'"
              :label="historyLabel"
              @click="historyExpanded = !historyExpanded"
            />
          </q-card-section>
        </q-card>
        <q-card v-else class="sec-card" flat bordered :class="m.role === 'user' ? 'sec-bubble-user' : 'sec-bubble'" style="max-width: 85%">
          <q-card-section class="q-py-xs q-px-sm">
            <div v-if="m.meta" class="text-caption sec-muted">{{ m.meta }}</div>
            <template v-if="m.pending">
              <div class="row items-center q-gutter-xs">
                <q-spinner size="16px" color="primary" />
                <span class="text-caption">{{ collapsedSummary(m) }}</span>
              </div>
              <pre v-if="m.progress && m.progress.length" class="sec-pre text-caption q-pa-sm rounded-borders q-mt-xs" style="white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; font-family: inherit; color: inherit">{{ m.progress.join("\n") }}</pre>
              <template v-if="m.details">
                <q-btn
              flat
              dense
              size="sm"
              no-caps
              color="primary"
              :icon="m.expanded ? 'expand_less' : 'expand_more'"
              :label="m.expanded ? 'Collapse' : expandLabel(m)"
              @click="m.expanded = !m.expanded"
            />
                <div v-if="m.expanded">
                  <div class="text-caption sec-muted">{{ m.detailsLabel }}</div>
                  <pre style="white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; font-family: inherit">{{ m.details }}</pre>
                </div>
              </template>
            </template>
            <template v-else-if="isLargeMessage(m)">
              <div v-if="!m.expanded" class="text-body2">{{ collapsedSummary(m) }}</div>
              <template v-else>
                <pre style="white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; font-family: inherit">{{ m.text }}</pre>
                <div v-if="m.details">
                  <div class="text-caption sec-muted">{{ m.detailsLabel }}</div>
                  <pre style="white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; font-family: inherit">{{ m.details }}</pre>
                </div>
              </template>
              <q-btn
              flat
              dense
              size="sm"
              no-caps
              color="primary"
              :icon="m.expanded ? 'expand_less' : 'expand_more'"
              :label="m.expanded ? 'Collapse' : expandLabel(m)"
              @click="m.expanded = !m.expanded"
            />
            </template>
            <pre v-else style="white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; font-family: inherit">{{ m.text }}</pre>
          </q-card-section>
        </q-card>
      </div>
      <div v-if="!messages.length" class="text-caption sec-dim">
        Describe what to scan in plain words, then ask follow-up questions about the result.
      </div>
    </div>

    <div class="row items-end q-gutter-sm no-wrap">
      <q-input
        v-model="input"
        class="col"
        type="textarea"
        autogrow
        dense
        outlined
        :disable="!hasContext"
        placeholder='Ask: "scan 172.22.0.12 for vulnerabilities" or "what should I fix first?"'
        @keydown.enter.exact.prevent="send"
      />
      <q-btn color="primary" no-caps icon="send" label="Send" :loading="busy" :disable="!hasContext" @click="send" />
    </div>

    <q-dialog v-model="decisionOpen" persistent>
      <q-card class="sec-card" style="min-width: 380px; max-width: 560px">
        <q-card-section class="row items-center q-pb-none">
          <q-icon name="help_outline" color="primary" size="sm" class="q-mr-sm" />
          <div class="text-subtitle1">AI needs an answer to continue</div>
        </q-card-section>
        <q-card-section class="q-pt-sm">
          <div class="q-mb-sm" style="white-space: pre-wrap">{{ decisionQuestion }}</div>
          <div v-if="decisionChoices.length" class="q-mb-sm">
            <q-btn
              v-for="c in decisionChoices"
              :key="c"
              outline
              no-caps
              size="sm"
              color="primary"
              class="q-mr-xs q-mb-xs"
              :label="c"
              @click="pickChoice(c)"
            />
          </div>
          <q-input
            v-model="decisionAnswer"
            type="textarea"
            autogrow
            dense
            outlined
            label="Your answer"
            @keydown.enter.exact.prevent="submitDecision"
          />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat no-caps label="Cancel" @click="cancelDecision" />
          <q-btn color="primary" no-caps label="Answer & continue" :disable="!decisionAnswer.trim()" @click="submitDecision" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </div>
</template>

<script>
import { chatScan, fetchChatRun, chatAnswer } from "@/api/security";

const COLLAPSE_LINES = 15;
const COLLAPSE_CHARS = 1200;
const TARGET_PREVIEW = 6;

export default {
  name: "SecurityChat",
  props: {
    client: { type: [String, Number], default: null },
    site: { type: [String, Number], default: null },
  },
  computed: {
    hasContext() {
      return !!(this.site || this.client);
    },
    olderMessages() {
      return this.messages.length > 4 ? this.messages.slice(0, -2) : [];
    },
    latestMessages() {
      return this.messages.length > 4 ? this.messages.slice(-2) : this.messages;
    },
    hasFoldedHistory() {
      return this.olderMessages.length > 0;
    },
    historySummary() {
      let lines = 0;
      let chars = 0;
      for (const m of this.olderMessages) {
        const t = String(m.text || "");
        lines += t.split("\n").length;
        chars += t.length;
      }
      return `Earlier history — ${this.olderMessages.length} messages · ${lines} lines · ${chars.toLocaleString()} characters`;
    },
    historyLabel() {
      return this.historyExpanded ? "Hide history" : "Show history";
    },
    renderedMessages() {
      if (!this.hasFoldedHistory) return this.messages;
      return [
        { _key: "__history_toggle__", _historyToggle: true },
        ...(this.historyExpanded ? this.olderMessages : []),
        ...this.latestMessages,
      ];
    },
  },
  data() {
    return {
      input: "",
      busy: false,
      messages: [],
      historyExpanded: false,
      msgSeq: 0,
      lastRunId: null,
      pollTimer: null,
      pollCount: 0,
      decisionOpen: false,
      decisionQuestion: "",
      decisionChoices: [],
      decisionAnswer: "",
      decisionContext: null,
    };
  },
  watch: {
    site() {
      this.resetChat();
    },
    client() {
      this.resetChat();
    },
  },
  beforeUnmount() {
    this.stopPoll();
  },
  methods: {
    stopPoll() {
      if (this.pollTimer) clearTimeout(this.pollTimer);
      this.pollTimer = null;
    },
    resetChat() {
      this.stopPoll();
      this.messages = [];
      this.historyExpanded = false;
      this.lastRunId = null;
      this.busy = false;
      this.decisionOpen = false;
      this.decisionAnswer = "";
      this.decisionContext = null;
    },
    lineCount(text) {
      return String(text || "").split("\n").length;
    },
    isLongText(text) {
      return this.lineCount(text) > COLLAPSE_LINES || String(text || "").length > COLLAPSE_CHARS;
    },
    isLargeMessage(m) {
      if (m.pending) return !!m.details;
      return this.isLongText(m.text) || !!m.details;
    },
    targetSummary(targets) {
      if (targets.length <= TARGET_PREVIEW) return targets.join(", ");
      return `${targets.length} targets (${targets.slice(0, 4).join(", ")}, …)`;
    },
    targetListText(targets) {
      return targets.join(", ");
    },
    collapsedSummary(m) {
      if (m.summary) return m.summary;
      if (!this.isLongText(m.text)) return m.text;
      return `${this.lineCount(m.text)} lines · ${String(m.text || "").length.toLocaleString()} characters`;
    },
    expandLabel(m) {
      if (m.details && !this.isLongText(m.text)) {
        return `Show target list${m.detailsCount ? ` (${m.detailsCount})` : ""}`;
      }
      return `Show full text (${this.lineCount(m.text)} lines)`;
    },
    push(m) {
      m._key = m._key || ++this.msgSeq;
      if (m.expanded === undefined) m.expanded = false;
      this.messages.push(m);
      this.$nextTick(() => {
        const el = this.$refs.chat;
        if (el) el.scrollTop = el.scrollHeight;
      });
      return this.messages[this.messages.length - 1];
    },
    isQuestion(msg) {
      return /[?]$/.test(msg) || /^(what|why|how|which|should|explain|tell me|list|any|are there)/i.test(msg);
    },
    async send() {
      const msg = (this.input || "").trim();
      if (!msg || !this.hasContext || this.busy) return;
      this.input = "";
      this.historyExpanded = false;
      this.push({ role: "user", text: msg });
      this.busy = true;
      try {
        if (this.lastRunId && this.isQuestion(msg)) {
          const r = await chatAnswer(this.lastRunId, msg);
          this.push({ role: "assistant", text: r.answer, meta: r.ai_status === "ai" ? "AI" : "scan data" });
        } else {
          const r = await chatScan(this.site, msg, this.client);
          this.handleResult(r, msg);
        }
      } catch (e) {
        this.push({ role: "assistant", text: (e && e.message) || "The request failed" });
      } finally {
        this.busy = false;
      }
    },
    handleResult(r, baseMessage) {
      if (!r) return;
      if (r.type === "question") {
        // The AI needs a decision before it can scan: open the answer dialog.
        this.decisionQuestion = r.question || "Which target should I scan?";
        this.decisionChoices = r.choices || [];
        this.decisionAnswer = "";
        this.decisionContext = {
          message: r.message || baseMessage,
          site_id: r.site_id || this.site,
          client_id: r.client_id || this.client,
        };
        this.decisionOpen = true;
        this.push({ role: "assistant", text: this.decisionQuestion, meta: "AI needs an answer" });
        return;
      }
      if (r.type === "answer") {
        if (r.run_id) this.lastRunId = r.run_id;
        this.push({ role: "assistant", text: r.answer, meta: r.ai_status === "ai" ? "AI" : "scan data" });
        return;
      }
      this.lastRunId = r.run_id;
      const targets = Array.isArray(r.targets) ? r.targets : [];
      const compact = this.targetSummary(targets);
      const details = targets.length > TARGET_PREVIEW ? this.targetListText(targets) : "";
      const m = this.push({
        role: "assistant",
        pending: true,
        text: `Queued ${r.name}${r.site_name ? " (" + r.site_name + ")" : ""}: ${r.profile} on ${compact}. Running...`,
        meta: r.site_name || "",
        info: `${r.name} · ${r.profile} · ${compact}`,
        details: details,
        detailsLabel: details ? "Targets" : "",
        detailsCount: details ? targets.length : 0,
        expanded: false,
        progress: [],
      });
      this.pollCount = 0;
      this.poll(r.run_id, m);
    },
    pickChoice(c) {
      this.decisionAnswer = c;
      this.submitDecision();
    },
    cancelDecision() {
      this.decisionOpen = false;
      this.decisionAnswer = "";
      this.decisionContext = null;
    },
    async submitDecision() {
      const ans = (this.decisionAnswer || "").trim();
      const ctx = this.decisionContext;
      if (!ans || !ctx || this.busy) return;
      this.decisionOpen = false;
      this.decisionAnswer = "";
      this.historyExpanded = false;
      this.push({ role: "user", text: ans });
      this.busy = true;
      try {
        const combined = `${ctx.message}\nAnswer: ${ans}`;
        const r = await chatScan(ctx.site_id, combined, ctx.client_id);
        this.handleResult(r, combined);
      } catch (e) {
        this.push({ role: "assistant", text: (e && e.message) || "The request failed" });
      } finally {
        this.busy = false;
      }
    },
    poll(runId, m) {
      this.stopPoll();
      this.pollTimer = setTimeout(async () => {
        this.pollCount += 1;
        try {
          const d = await fetchChatRun(runId);
          const run = d.run || {};
          if (run.status === "queued" || run.status === "running") {
            m.progress = Array.isArray(run.progress) ? run.progress : [];
            if (run.status === "running") {
              m.text = "Scan running (engine nmap/scripts)...";
              m.meta = m.info;
            } else {
              m.text = `Queued ${m.info}. Running...`;
            }
            if (this.pollCount < 200) return this.poll(runId, m);
            m.pending = false;
            m.progress = [];
            m.text = "Still running - check the History tab later.";
            return;
          }
          m.pending = false;
          m.progress = [];
          if (d.report) {
            const ai = d.report.ai_status;
            const body = d.report.body_text || "(empty report)";
            m.text = body;
            m.meta = `${m.info} · ${
              ai === "ai" ? "AI summary" : ai === "ai_failed" ? "AI unavailable - data summary" : "data summary"
            }`;
            const counts = d.report.counts || {};
            if (this.isLongText(body)) {
              m.expanded = false;
              m.summary = `Report ready — ${counts.total || 0} findings (${counts.critical || 0}C/${counts.high || 0}H/${counts.medium || 0}M/${counts.low || 0}L/${counts.info || 0}I) · ${this.lineCount(body)} lines`;
            }
          } else {
            m.text = run.error || `Scan ${run.status || "finished"} without a report.`;
            m.meta = m.info;
          }
          this.push({ role: "assistant", text: "Ask a follow-up, e.g. what should I fix first?" });
        } catch (e) {
          m.pending = false;
          m.text = (e && e.message) || "The request failed";
        }
      }, 3000);
    },
  },
};
</script>
