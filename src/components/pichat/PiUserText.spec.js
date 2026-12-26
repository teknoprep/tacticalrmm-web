import { describe, it, expect, vi, afterEach } from "vitest";
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import PiUserText from "./PiUserText.vue";

afterEach(() => vi.restoreAllMocks());

describe("PiUserText", () => {
  it("keeps a long message expanded when its text updates", async () => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(400);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);

    const w = mount(PiUserText, { props: { text: "long message" } });
    await nextTick();
    expect(w.text()).toContain("Show all");

    await w.find(".pi-show-all").trigger("click");
    expect(w.text()).toContain("Show less");
    expect(w.find(".pi-user-text").classes()).not.toContain("pi-user-text--clamped");

    await w.setProps({ text: "long message, updated" });
    await nextTick();
    expect(w.text()).toContain("Show less");
    expect(w.find(".pi-user-text").classes()).not.toContain("pi-user-text--clamped");
  });
});
