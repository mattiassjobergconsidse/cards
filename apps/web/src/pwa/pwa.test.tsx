/** Update detection, the update notice and the install offer. */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLanguage } from "../i18n";
import { InstallOffer, UpdateNotice } from "./PwaUi";
import {
  applyUpdate,
  initPwa,
  isIosBrowser,
  mayOfferUpdate,
  resetPwa,
  watchRegistration,
} from "./pwa";

type Listener = (e: Event) => void;

/** A minimal event target with the fields `watchRegistration` reads. */
function fakeRegistration(waiting: object | null) {
  const listeners = new Map<string, Listener[]>();
  const reg = {
    waiting,
    installing: null as null | {
      state: string;
      addEventListener: (t: string, l: Listener) => void;
    },
    addEventListener: (t: string, l: Listener) =>
      listeners.set(t, [...(listeners.get(t) ?? []), l]),
    fire: (t: string) => {
      for (const l of listeners.get(t) ?? []) l(new Event(t));
    },
  };
  return reg;
}

afterEach(() => {
  resetPwa();
  setLanguage("sv");
  vi.unstubAllGlobals();
});

describe("updates", () => {
  it("a waiting version under a controlling one is an update", () => {
    const reg = fakeRegistration({});
    watchRegistration(reg as never, () => true);
    expect(renderToStaticMarkup(<UpdateNotice />)).toContain("En ny version av Kort finns.");
  });

  it("the first install is not an update", () => {
    const reg = fakeRegistration({});
    watchRegistration(reg as never, () => false);
    expect(renderToStaticMarkup(<UpdateNotice />)).toBe("");
  });

  it("a version downloaded while the page is open becomes ready when installed", () => {
    const reg = fakeRegistration(null);
    watchRegistration(reg as never, () => true);
    expect(renderToStaticMarkup(<UpdateNotice />)).toBe("");
    const workerListeners: Listener[] = [];
    const worker = {
      state: "installing",
      addEventListener: (_t: string, l: Listener) => workerListeners.push(l),
    };
    reg.installing = worker;
    reg.fire("updatefound");
    reg.waiting = worker;
    worker.state = "installed";
    for (const l of workerListeners) l(new Event("statechange"));
    expect(renderToStaticMarkup(<UpdateNotice />)).toContain("Uppdatera");
  });

  it("with nothing downloaded, updating just reloads", () => {
    const reload = vi.fn();
    vi.stubGlobal("window", { location: { reload } });
    applyUpdate();
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe("install", () => {
  function startWith(ua: string, standalone = false) {
    const listeners = new Map<string, Listener>();
    vi.stubGlobal("window", {
      addEventListener: (t: string, l: Listener) => listeners.set(t, l),
      matchMedia: () => ({ matches: standalone }),
    });
    vi.stubGlobal("navigator", { userAgent: ua });
    initPwa();
    return listeners;
  }

  it("offers the browser's install prompt when there is one", () => {
    setLanguage("en");
    const listeners = startWith("Mozilla/5.0 (Linux; Android 15)");
    expect(renderToStaticMarkup(<InstallOffer userAgent="Android" />)).toBe("");
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: () => Promise.resolve(),
      userChoice: Promise.resolve({ outcome: "accepted" as const }),
    });
    listeners.get("beforeinstallprompt")?.(event);
    expect(event.defaultPrevented).toBe(true);
    expect(renderToStaticMarkup(<InstallOffer userAgent="Android" />)).toContain("Install Cards");
    listeners.get("appinstalled")?.(new Event("appinstalled"));
    expect(renderToStaticMarkup(<InstallOffer userAgent="Android" />)).toBe("");
  });

  it("on iPhone Safari it explains Add to Home Screen; not once installed", () => {
    startWith("iPhone");
    expect(
      renderToStaticMarkup(<InstallOffer userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)" />),
    ).toContain("Lägg till på hemskärmen");
    resetPwa();
    startWith("iPhone", true);
    expect(renderToStaticMarkup(<InstallOffer userAgent="iPhone" />)).toBe("");
    expect(isIosBrowser("iPad", false)).toBe(true);
    expect(isIosBrowser("Android", false)).toBe(false);
  });
});

describe("updates never interrupt a game", () => {
  it("are offered only on pages outside a room", () => {
    for (const route of ["host", "join", "game", "table"])
      expect(mayOfferUpdate(route)).toBe(false);
    for (const route of ["home", "rules", "history", "gallery", "notFound"])
      expect(mayOfferUpdate(route)).toBe(true);
  });
});
