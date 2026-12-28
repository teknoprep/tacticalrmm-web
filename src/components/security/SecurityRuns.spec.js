import { describe, it, expect, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import { nextTick } from "vue";
import * as quasar from "quasar";

const { Quasar, ...rest } = quasar;
const components = Object.fromEntries(
  Object.entries(rest).filter(([k]) => /^Q[A-Z]/.test(k)),
);

const targets = Array.from({ length: 4094 }, (_, i) => `10.1.16.${i + 1}`);
const row = { id: 5, plan_name: "P", kind: "scan", profile: "scripts", state: "done", summary: {} };
let detail = {
  ...row,
  targets,
  findings: [],
  log: `targets: ${targets.slice(0, 80).join(", ")}\nprofile: scripts\nengine: nmap+probes+nuclei\n`,
};
vi.mock("@/api/security", () => ({
  fetchRuns: vi.fn(async () => ({ runs: [row] })),
  fetchRun: vi.fn(async () => detail),
}));

import SecurityRuns from "./SecurityRuns.vue";

const btn = (w, t) => w.findAll("button").find((b) => b.text().includes(t));

describe("SecurityRuns", () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  it("folds targets and log", async () => {
    const w = mount(SecurityRuns, {
      global: {
        plugins: [[Quasar, { components }]],
        stubs: { QDialog: { props: ["modelValue"], template: '<div v-if="modelValue"><slot /></div>' } },
      },
    });
    await flushPromises();
    await w.vm.open(row);
    await flushPromises();
    const t = () => w.text();
    expect(t()).toContain("Show target list (4094)");
    expect(t()).toContain("profile: scripts");
    expect(t()).toContain("engine: nmap+probes+nuclei");
    expect(t()).toContain("Show full log");
    expect(t()).not.toContain("10.1.16.4094");
    expect(t()).not.toContain("targets: 10.1.16.1");
    await btn(w, "Show target list").trigger("click");
    expect(t()).toContain("10.1.16.4094");
    expect(btn(w, "Collapse targets")).toBeTruthy();
    await btn(w, "Collapse targets").trigger("click");
    expect(t()).not.toContain("10.1.16.4094");
    await btn(w, "Show full log").trigger("click");
    expect(t()).toContain("targets: 10.1.16.1");
    await btn(w, "Collapse log").trigger("click");
    expect(t()).not.toContain("targets: 10.1.16.1");
  });

  it("shows the full live progress block in key lines", async () => {
    const orig = detail;
    detail = {
      ...row,
      targets,
      findings: [],
      log: [
        "targets: 4094 hosts (10.1.16.1 … 10.1.31.254)",
        "profile: scripts",
        "engine: nmap+probes+nuclei",
        "started: 2025-01-01 10:00",
        "progress: 128/4094 hosts done (3%)",
        "answered: 0",
        "skipped: 128 (timeout 128)",
        "findings: 0",
        "current: 10.1.16.128",
        "eta: ~18h 40m left",
      ].join("\n"),
    };
    const w = mount(SecurityRuns, {
      global: {
        plugins: [[Quasar, { components }]],
        stubs: { QDialog: { props: ["modelValue"], template: '<div v-if="modelValue"><slot /></div>' } },
      },
    });
    await flushPromises();
    await w.vm.open(row);
    await flushPromises();
    const pre = w.findAll("pre.sec-pre").find((p) => p.text().includes("progress:"));
    expect(pre).toBeTruthy();
    for (const k of ["progress:", "answered:", "skipped:", "findings:", "current:", "eta:"]) {
      expect(pre.text()).toContain(k);
    }
    expect(pre.text()).not.toContain("more lines");
    expect(w.text()).not.toContain("targets: 4094");
    detail = orig;
  });

  it("renders detail.progress first, then profile/engine, never targets", async () => {
    const orig = detail;
    const prog = [
      "progress: 128/4094 hosts done (3%)",
      "answered: 0",
      "skipped: 128 (timeout 128)",
      "findings: 0",
      "current: 10.1.16.1 – 10.1.16.4",
      "eta: ~19h left",
    ];
    detail = {
      ...row,
      targets,
      findings: [],
      log: `targets: ${targets.join(", ")}\nprofile: scripts\nengine: nmap+probes+nuclei\n`,
      progress: prog,
    };
    const w = mount(SecurityRuns, {
      global: {
        plugins: [[Quasar, { components }]],
        stubs: { QDialog: { props: ["modelValue"], template: '<div v-if="modelValue"><slot /></div>' } },
      },
    });
    await flushPromises();
    await w.vm.open(row);
    await flushPromises();
    const pre = w.findAll("pre.sec-pre").find((p) => p.text().includes("progress:"));
    expect(pre).toBeTruthy();
    expect(pre.text().split("\n")).toEqual([...prog, "profile: scripts", "engine: nmap+probes+nuclei"]);
    expect(pre.text()).not.toContain("targets:");
    detail = orig;
  });
});
