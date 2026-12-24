// Turns PiChat's flat `messages` list into the rows the transcript shows: user bubbles,
// assistant text, "Thought for Ns" rows, one work run per stretch of tool calls, cost
// footers and system notes.
//
// The input shapes are what PiChat.vue already keeps:
//   { role: "user", text, files?, via?, steered?, queued?, queuedReply? }
//   { role: "assistant", text, tools: [{ id, name, label, detail, args, result, done, isError,
//     startedAt?, endedAt? }], done, startedAt?, endedAt?, thinkingMs?, thinkingActive?,
//     thinkingStartAt?, hasThinking? }
//   { role: "system", text, cost?: true, runCost?: {...}, ms?: number }
//
// Pure and synchronous so the grouping rules are unit-testable without a DOM.

/** 73_000 -> "1m 13s"; 8_400 -> "8s". Empty string for a non-positive / unknown value. */
export function formatDuration(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "";
  const s = Math.round(n / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

/** Step timing: sub-10s keeps a decimal ("1.4s"), longer uses formatDuration. */
export function formatStepTime(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "";
  const secs = n / 1000;
  if (secs < 10) return `${secs.toFixed(1)}s`;
  return formatDuration(n);
}

// Notes that must stay visible even when the run around them is folded: a denial, a
// refusal, a warning or a stop is something the technician has to act on.
const IMPORTANT_NOTE =
  /\b(denied|refused|blocked|could not decide|overruled|failed|error|warning|paused|stopped|not permitted|rejected|cancell?ed|timed out)\b/i;

export function isImportantNote(text) {
  return IMPORTANT_NOTE.test(String(text || ""));
}

// Long notes collapse behind their first line: explicit bridge flag first, then a
// fallback for older/other emitters (any multi-line non-warning system note). Warnings,
// failures and stops stay open even if they span lines.
function noteCollapsible(text, msg, important) {
  if (msg && msg.collapsible) return true;
  if (important) return false;
  const lines = String(text || "").split(/\r?\n/);
  return lines.length >= 3 && lines.slice(1).some((l) => l.trim().length);
}

/** How many steps a running work run keeps on screen before folding the earlier ones. */
export const LIVE_STEPS = 4;

function hasThinking(msg) {
  return !!(
    msg &&
    (msg.thinkingActive || msg.thinkingMs != null || msg.hasThinking)
  );
}

function thinkingOf(msg) {
  const ms = msg.thinkingMs != null ? Number(msg.thinkingMs) : null;
  return {
    active: !!msg.thinkingActive,
    startedAt: Number(msg.thinkingStartAt || 0),
    seconds: ms != null && Number.isFinite(ms) ? Math.max(0, Math.round(ms / 1000)) : null,
  };
}

/**
 * @param {Array} messages PiChat's messages list
 * @returns {Array} groups in display order:
 *   { kind: "user", key, msg }
 *   { kind: "answer", key, text, streaming, msgIndex }
 *   { kind: "thinking", key, active, startedAt, seconds }
 *   { kind: "run", key, items, steps, running, startAt, endAt, ms, notes }
 *   { kind: "cost", key, text, runCost, ms }
 *   { kind: "note", key, text, important }
 */
export function groupTranscript(messages) {
  const list = Array.isArray(messages) ? messages : [];
  const lastIndex = list.length - 1;
  const out = [];
  let run = null;
  let runLastIdx = -1;

  function newRun(i) {
    return {
      kind: "run",
      key: `m${i}`,
      items: [],
      steps: [],
      running: false,
      startAt: 0,
      endAt: 0,
      ms: 0,
      notes: 0,
    };
  }

  function closeRun() {
    if (!run) return;
    const lastMsg = list[runLastIdx];
    // Live only while the message owning the last step is still the streaming tail.
    const live = !!lastMsg && lastMsg.done === false && runLastIdx === lastIndex;
    run.running = live;
    if (!live) {
      const tailEnd = Number(lastMsg?.endedAt || 0);
      if (tailEnd > run.endAt) run.endAt = tailEnd;
    }
    run.ms = run.startAt && run.endAt && run.endAt > run.startAt ? run.endAt - run.startAt : 0;
    out.push(run);
    run = null;
    runLastIdx = -1;
  }

  list.forEach((msg, i) => {
    if (!msg || typeof msg !== "object") return;

    if (msg.role === "user") {
      closeRun();
      out.push({ kind: "user", key: `m${i}`, msg });
      return;
    }

    if (msg.role === "system") {
      if (msg.cost) {
        closeRun();
        out.push({
          kind: "cost",
          key: `m${i}`,
          text: String(msg.text || ""),
          runCost: msg.runCost || null,
          ms: Number(msg.ms || 0),
        });
        return;
      }
      const text = String(msg.text || "");
      if (!text) return;
      const important = isImportantNote(text);
      const collapsible = noteCollapsible(text, msg, important);
      const owner = run ? list[runLastIdx] : null;
      // A note raised while the assistant is mid-run (judge, authorizer, retry) belongs
      // to the run around it; one raised after the turn is over is its own line.
      if (run && owner && owner.done === false) {
        run.items.push({
          type: "note",
          key: `m${i}:note`,
          text,
          raw: true,
          collapsible,
          important,
        });
        run.notes += 1;
        return;
      }
      closeRun();
      out.push({
        kind: "note",
        key: `m${i}`,
        text,
        collapsible,
        important,
      });
      return;
    }

    if (msg.role !== "assistant") return;

    const tools = Array.isArray(msg.tools) ? msg.tools : [];
    const text = String(msg.text || "");

    if (!tools.length) {
      closeRun();
      if (hasThinking(msg)) {
        out.push({ kind: "thinking", key: `m${i}:th`, ...thinkingOf(msg) });
      }
      if (text) {
        out.push({
          kind: "answer",
          key: `m${i}`,
          text,
          streaming: msg.done === false && i === lastIndex,
          msgIndex: i,
        });
      }
      return;
    }

    if (!run) run = newRun(i);
    runLastIdx = i;
    const started = Number(msg.startedAt || 0);
    if (started && (!run.startAt || started < run.startAt)) run.startAt = started;
    const ended = Number(msg.endedAt || 0);
    if (ended > run.endAt) run.endAt = ended;

    if (hasThinking(msg)) {
      run.items.push({ type: "thinking", key: `m${i}:th`, ...thinkingOf(msg) });
    }
    if (text.trim()) {
      run.items.push({ type: "note", key: `m${i}:note`, text, raw: false, important: false });
      run.notes += 1;
    }
    tools.forEach((tool, ti) => {
      const tStart = Number(tool?.startedAt || 0);
      const tEnd = Number(tool?.endedAt || 0);
      if (tStart && (!run.startAt || tStart < run.startAt)) run.startAt = tStart;
      if (tEnd > run.endAt) run.endAt = tEnd;
      const step = {
        type: "step",
        key: `m${i}:t${ti}:${tool?.id || ti}`,
        tool: tool || {},
        msgIndex: i,
        toolIndex: ti,
      };
      run.items.push(step);
      run.steps.push(step);
    });
  });

  closeRun();
  return out;
}
