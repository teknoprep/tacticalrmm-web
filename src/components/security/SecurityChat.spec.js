import { describe, it, expect, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { nextTick } from "vue";
import * as quasar from "quasar";

const { Quasar, ...rest } = quasar;
const components = Object.fromEntries(
  Object.entries(rest).filter(([k]) => /^Q[A-Z]/.test(k)),
);

vi.mock("@/api/security", () => ({
  chatScan: vi.fn(async () => ({})),
  fetchChatRun: vi.fn(async () => ({ run: {} })),
  chatAnswer: vi.fn(async () => ({ answer: "x" })),
}));

import SecurityChat from "./SecurityChat.vue";

function make() {
  return mount(SecurityChat, {
    props: { client: 1, site: 1 },
    global: { plugins: [[Quasar, { components }]] },
  });
}
const btn = (w, t) => w.findAll("button").find((b) => b.text().includes(t));

describe("SecurityChat", () => {
  it("folds older history", async () => {
    const w = make();
    w.vm.messages = [
      { role: "user", text: "OLD-ONE", expanded: false },
      { role: "assistant", text: "OLD-TWO", expanded: false },
      { role: "user", text: "OLD-THREE", expanded: false },
      { role: "assistant", text: "OLD-FOUR", expanded: false },
      { role: "user", text: "LATEST-Q", expanded: false },
      { role: "assistant", text: "LATEST-A", expanded: false },
    ];
    await nextTick();
    expect(w.text()).not.toContain("OLD-ONE");
    expect(w.text()).toContain("Earlier history");
    expect(btn(w, "Show history")).toBeTruthy();
    expect(w.text()).toContain("LATEST-Q");
    expect(w.text()).toContain("LATEST-A");
    await btn(w, "Show history").trigger("click");
    expect(w.text()).toContain("OLD-ONE");
    expect(btn(w, "Hide history")).toBeTruthy();
    await btn(w, "Hide history").trigger("click");
    expect(w.text()).not.toContain("OLD-ONE");
  });

  it("collapses long messages only", async () => {
    const w = make();
    const long = Array.from({ length: 20 }, (_, i) => `line ${i} ${"x".repeat(70)}`);
    long[10] = "UNIQUE-LONG-LINE " + "y".repeat(70);
    w.vm.push({ role: "assistant", text: "short text" });
    w.vm.push({ role: "assistant", text: long.join("\n") });
    await nextTick();
    expect(w.text()).toContain("short text");
    expect(btn(w, "Show full text (20 lines)")).toBeTruthy();
    expect(w.text()).not.toContain("UNIQUE-LONG-LINE");
    await btn(w, "Show full text").trigger("click");
    expect(w.text()).toContain("UNIQUE-LONG-LINE");
    await btn(w, "Collapse").trigger("click");
    expect(w.text()).not.toContain("UNIQUE-LONG-LINE");
  });

  it("toggles target list", async () => {
    const w = make();
    w.vm.push({
      role: "assistant",
      text: "Scan running (engine nmap/scripts)...",
      details: "10.1.16.1, 10.1.16.2, 10.1.16.3",
      detailsLabel: "Targets",
      detailsCount: 4094,
    });
    await nextTick();
    expect(btn(w, "Show target list (4094)")).toBeTruthy();
    expect(w.text()).not.toContain("10.1.16.2");
    await btn(w, "Show target list").trigger("click");
    expect(w.text()).toContain("10.1.16.1, 10.1.16.2");
    await btn(w, "Collapse").trigger("click");
    expect(w.text()).not.toContain("10.1.16.2");
  });

  it("renders scan progress lines in a pending message", async () => {
    const w = make();
    w.vm.push({
      role: "assistant",
      pending: true,
      text: "Scan running (engine nmap/scripts)...",
      progress: ["progress: 128/4094 hosts done (3%)", "skipped: 128 (timeout 128)", "eta: ~18h 40m left"],
    });
    await nextTick();
    const pre = w.findAll("pre").find((p) => p.text().includes("progress: 128/4094"));
    expect(pre).toBeTruthy();
    expect(pre.text()).toContain("skipped: 128 (timeout 128)");
    expect(pre.text()).toContain("eta: ~18h 40m left");
  });

  it("renders no progress block without progress", async () => {
    const w = make();
    w.vm.push({ role: "assistant", pending: true, text: "Scan running...", progress: [] });
    await nextTick();
    expect(w.findAll("pre").length).toBe(0);
  });
});
