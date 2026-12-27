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

  it("keeps a live run open, shows only the newest few steps, and lets the user expand earlier ones", async () => {
    const tools = ["1", "2", "3", "4", "5", "6"].map((id) =>
      tool(id, { done: id !== "6", result: `out-${id}` }),
    );
    const w = mount(PiWorkRun, { props: { run: run({ running: true, tools }), now: 5000 } });
    expect(w.text()).toContain("Working");
    expect(w.text()).toContain("6 steps");
    expect(w.text()).not.toContain("cmd-1");
    expect(w.text()).toContain("cmd-6");
    expect(w.find(".pi-run-more").text()).toContain("Show 2 earlier steps");

    await w.find(".pi-run-more").trigger("click");
    await nextTick();
    expect(w.text()).toContain("cmd-1");
    expect(w.find(".pi-run-more").text()).toContain("Show fewer steps");

    // A new step arriving does not fold the earlier steps back up.
    const more = [...tools, tool("7", { done: false, result: "" })];
    await w.setProps({ run: run({ running: true, tools: more }), now: 6000 });
    expect(w.text()).toContain("cmd-1");
    expect(w.text()).toContain("cmd-7");
  });

  it("keeps a user-expanded finished run open until it is folded at the bottom", async () => {
    const tools = ["1", "2", "3", "4", "5"].map((id) => tool(id));
    const w = mount(PiWorkRun, { props: { run: run({ running: true, tools }), now: 1000 } });
    await w.find(".pi-run-more").trigger("click");
    await nextTick();
    expect(w.text()).toContain("cmd-1");

    await w.setProps({ run: run({ running: false, ms: 5000, tools }) });
    expect(w.text()).toContain("Worked for 5s");
    expect(w.text()).toContain("cmd-1");
    const foot = w.findAll(".pi-run-more").find((b) => b.text().includes("Show fewer steps"));
    await foot.trigger("click");
    expect(w.text()).not.toContain("cmd-1");
    expect(w.text()).toContain("Show 5 more steps");
  });

  it("keeps a step the user opened when a new step starts", async () => {
    const w = mount(PiWorkRun, {
      props: {
        run: run({
          running: true,
          tools: [tool("a"), tool("b")],
        }),
        now: 1000,
      },
    });
    // Newest step auto-opens; the older one starts closed.
    expect(w.text()).not.toContain("out-a");
    await w.findAll(".pi-step-head")[0].trigger("click");
    expect(w.text()).toContain("out-a");

    await w.setProps({
      run: run({ running: true, tools: [tool("a"), tool("b"), tool("c", { done: false })] }),
      now: 2000,
    });
    expect(w.text()).toContain("out-a");
    expect(w.text()).not.toContain("out-b");

    await w.findAll(".pi-step-head")[0].trigger("click");
    expect(w.text()).not.toContain("out-a");
  });

  it("renders one delegate call with several tasks as parallel live job cards", async () => {
    const delegate = tool("d", {
      name: "delegate",
      label: "Delegate",
      args: JSON.stringify({
        tasks: [
          { role: "scout", task: "Inspect PBX logs" },
          { role: "researcher", task: "Find the vendor docs" },
        ],
      }),
      result:
        "--- delegate job 1: scout ---\nFailing service: asterisk\n\n" +
        "--- delegate job 2: researcher ---\nDocs: check SIP peer config",
    });
    const w = mount(PiWorkRun, { props: { run: run({ tools: [delegate] }) } });
    expect(w.text()).toContain("2 parallel jobs");
    expect(w.text()).toContain("SCOUT");
    expect(w.text()).toContain("RESEARCHER");
    expect(w.text()).toContain("Inspect PBX logs");
    expect(w.text()).toContain("Find the vendor docs");

    await w.find(".pi-agent-head").trigger("click");
    await nextTick();
    expect(w.text()).toContain("Inspect PBX logs");
    expect(w.text()).toContain("Failing service: asterisk");
  });

  it("skips the header for a single-step run", () => {
    const w = mount(PiWorkRun, { props: { run: run({ tools: [tool("a")] }) } });
    expect(w.find(".pi-run-head").exists()).toBe(false);
    expect(w.text()).toContain("cmd-a");
  });
});
