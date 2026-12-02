import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { type GenericSettingInterface } from "@churchapps/helpers";
import { getProvider, unregisterProvider } from "@churchapps/content-providers";
import {
  CUSTOM_CONTENT_PROVIDERS_SETTING_KEY,
  CustomProvidersStore,
  parseCustomProvidersSetting,
  type SettingsApiAdapter
} from "./customProvidersCore.ts";

const URL_A = "https://media.church-a.example.org/provider.json";
const MANIFEST_A = {
  engine: 1,
  id: "church-a-custom",
  name: "Church A Media",
  logos: { light: "", dark: "" },
  hosts: ["media.church-a.example.org"],
  requiresAuth: false,
  capabilities: { browse: true, playlist: true, instructions: false, mediaLicensing: false },
  apiBase: "https://media.church-a.example.org",
  datasets: { items: [{ id: "v1", title: "Welcome", url: "https://media.church-a.example.org/v1.mp4" }] },
  routes: [{ path: "/", browse: "map(datasets.items, i => folder(i.id, i.title, '/' + i.id, undefined, true))" }]
};

describe("parseCustomProvidersSetting", () => {
  it("parses valid entries, deduplicates ids, and ignores invalid or non-HTTPS URLs", () => {
    const raw = JSON.stringify([
      { id: "alpha", name: "Alpha Media", url: "https://alpha.example.org/p.json" },
      { id: "alpha", name: "Duplicate", url: "https://alpha.example.org/dup.json" },
      { id: "beta", url: "https://beta.example.org/p.json" },
      { id: "insecure", name: "HTTP", url: "http://insecure.example.org/p.json" },
      { id: "", name: "Missing ID", url: "https://x.example.org/p.json" }
    ]);
    assert.deepEqual(parseCustomProvidersSetting(raw), [
      { id: "alpha", name: "Alpha Media", url: "https://alpha.example.org/p.json" },
      { id: "beta", name: "beta", url: "https://beta.example.org/p.json" }
    ]);
    assert.deepEqual(parseCustomProvidersSetting("not-json"), []);
    assert.deepEqual(parseCustomProvidersSetting(null), []);
  });
});

describe("CustomProvidersStore", () => {
  const realFetch = globalThis.fetch;
  const store = new Map<string, string>();
  let savedSettings: GenericSettingInterface[] = [];

  const settingsApi: SettingsApiAdapter = {
    loadAll: async () => savedSettings,
    save: async (rows) => {
      for (const row of rows) {
        const idx = savedSettings.findIndex((s) => s.keyName === row.keyName);
        const next = { id: row.id || "set-1", ...row };
        if (idx >= 0) savedSettings[idx] = next;
        else savedSettings.push(next);
      }
      return rows;
    }
  };

  beforeEach(() => {
    store.clear();
    savedSettings = [];
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); }
      }
    });
    globalThis.fetch = (async (url: unknown) => {
      if (String(url) === URL_A) return new Response(JSON.stringify(MANIFEST_A));
      return new Response("", { status: 404 });
    }) as typeof fetch;
  });

  afterEach(async () => {
    await CustomProvidersStore.applyChurchCustomProviders("cleanup", null);
    unregisterProvider("church-a-custom");
    globalThis.fetch = realFetch;
  });

  it("saves custom provider into the church settings table, runs client-side, and isolates per church", async () => {
    await assert.rejects(() => CustomProvidersStore.addChurchCustomProvider("church-a", "http://bad.example.org/p.json", settingsApi), /https:\/\//i);

    const { entry, provider } = await CustomProvidersStore.addChurchCustomProvider("church-a", URL_A, settingsApi);
    assert.deepEqual(entry, { id: "church-a-custom", name: "Church A Media", url: URL_A });
    assert.equal(getProvider("church-a-custom"), provider);
    assert.equal(CustomProvidersStore.isCustomProvider("church-a-custom"), true);
    assert.equal(CustomProvidersStore.shouldRunClientSide("church-a-custom"), true);
    assert.equal(CustomProvidersStore.shouldRunClientSide("lessonschurch"), false);

    // Persisted in MembershipApi generic settings table with public: 1
    assert.equal(savedSettings.length, 1);
    assert.equal(savedSettings[0].keyName, CUSTOM_CONTENT_PROVIDERS_SETTING_KEY);
    assert.equal(savedSettings[0].public, 1);
    assert.deepEqual(parseCustomProvidersSetting(savedSettings[0].value), [entry]);

    // Switching to another church unregisters Church A's custom provider
    await CustomProvidersStore.applyChurchCustomProviders("church-b", null);
    assert.equal(getProvider("church-a-custom"), null);
    assert.equal(CustomProvidersStore.isCustomProvider("church-a-custom"), false);

    // Switching back to Church A while offline hydrates from localStorage cache
    globalThis.fetch = (async () => { throw new Error("offline"); }) as typeof fetch;
    await CustomProvidersStore.applyChurchCustomProviders("church-a", savedSettings[0].value);
    const hydrated = getProvider("church-a-custom");
    assert.ok(hydrated);
    const items = await hydrated.browse("/");
    assert.equal(items.length, 1);
    assert.equal(items[0].title, "Welcome");

    // Removing deletes from church settings and unregisters the provider
    await CustomProvidersStore.removeChurchCustomProvider("church-a", "church-a-custom", settingsApi);
    assert.equal(getProvider("church-a-custom"), null);
    assert.deepEqual(parseCustomProvidersSetting(savedSettings[0].value), []);
  });
});
