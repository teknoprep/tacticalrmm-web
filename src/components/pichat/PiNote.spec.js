import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import PiNote from "./PiNote.vue";
import { copyOutput } from "@/utils/helpers";

vi.mock("@/utils/helpers", () => ({ copyOutput: vi.fn() }));

const TEXT = "Auto mode is waiting for you.\nDecisions:\n- one\n- two";

describe("PiNote", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the first line and a copy button, then opens the full note", async () => {
    const wrapper = mount(PiNote, { props: { text: TEXT, collapsible: true } });
    expect(wrapper.text()).toContain("Auto mode is waiting for you.");
    expect(wrapper.text()).toContain("3 more lines");
    expect(wrapper.find(".pi-note-body").exists()).toBe(false);

    await wrapper.find(".pi-note-copy").trigger("click");
    expect(copyOutput).toHaveBeenCalledWith(TEXT, { successMessage: "Copied" });

    await wrapper.find(".pi-note-head").trigger("click");
    expect(wrapper.find(".pi-note-body").text()).toContain("- two");
    expect(wrapper.find(".pi-note-copy").exists()).toBe(true);
  });

  it("keeps a single-line note as plain text", () => {
    const wrapper = mount(PiNote, { props: { text: "Write mode is now on", collapsible: true } });
    expect(wrapper.find(".pi-note-head").exists()).toBe(false);
    expect(wrapper.text()).toBe("Write mode is now on");
  });
});
