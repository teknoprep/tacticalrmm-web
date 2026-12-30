import { describe, it, expect } from "vitest";
import {
  groupTranscript,
  formatDuration,
  formatStepTime,
  isImportantNote,
} from "./transcriptGroups";

const T0 = 1_700_000_000_000;

function step(id, over = {}) {
  return {
    id,
    name: "run_device_command",
    label: "Running a command on the device",
    detail: "systemctl status nginx",
    args: JSON.stringify({ command: "systemctl status nginx" }),
    result: "active",
    done: true,
    isError: false,
    startedAt: T0,
    endedAt: T0 + 1500,
    ...over,
  };
}

function assistant(over = {}) {
  return { role: "assistant", text: "", tools: [], done: true, ...over };
}

describe("groupTranscript", () => {
  it("merges consecutive tool messages into one run and folds it when the answer starts", () => {
    const messages = [
      { role: "user", text: "is nginx up?" },
      assistant({ done: false, startedAt: T0, tools: [step("a", { done: false, endedAt: 0 })] }),
      assistant({
        done: false,
        startedAt: T0 + 2000,
        endedAt: T0 + 9000,
        text: "checking the unit",
        tools: [step("b", { startedAt: T0 + 2500, endedAt: T0 + 8000 })],
      }),
      assistant({ text: "Yes, nginx is active.", endedAt: T0 + 12000 }),
    ];

    const beforeAnswer = groupTranscript(messages.slice(0, 2));
    expect(beforeAnswer.map((g) => g.kind)).toEqual(["user", "run"]);
    expect(beforeAnswer[1].running).toBe(true);

    const groups = groupTranscript(messages);
    expect(groups.map((g) => g.kind)).toEqual(["user", "run", "answer"]);
    const run = groups[1];
    expect(run.steps).toHaveLength(2);
    expect(run.running).toBe(false);
    // From the first step's start to the last message's end.
    expect(run.ms).toBe(9000);
    expect(run.items.find((it) => it.type === "note")).toMatchObject({
      text: "checking the unit",
      raw: false,
    });
    expect(groups[2]).toMatchObject({ kind: "answer", streaming: false });
  });

  it("a text-only assistant message is an answer, not a run, and can stream", () => {
    const groups = groupTranscript([
      { role: "user", text: "hi" },
      assistant({ text: "Hello", done: false }),
    ]);
    expect(groups.map((g) => g.kind)).toEqual(["user", "answer"]);
    expect(groups[1].streaming).toBe(true);
  });

  it("keeps a single-step run as one step without inventing a second", () => {
    const groups = groupTranscript([
      { role: "user", text: "q" },
      assistant({ tools: [step("a", { isError: true, result: "boom" })] }),
    ]);
    expect(groups[1].steps).toHaveLength(1);
    expect(groups[1].steps[0].tool.isError).toBe(true);
  });

  it("folds system notes raised mid-run into the run, but leaves later notes standalone", () => {
    const active = [
      { role: "user", text: "q" },
      assistant({ done: false, startedAt: T0, tools: [step("a", { done: false, endedAt: 0 })] }),
      { role: "system", text: "Judge (x) approved, low risk: read only" },
    ];
    const mid = groupTranscript(active);
    expect(mid.map((g) => g.kind)).toEqual(["user", "run"]);
    const note = mid[1].items.find((it) => it.type === "note");
    expect(note).toMatchObject({ raw: true, important: false });

    const after = groupTranscript([
      { role: "user", text: "q" },
      assistant({ text: "Done." }),
      { role: "system", text: "Write mode is now on" },
    ]);
    expect(after.map((g) => g.kind)).toEqual(["user", "answer", "note"]);
  });

  it("collapses long non-warning notes without a flag, but leaves warnings open", () => {
    const long = groupTranscript([
      { role: "system", text: "Auto mode finished.\nLine two\nLine three" },
    ]);
    expect(long[0]).toMatchObject({ kind: "note", collapsible: true, important: false });

    const warning = groupTranscript([
      { role: "system", text: "Warning: something stopped.\nLine two\nLine three" },
    ]);
    expect(warning[0]).toMatchObject({ kind: "note", collapsible: false, important: true });

    const single = groupTranscript([{ role: "system", text: "Write mode is now on" }]);
    expect(single[0]).toMatchObject({ kind: "note", collapsible: false });
  });

  it("keeps the collapsible flag on standalone and mid-run notes", () => {
    const standalone = groupTranscript([
      { role: "system", text: "Auto mode is waiting for you.\nDecisions...", collapsible: true },
    ]);
    expect(standalone[0]).toMatchObject({ kind: "note", collapsible: true });

    const mid = groupTranscript([
      { role: "user", text: "q" },
      assistant({ done: false, startedAt: T0, tools: [step("a", { done: false, endedAt: 0 })] }),
      { role: "system", text: "Auto mode is waiting for you.\nDecisions...", collapsible: true },
    ]);
    const note = mid[1].items.find((it) => it.type === "note");
    expect(note).toMatchObject({ raw: true, collapsible: true });
  });

  it("shows thinking as its own row before an answer, with seconds and no text", () => {
    const groups = groupTranscript([
      { role: "user", text: "q" },
      assistant({ hasThinking: true, thinkingMs: 4200, text: "Answer" }),
    ]);
    expect(groups.map((g) => g.kind)).toEqual(["user", "thinking", "answer"]);
    expect(groups[1]).toMatchObject({ seconds: 4, active: false });
    expect(JSON.stringify(groups[1])).not.toContain("reasoning");
  });

  it("marks a live thinking block active and carries its start time", () => {
    const groups = groupTranscript([
      { role: "user", text: "q" },
      assistant({ done: false, thinkingActive: true, thinkingStartAt: T0 }),
    ]);
    expect(groups[1]).toMatchObject({ kind: "thinking", active: true, startedAt: T0 });
  });

  it("keeps cost rows with their measured time and structured cost data", () => {
    const runCost = { total: 0.0123, priced: true, parts: [], text: "💲 This run: $0.01" };
    const groups = groupTranscript([
      { role: "user", text: "q" },
      assistant({ text: "Done." }),
      { role: "system", text: "💲 This run: $0.01", cost: true, runCost, ms: 61000 },
    ]);
    expect(groups[2]).toMatchObject({ kind: "cost", ms: 61000, runCost });
  });
});

describe("formatting helpers", () => {
  it("formats durations like omp", () => {
    expect(formatDuration(8400)).toBe("8s");
    expect(formatDuration(73000)).toBe("1m 13s");
    expect(formatDuration(0)).toBe("");
    expect(formatStepTime(1400)).toBe("1.4s");
    expect(formatStepTime(12400)).toBe("12s");
  });

  it("flags denials and failures as important notes", () => {
    expect(isImportantNote("Judge (x) refused: unsafe")).toBe(true);
    expect(isImportantNote("The technician overruled the judge - running it.")).toBe(true);
    expect(isImportantNote("Judge (x) approved, low risk: read only")).toBe(false);
  });
});
