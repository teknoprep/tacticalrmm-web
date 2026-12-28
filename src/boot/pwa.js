import { ref } from "vue";

// The browser's install prompt, caught as early as the app can listen. Chrome/Edge fire
// `beforeinstallprompt` ONCE per page load, as soon as the app counts as installable - for
// this SPA that is on whatever page the user landed on (/login, after the /m redirect),
// long before the Pi mobile screen mounts. A listener inside that component never saw it,
// so the real Install button never appeared. Holding the event here lets the button prompt.
export const installPrompt = ref(null);

// Register the (network-only) service worker so Android/Chrome offers "Install app" and the
// installed app captures links to this origin - erp.blueuc.com's "Chat with me" links open
// in the app instead of a browser tab.
export default () => {
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("/pi-sw.js", { scope: "/" }).catch(() => {});
  }
  if (typeof window !== "undefined") {
    window.addEventListener("beforeinstallprompt", (e) => {
      // preventDefault suppresses only Chrome's own mini-infobar; e.prompt() stays usable
      // for the Install button pressed later.
      e.preventDefault();
      installPrompt.value = e;
    });
    window.addEventListener("appinstalled", () => {
      installPrompt.value = null;
    });
  }
};
