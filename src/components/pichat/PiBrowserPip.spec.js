import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import PiBrowserPip from "./PiBrowserPip.vue";

const FRAME = "data:image/jpeg;base64,AAAA";
const state = { url: "https://httpbin.org/forms/post", title: "httpbin", loading: false, width: 1024, height: 768, error: "" };

function mountPip(extra = {}) {
  return mount(PiBrowserPip, {
    props: { state, frame: FRAME, ...extra },
    global: { stubs: { "q-icon": true } },
  });
}

describe("PiBrowserPip (shared live browser)", () => {
  it("renders the live page viewport, not a remote desktop iframe", () => {
    const w = mountPip();
    expect(w.find("iframe").exists()).toBe(false);
    const img = w.find("img.pi-bv-frame");
    expect(img.exists()).toBe(true);
    expect(img.attributes("src")).toBe(FRAME);
    expect(w.find(".pi-bv-url").element.value).toBe(state.url);
  });

  it("forwards address, click, wheel, keyboard, popout, expand and close to the bridge", async () => {
    const w = mountPip();
    const url = w.find(".pi-bv-url");
    await url.setValue("https://example.com");
    await url.trigger("keydown.enter");
    expect(w.emitted("action")[0][0]).toEqual({ type: "browser_navigate", url: "https://example.com" });

    const img = w.find("img.pi-bv-frame").element;
    img.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1024, height: 768, right: 1024, bottom: 768 });
    await w.find("img.pi-bv-frame").trigger("click", { clientX: 100, clientY: 200, button: 0, detail: 1 });
    expect(w.emitted("action").at(-1)[0]).toMatchObject({ type: "browser_click", x: 100, y: 200 });

    await w.find(".pi-bv-viewport").trigger("wheel", { clientX: 50, clientY: 80, deltaX: 0, deltaY: 120 });
    expect(w.emitted("action").at(-1)[0]).toMatchObject({ type: "browser_wheel", x: 50, y: 80, deltaY: 120 });

    await w.find(".pi-bv-viewport").trigger("keydown", { key: "a" });
    expect(w.emitted("action").at(-1)[0]).toEqual({ type: "browser_insert", text: "a" });
    await w.find(".pi-bv-viewport").trigger("keydown", { key: "Enter", code: "Enter" });
    expect(w.emitted("action").at(-1)[0]).toMatchObject({ type: "browser_key", key: "Enter", code: "Enter" });

    await w.find("button[title='Open in a pop-out window']").trigger("click");
    expect(w.emitted("action").at(-1)[0]).toEqual({ type: "browser_popout" });

    await w.find("button[title='Expand']").trigger("click");
    expect(w.classes()).toContain("pi-browser-pip--expanded");
    expect(w.emitted("action").at(-1)[0]).toEqual({ type: "browser_popout" });

    await w.find("button[title='Close browser']").trigger("click");
    expect(w.emitted("close")).toHaveLength(1);
  });

  it("shows an error card with retry when the browser reports a failure", async () => {
    const w = mountPip({ frame: "", state: { ...state, error: "browser disconnected" } });
    expect(w.text()).toContain("browser disconnected");
    await w.find(".pi-bv-retry").trigger("click");
    expect(w.emitted("action").at(-1)[0]).toEqual({ type: "browser_reload" });
  });
});
