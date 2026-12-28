import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import * as quasar from "quasar";

const { Quasar, ...rest } = quasar;
const components = Object.fromEntries(
  Object.entries(rest).filter(([k]) => /^Q[A-Z]/.test(k)),
);

vi.mock("@/api/backup", () => ({
  browseBackupStorage: vi.fn(),
  cancelImageSession: vi.fn(),
  fetchBackupBrowse: vi.fn(),
  fetchImageSession: vi.fn(),
  keepAliveImageSession: vi.fn(),
  fetchBackupHosts: vi.fn(),
  fetchBackupStorageHosts: vi.fn(),
  restoreImageFiles: vi.fn(),
}));
vi.mock("@/api/agents", () => ({
  fetchAgents: vi.fn(async () => [{ agent_id: "t1", hostname: "target1" }]),
}));
vi.mock("@/components/backup/BackupRestoreForm.vue", () => ({
  default: { name: "BackupRestoreForm", render: () => null },
}));

import * as api from "@/api/backup";
import BackupBrowseDialog from "./BackupBrowseDialog.vue";

const host = { agent_id: "a1", host: "srv1", os: "windows" };
const snap = {
  id: "latest",
  time: "",
  tags: ["image", "winimg"],
  hostname: "srv1",
};
const session = {
  id: 7,
  status: "ready",
  seconds_left: 1800,
  host: "winimg mounter",
  parts: [],
};
const entries = [
  {
    name: "a.txt",
    path: "/a.txt",
    type: "file",
    size: 2048,
    mtime: "2025-01-02",
  },
  { name: "Users", path: "/Users", type: "dir", size: 0, mtime: "2025-01-01" },
];

function dialog() {
  return mount(BackupBrowseDialog, {
    props: { storageId: 1, storageName: "loc" },
    global: {
      plugins: [[Quasar, { components }]],
      stubs: { QDialog: { template: "<div><slot /></div>" } },
      directives: { "close-popup": {} },
    },
    attachTo: document.body,
  });
}

async function toMountStep(w) {
  await flushPromises();
  w.vm.host = host;
  await w.vm.$nextTick();
  await w.vm.loadSnapshots();
  await flushPromises();
  await w.vm.openSnapshot(snap);
  await flushPromises();
}

describe("BackupBrowseDialog winimg", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.fetchBackupStorageHosts.mockResolvedValue([host]);
    api.browseBackupStorage.mockImplementation(async (_id, body) =>
      body.op === "snapshots"
        ? { id: 1, status: "done", total: 1, snapshots: [snap] }
        : {
            id: 2,
            status: "done",
            total: entries.length,
            entries,
            image_session: session,
          },
    );
    api.cancelImageSession.mockResolvedValue({
      ...session,
      status: "cancelled",
    });
    api.fetchImageSession.mockResolvedValue(session);
  });

  it("Mount shows folder rows, breadcrumb and Unmount; Unmount calls the API", async () => {
    const w = dialog();
    await toMountStep(w);
    expect(w.find('[data-test="wi-mount"]').exists()).toBe(true);
    await w.find('[data-test="wi-mount"]').trigger("click");
    await flushPromises();

    const body = api.browseBackupStorage.mock.calls.at(-1)[1];
    expect(body).toMatchObject({ op: "ils", snapshot_id: "latest", path: "/" });
    const rows = w.findAll('[data-test="wi-row"]');
    expect(rows).toHaveLength(2);
    expect(rows[0].text()).toContain("Users"); // folders first
    expect(rows[0].text()).toContain("folder");
    expect(rows[1].text()).toContain("a.txt");
    expect(rows[1].text()).toContain("2.0 KiB".slice(0, 1)); // size shown
    expect(w.findAll('[data-test="wi-crumb"]').length).toBe(1);

    await rows[0].trigger("click");
    await flushPromises();
    expect(api.browseBackupStorage.mock.calls.at(-1)[1].path).toBe("/Users");
    expect(w.findAll('[data-test="wi-crumb"]').length).toBe(2);

    const un = w.find('[data-test="wi-unmount"]');
    expect(un.exists()).toBe(true);
    await un.trigger("click");
    await flushPromises();
    expect(api.cancelImageSession).toHaveBeenCalledWith(7);
    expect(w.find('[data-test="wi-mount"]').exists()).toBe(true);
    w.unmount();
  });

  it("shows the error when mount fails", async () => {
    api.browseBackupStorage.mockImplementation(async (_id, body) => {
      if (body.op === "snapshots")
        return { id: 1, status: "done", total: 1, snapshots: [snap] };
      const e = new Error("x");
      e.response = { status: 409, data: { detail: "mounter busy" } };
      throw e;
    });
    const w = dialog();
    await toMountStep(w);
    await w.find('[data-test="wi-mount"]').trigger("click");
    await flushPromises();
    expect(w.text()).toContain("mounter busy");
    expect(w.find('[data-test="wi-unmount"]').exists()).toBe(false);
    w.unmount();
  });

  async function mounted() {
    const w = dialog();
    await toMountStep(w);
    await w.find('[data-test="wi-mount"]').trigger("click");
    await flushPromises();
    return w;
  }

  it("a checkbox per row selects paths", async () => {
    const w = await mounted();
    const boxes = w.findAll('[data-test="wi-check"]');
    expect(boxes).toHaveLength(2);
    await boxes[0].trigger("click");
    await boxes[1].trigger("click");
    expect(w.vm.wiSelected).toEqual(["/Users", "/a.txt"]);
    await boxes[0].trigger("click");
    expect(w.vm.wiSelected).toEqual(["/a.txt"]);
    w.unmount();
  });

  it("asks for confirmation before calling the restore API", async () => {
    api.restoreImageFiles.mockResolvedValue({ id: 1 });
    const w = await mounted();
    w.vm.wiSelected = ["/a.txt"];
    w.vm.wiAgent = "t1";
    w.vm.wiDest = "C:\\Restored";
    await w.vm.$nextTick();
    expect(w.vm.wiOverwrite).toBe(false);
    await w.find('[data-test="wi-restore"]').trigger("click");
    await flushPromises();
    expect(api.restoreImageFiles).not.toHaveBeenCalled();
    expect(w.find('[data-test="wi-confirm"]').exists()).toBe(true);

    await w.find('[data-test="wi-confirm-ok"]').trigger("click");
    await flushPromises();
    expect(api.restoreImageFiles).toHaveBeenCalledTimes(1);
    expect(api.restoreImageFiles).toHaveBeenCalledWith({
      backend: 1,
      agent_id: "t1",
      image_session: 7,
      image_path: "latest",
      paths: ["/a.txt"],
      target_path: "C:\\Restored",
      overwrite: false,
    });
    w.unmount();
  });
});
