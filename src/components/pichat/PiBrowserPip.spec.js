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
    expect(w.find(".pi-bv-handle").exists()).toBe(true);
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

  it("forwards middle-button drags as mouse down, move and up", async () => {
    const w = mountPip({ attachTo: document.body });
    const img = w.find("img.pi-bv-frame").element;
    img.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1024, height: 768, right: 1024, bottom: 768 });
    await w.find("img.pi-bv-frame").trigger("mousedown", { button: 1, clientX: 100, clientY: 200 });
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: 150, clientY: 250 }));
    window.dispatchEvent(new MouseEvent("mouseup", { clientX: 160, clientY: 260, button: 1 }));
    await w.vm.$nextTick();
    const actions = w.emitted("action").map((a) => a[0]);
    expect(actions).toContainEqual({ type: "browser_mouse_down", x: 100, y: 200, button: "middle", buttons: 4, clickCount: 1 });
    expect(actions).toContainEqual({ type: "browser_mouse_move", x: 150, y: 250, button: "middle", buttons: 4 });
    expect(actions).toContainEqual({ type: "browser_mouse_up", x: 160, y: 260, button: "middle", clickCount: 1 });
    const last = actions.at(-1);
    expect(last).toEqual({ type: "browser_mouse_up", x: 160, y: 260, button: "middle", clickCount: 1 });
    w.unmount();
  });

  it("forwards a left-button drag and suppresses the trailing click", async () => {
    const w = mountPip({ attachTo: document.body });
    const img = w.find("img.pi-bv-frame").element;
    img.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1024, height: 768, right: 1024, bottom: 768 });
    await w.find("img.pi-bv-frame").trigger("mousedown", { button: 0, clientX: 100, clientY: 100 });
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: 120, clientY: 120 }));
    window.dispatchEvent(new MouseEvent("mouseup", { clientX: 130, clientY: 130, button: 0 }));
    await w.find("img.pi-bv-frame").trigger("click", { clientX: 130, clientY: 130, button: 0, detail: 1 });
    const actions = w.emitted("action").map((a) => a[0]);
    expect(actions).toContainEqual({ type: "browser_mouse_down", x: 100, y: 100, button: "left", buttons: 1, clickCount: 1 });
    expect(actions).toContainEqual({ type: "browser_mouse_move", x: 120, y: 120, button: "left", buttons: 1 });
    expect(actions).toContainEqual({ type: "browser_mouse_up", x: 130, y: 130, button: "left", clickCount: 1 });
    expect(actions.some((a) => a.type === "browser_click")).toBe(false);
    w.unmount();
  });

  it("maps clicks across the entire browser box", async () => {
    const w = mountPip({ state: { ...state, width: 1351, height: 1024 } });
    const img = w.find("img.pi-bv-frame").element;
    img.getBoundingClientRect = () => ({ left: 10, top: 20, width: 620, height: 470, right: 630, bottom: 490 });
    await w.find("img.pi-bv-frame").trigger("click", { clientX: 320, clientY: 255, button: 0, detail: 1 });
    expect(w.emitted("action").at(-1)[0]).toMatchObject({ type: "browser_click", x: 676, y: 512 });

    await w.find("img.pi-bv-frame").trigger("click", { clientX: 630, clientY: 490, button: 0, detail: 1 });
    expect(w.emitted("action").at(-1)[0]).toMatchObject({ type: "browser_click", x: 1350, y: 1023 });
  });

  it("drags by the browser bar and snaps the window to the nearest corner", async () => {
    const w = mountPip({ attachTo: document.body });
    const parent = w.element.parentElement;
    parent.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 800, right: 1200, bottom: 800 });
    w.element.getBoundingClientRect = () => ({ left: 566, top: 316, width: 620, height: 470, right: 1186, bottom: 786 });
    const bar = w.find(".pi-bv-bar");
    await bar.trigger("pointerdown", { button: 0, clientX: 600, clientY: 330, pointerId: 1 });
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 100, clientY: 100 }));
    window.dispatchEvent(new MouseEvent("pointerup", { clientX: 100, clientY: 100 }));
    await w.vm.$nextTick();
    expect(w.element.style.left).toBe("14px");
    expect(w.element.style.top).toBe("14px");

    // Typing in the address bar must not start a drag.
    await w.find(".pi-bv-url").trigger("pointerdown", { button: 0, clientX: 50, clientY: 20 });
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 500, clientY: 500 }));
    window.dispatchEvent(new MouseEvent("pointerup", { clientX: 500, clientY: 500 }));
    await w.vm.$nextTick();
    expect(w.element.style.left).toBe("14px");
    expect(w.element.style.top).toBe("14px");
    w.unmount();
  });

  it("keeps the panel pinned to its corner when it is resized", async () => {
    const w = mountPip({ attachTo: document.body });
    const parent = w.element.parentElement;
    parent.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 800, right: 1200, bottom: 800 });
    let panelW = 620;
    let panelH = 470;
    Object.defineProperty(w.element, "offsetWidth", { configurable: true, get: () => panelW });
    Object.defineProperty(w.element, "offsetHeight", { configurable: true, get: () => panelH });
    w.element.getBoundingClientRect = () => ({ left: 566, top: 316, width: panelW, height: panelH, right: 566 + panelW, bottom: 316 + panelH });

    // Drag from bottom-right toward the top-right corner; it snaps to tr.
    await w.find(".pi-bv-bar").trigger("pointerdown", { button: 0, clientX: 600, clientY: 330, pointerId: 1 });
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 600, clientY: 30 }));
    window.dispatchEvent(new MouseEvent("pointerup", { clientX: 600, clientY: 30 }));
    await w.vm.$nextTick();
    expect(w.element.style.left).toBe("566px");
    expect(w.element.style.top).toBe("14px");

    // Expand: the right edge stays pinned.
    panelW = 1100;
    panelH = 820;
    await w.find("button[title='Expand']").trigger("click");
    await w.vm.$nextTick();
    await w.vm.$nextTick();
    expect(w.element.style.left).toBe("86px");
    expect(w.element.style.top).toBe("14px");

    // Shrink back: it returns to the top-right corner, not the old left edge.
    panelW = 620;
    panelH = 470;
    await w.find("button[title='Restore size']").trigger("click");
    await w.vm.$nextTick();
    await w.vm.$nextTick();
    expect(w.element.style.left).toBe("566px");
    expect(w.element.style.top).toBe("14px");
    w.unmount();
  });

  it("expands and restores after the browser was manually resized", async () => {
    const w = mountPip({ attachTo: document.body });
    const parent = w.element.parentElement;
    parent.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1200, height: 800, right: 1200, bottom: 800 });
    let panelW = 900;
    let panelH = 600;
    Object.defineProperty(w.element, "offsetWidth", { configurable: true, get: () => panelW });
    Object.defineProperty(w.element, "offsetHeight", { configurable: true, get: () => panelH });
    w.element.getBoundingClientRect = () => ({ left: 286, top: 186, width: panelW, height: panelH, right: 286 + panelW, bottom: 186 + panelH });
    // Native CSS resize leaves inline width/height, which used to beat the expanded class.
    w.element.style.width = "900px";
    w.element.style.height = "600px";

    await w.find("button[title='Expand']").trigger("click");
    await w.vm.$nextTick();
    await w.vm.$nextTick();
    expect(w.classes()).toContain("pi-browser-pip--expanded");
    expect(w.element.style.width).toBe("");
    expect(w.element.style.height).toBe("");

    panelW = 1100;
    panelH = 820;
    await w.find("button[title='Restore size']").trigger("click");
    await w.vm.$nextTick();
    await w.vm.$nextTick();
    expect(w.classes()).not.toContain("pi-browser-pip--expanded");
    expect(w.element.style.width).toBe("900px");
    expect(w.element.style.height).toBe("600px");
    w.unmount();
  });

  it("shows an error card with retry when the browser reports a failure", async () => {
    const w = mountPip({ frame: "", state: { ...state, error: "browser disconnected" } });
    expect(w.text()).toContain("browser disconnected");
    await w.find(".pi-bv-retry").trigger("click");
    expect(w.emitted("action").at(-1)[0]).toEqual({ type: "browser_reload" });
  });
});
