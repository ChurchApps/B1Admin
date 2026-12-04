import { type GenericSettingInterface } from "@churchapps/helpers";
import {
  DEFAULT_MANIFEST_INDEX_URL,
  fetchProviderConfig,
  getAllProviders,
  getProvider,
  hydrateCachedProviders,
  registerProviderFromConfig,
  syncProviders,
  unregisterProvider,
  type ManifestProvider,
  type ProviderManifest
} from "@churchapps/content-providers";

export const CUSTOM_CONTENT_PROVIDERS_SETTING_KEY = "customContentProviders";

export interface CustomContentProviderEntry {
  id: string;
  name: string;
  url: string;
}

export interface SettingsApiAdapter {
  loadAll(): Promise<GenericSettingInterface[]>;
  save(settings: GenericSettingInterface[]): Promise<unknown>;
}

interface CachedCustomManifest {
  id: string;
  name: string;
  url: string;
  manifest: ProviderManifest;
  datasets: Record<string, unknown>;
  updatedAt: number;
}

// Snapshot the provider IDs bundled at build time before any remote sync or custom provider registration runs.
const BUNDLED_PROVIDER_IDS = new Set<string>(getAllProviders().map((p) => p.id));

let officialSyncStarted = false;
let activeChurchId: string | null = null;
let churchEntries: CustomContentProviderEntry[] = [];
let churchCustomIds = new Set<string>();
const failedCustomUrls = new Map<string, string>();

const cacheKeyForChurch = (churchId: string) => `b1admin:custom-content-providers:${churchId}:v1`;

function readLocalCache(churchId: string): Record<string, CachedCustomManifest> {
  try {
    const ls = typeof globalThis !== "undefined" ? (globalThis as { localStorage?: Storage }).localStorage : undefined;
    const raw = ls?.getItem(cacheKeyForChurch(churchId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalCache(churchId: string, cache: Record<string, CachedCustomManifest>): void {
  try {
    const ls = typeof globalThis !== "undefined" ? (globalThis as { localStorage?: Storage }).localStorage : undefined;
    ls?.setItem(cacheKeyForChurch(churchId), JSON.stringify(cache));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function parseCustomProvidersSetting(raw?: string | null): CustomContentProviderEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: CustomContentProviderEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const id = typeof item.id === "string" ? item.id.trim() : "";
      const url = typeof item.url === "string" ? item.url.trim() : "";
      const name = typeof item.name === "string" && item.name.trim() ? item.name.trim() : id;
      if (!id || !url.startsWith("https://") || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, name, url });
    }
    return out;
  } catch {
    return [];
  }
}

export class CustomProvidersStore {
  static isBundledProvider(providerId: string): boolean {
    return BUNDLED_PROVIDER_IDS.has(providerId);
  }

  static isCustomProvider(providerId: string): boolean {
    return churchCustomIds.has(providerId);
  }

  /**
   * True when a provider is custom to this church or came from remote manifest sync rather than
   * being bundled in the server build (so calls should execute client-side instead of via DoingApi's proxy).
   */
  static shouldRunClientSide(providerId: string): boolean {
    return churchCustomIds.has(providerId) || !BUNDLED_PROVIDER_IDS.has(providerId);
  }

  static getChurchCustomProviders(): CustomContentProviderEntry[] {
    return [...churchEntries];
  }

  static getLoadError(url: string): string | undefined {
    return failedCustomUrls.get(url);
  }

  static syncOfficialProviders(indexUrlOverride?: string): void {
    if (officialSyncStarted) return;
    officialSyncStarted = true;
    hydrateCachedProviders().catch(() => {});
    const envUrl = (import.meta as { env?: Record<string, string> }).env?.VITE_PROVIDER_INDEX_URL;
    // Default to the same-origin copy of the package's manifests (copied to public/providers/v1 on install):
    // admin.freeplay.church sends no CORS headers, so the cross-origin DEFAULT_MANIFEST_INDEX_URL can't be read here.
    const sameOrigin = typeof window !== "undefined" ? `${window.location.origin}/providers/v1/index.json` : DEFAULT_MANIFEST_INDEX_URL;
    const indexUrl = indexUrlOverride || envUrl || sameOrigin;
    syncProviders({ indexUrl, timeoutMs: 8000 }).catch(() => {});
  }

  static async applyChurchCustomProviders(churchId: string, rawSetting?: string | null): Promise<CustomContentProviderEntry[]> {
    this.syncOfficialProviders();

    const nextEntries = parseCustomProvidersSetting(rawSetting);
    const nextIds = new Set(nextEntries.map((e) => e.id));

    for (const prevId of churchCustomIds) {
      if (!nextIds.has(prevId) && !BUNDLED_PROVIDER_IDS.has(prevId)) {
        unregisterProvider(prevId);
      }
    }

    activeChurchId = churchId;
    churchEntries = nextEntries;
    churchCustomIds = nextIds;
    failedCustomUrls.clear();

    if (nextEntries.length === 0) return [];

    const cache = readLocalCache(churchId);
    for (const entry of nextEntries) {
      const cached = cache[entry.id];
      if (cached?.manifest && cached.url === entry.url) {
        try {
          registerProviderFromConfig(cached.manifest, { datasets: cached.datasets || {} });
        } catch {
          // Will re-fetch below
        }
      }
    }

    const nextCache: Record<string, CachedCustomManifest> = {};
    await Promise.all(nextEntries.map(async (entry) => {
      try {
        const fetched = await fetchProviderConfig(entry.url, { allowUnverified: true });
        if (activeChurchId !== churchId) return;
        nextCache[fetched.manifest.id] = {
          id: fetched.manifest.id,
          name: fetched.manifest.name,
          url: entry.url,
          manifest: fetched.manifest,
          datasets: fetched.datasets,
          updatedAt: Date.now()
        };
        failedCustomUrls.delete(entry.url);
      } catch (err) {
        if (activeChurchId !== churchId) return;
        failedCustomUrls.set(entry.url, err instanceof Error ? err.message : "Failed to load provider");
        if (cache[entry.id]) nextCache[entry.id] = cache[entry.id];
      }
    }));

    if (activeChurchId === churchId) writeLocalCache(churchId, nextCache);
    return [...churchEntries];
  }

  static async addChurchCustomProvider(
    churchId: string,
    rawUrl: string,
    settingsApi: SettingsApiAdapter
  ): Promise<{ entry: CustomContentProviderEntry; provider: ManifestProvider }> {
    const url = rawUrl.trim();
    if (!url) throw new Error("Please enter a provider JSON URL.");
    if (!url.startsWith("https://")) throw new Error("Provider URL must start with https://");
    try {
      new URL(url);
    } catch {
      throw new Error("Please enter a valid HTTPS URL.");
    }

    const fetched = await fetchProviderConfig(url, { allowUnverified: true });
    const entry: CustomContentProviderEntry = {
      id: fetched.manifest.id,
      name: fetched.manifest.name,
      url
    };

    const allSettings = await settingsApi.loadAll();
    const existingSetting = (allSettings || []).find((s) => s.keyName === CUSTOM_CONTENT_PROVIDERS_SETTING_KEY) || null;
    const current = parseCustomProvidersSetting(existingSetting?.value);
    const updated = [...current.filter((item) => item.id !== entry.id && item.url !== url), entry];

    const settingToSave: GenericSettingInterface = existingSetting
      ? { ...existingSetting, public: 1, value: JSON.stringify(updated) }
      : { churchId, keyName: CUSTOM_CONTENT_PROVIDERS_SETTING_KEY, public: 1, value: JSON.stringify(updated) };
    await settingsApi.save([settingToSave]);

    const cache = readLocalCache(churchId);
    cache[entry.id] = {
      id: entry.id,
      name: entry.name,
      url,
      manifest: fetched.manifest,
      datasets: fetched.datasets,
      updatedAt: Date.now()
    };
    writeLocalCache(churchId, cache);

    activeChurchId = churchId;
    churchEntries = updated;
    churchCustomIds = new Set(updated.map((e) => e.id));
    failedCustomUrls.delete(url);

    return { entry, provider: fetched.provider };
  }

  static async refreshChurchCustomProvider(
    churchId: string,
    id: string,
    settingsApi: SettingsApiAdapter
  ): Promise<CustomContentProviderEntry> {
    const existing = churchEntries.find((e) => e.id === id);
    if (!existing) throw new Error("Custom provider not found.");
    const { entry } = await this.addChurchCustomProvider(churchId, existing.url, settingsApi);
    return entry;
  }

  static async removeChurchCustomProvider(
    churchId: string,
    id: string,
    settingsApi: SettingsApiAdapter
  ): Promise<CustomContentProviderEntry[]> {
    const allSettings = await settingsApi.loadAll();
    const existingSetting = (allSettings || []).find((s) => s.keyName === CUSTOM_CONTENT_PROVIDERS_SETTING_KEY) || null;
    const current = parseCustomProvidersSetting(existingSetting?.value);
    const removed = current.find((item) => item.id === id);
    const updated = current.filter((item) => item.id !== id);

    if (existingSetting) {
      const settingToSave: GenericSettingInterface = {
        ...existingSetting,
        public: 1,
        value: JSON.stringify(updated)
      };
      await settingsApi.save([settingToSave]);
    }

    const cache = readLocalCache(churchId);
    delete cache[id];
    writeLocalCache(churchId, cache);

    if (removed) failedCustomUrls.delete(removed.url);
    activeChurchId = churchId;
    churchEntries = updated;
    churchCustomIds = new Set(updated.map((e) => e.id));

    if (!BUNDLED_PROVIDER_IDS.has(id) && getProvider(id)) {
      unregisterProvider(id);
    }

    return [...churchEntries];
  }
}
