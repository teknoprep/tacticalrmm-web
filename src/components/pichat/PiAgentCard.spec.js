import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import PiAgentCard from "./PiAgentCard.vue";

const worker = {
  id: "delegate-1:0",
  role: "scout",
  modelLabel: "Claude Haiku 5.5",
  task: "Inspect the logs on PBX1\nReport the failing service",
  status: "running",
  startedAt: 1000,
  steps: [],
  activity: "",
  text: "",
};

describe("PiAgentCard", () => {
  it("shows a live job with its role, model, task and elapsed time, and expands on click", async () => {
    const w = mount(PiAgentCard, { props: { worker, now: 5500, open: false } });
    expect(w.classes()).toContain("pi-agent--running");
    expect(w.text()).toContain("SCOUT");
    expect(w.text()).toContain("Claude Haiku 5.5");
    expect(w.text()).toContain("Inspect the logs on PBX1");
    expect(w.text()).toContain("4.5s");
    expect(w.text()).toContain("Working");
    expect(w.find(".pi-agent-body").exists()).toBe(false);

    await w.find(".pi-agent-head").trigger("click");
    expect(w.emitted("toggle")).toHaveLength(1);

    await w.setProps({ open: true });
    expect(w.text()).toContain("Report the failing service");
    expect(w.text()).toContain("Waiting for the final answer");
  });

  it("shows the final answer and completed state", async () => {
    const w = mount(PiAgentCard, {
      props: {
        open: true,
        now: 10000,
        worker: {
          ...worker,
          status: "done",
          endedAt: 8500,
          text: "All services are running.",
          steps: [{ id: "s1", tool: { name: "read", detail: "/var/log/syslog", done: true } }],
        },
      },
    });
    await nextTick();
    expect(w.classes()).toContain("pi-agent--done");
    expect(w.text()).toContain("7.5s");
    expect(w.text()).toContain("All services are running.");
    expect(w.text()).toContain("read");
  });
});
