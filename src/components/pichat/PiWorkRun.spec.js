import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import PiWorkRun from "./PiWorkRun.vue";

function tool(id, over = {}) {
  return {
    id,
    name: "run_device_command",
    label: "Running a command on the device",
    detail: `cmd-${id}`,
    args: JSON.stringify({ command: `echo ${id}` }),
    result: `out-${id}`,
    done: true,
    isError: false,
    ...over,
  };
}

function run(over = {}) {
  const steps = (over.tools || []).map((t, i) => ({
    type: "step",
    key: `s${i}`,
    tool: t,
  }));
  return {
    kind: "run",
    key: "m1",
    running: false,
    startAt: 0,
    endAt: 0,
    ms: 24000,
    notes: 0,
    steps,
    items: steps,
    ...over,
  };
}

describe("PiWorkRun", () => {
  it("folds a finished run to a header with its time, step count and failures", async () => {
    const w = mount(PiWorkRun, {
      props: {
        run: run({
          tools: [
            tool("a", { detail: "ok-step", result: "ok-output" }),
            tool("b", { detail: "bad-step", isError: true, result: "bad-output" }),
          ],
        }),
      },
    });
    expect(w.text()).toContain("Worked for 24s");
    expect(w.text()).toContain("2 steps");
    expect(w.text()).toContain("1 failed");
    // The failed step stays visible even folded; the healthy one does not.
    expect(w.text()).toContain("bad-step");
    expect(w.text()).toContain("bad-output");
    expect(w.text()).not.toContain("ok-step");

    await w.find(".pi-run-head").trigger("click");
    await nextTick();
    expect(w.text()).toContain("ok-step");
  });

  it("keeps a live run open and shows only the newest few steps", () => {
    const tools = ["1", "2", "3", "4", "5", "6"].map((id) =>
      tool(id, { done: id !== "6", result: `out-${id}` }),
    );
    const w = mount(PiWorkRun, { props: { run: run({ running: true, tools }), now: 5000 } });
    expect(w.text()).toContain("Working");
    expect(w.text()).toContain("6 steps");
    expect(w.text()).not.toContain("cmd-1");
    expect(w.text()).toContain("cmd-6");
    expect(w.find(".pi-run-more").exists()).toBe(false);
  });

  it("skips the header for a single-step run", () => {
    const w = mount(PiWorkRun, { props: { run: run({ tools: [tool("a")] }) } });
    expect(w.find(".pi-run-head").exists()).toBe(false);
    expect(w.text()).toContain("cmd-a");
  });
});
