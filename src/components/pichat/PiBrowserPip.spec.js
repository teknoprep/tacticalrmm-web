import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import PiBrowserPip from "./PiBrowserPip.vue";
import { fetchAgentMeshCentralURLs, runTakeControl } from "@/api/agents";

vi.mock("@/api/agents", () => ({
  fetchAgentMeshCentralURLs: vi.fn(),
  runTakeControl: vi.fn(),
}));

const globalStubs = { "q-icon": true, "q-spinner": true, "q-space": true };

describe("PiBrowserPip", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchAgentMeshCentralURLs.mockResolvedValue({
      control: "https://mesh.blueuc.com/?login=temp&gotonode=node1&viewmode=11&hide=31",
    });
  });

  it("embeds the live MeshCentral Take Control view and lets the technician interact with it", async () => {
    const w = mount(PiBrowserPip, {
      props: { agentId: "agent-1", hostname: "m365-admin-w11" },
      global: { stubs: globalStubs },
    });
    expect(fetchAgentMeshCentralURLs).toHaveBeenCalledWith("agent-1");

    await flushPromises();
    const frame = w.find("iframe.pi-browser-pip-frame");
    expect(frame.exists()).toBe(true);
    expect(frame.attributes("src")).toContain("viewmode=11");
    expect(frame.attributes("allow")).toContain("clipboard-read");
    expect(frame.attributes("allow")).toContain("clipboard-write");
    expect(w.text()).toContain("m365-admin-w11");

    await w.find(".pi-browser-pip-head button[title='Expand']").trigger("click");
    expect(w.classes()).toContain("pi-browser-pip--expanded");

    await w.find(".pi-browser-pip-head button[title='Refresh live view']").trigger("click");
    expect(fetchAgentMeshCentralURLs).toHaveBeenCalledTimes(2);

    await w.find(".pi-browser-pip-head button[title='Close live browser']").trigger("click");
    expect(w.emitted("close")).toHaveLength(1);
  });

  it("shows an actionable error when the operator screen URL is unavailable", async () => {
    fetchAgentMeshCentralURLs.mockResolvedValue(undefined);
    const w = mount(PiBrowserPip, {
      props: { agentId: "agent-1", hostname: "m365-admin-w11" },
      global: { stubs: globalStubs },
    });
    await flushPromises();
    expect(w.text()).toContain("Live operator browser URL is unavailable");
    expect(w.text()).toContain("Try again");
    await w.find(".pi-browser-pip-actions .pi-browser-pip-action").trigger("click");
    expect(fetchAgentMeshCentralURLs).toHaveBeenCalledTimes(2);

    await w.find(".pi-browser-pip-head button[title='Open in a full window']").trigger("click");
    expect(runTakeControl).toHaveBeenCalledWith("agent-1");
  });
});
