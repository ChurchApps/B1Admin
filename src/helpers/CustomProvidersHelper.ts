import { ApiHelper } from "@churchapps/apphelper";
import { type GenericSettingInterface } from "@churchapps/helpers";
import { type ManifestProvider } from "@churchapps/content-providers";
import {
  CUSTOM_CONTENT_PROVIDERS_SETTING_KEY,
  CustomProvidersStore,
  parseCustomProvidersSetting,
  type CustomContentProviderEntry,
  type SettingsApiAdapter
} from "./customProvidersCore";

export {
  CUSTOM_CONTENT_PROVIDERS_SETTING_KEY,
  parseCustomProvidersSetting,
  type CustomContentProviderEntry
};

const membershipSettingsApi: SettingsApiAdapter = {
  loadAll: () => ApiHelper.get("/settings", "MembershipApi") as Promise<GenericSettingInterface[]>,
  save: (settings) => ApiHelper.post("/settings", settings, "MembershipApi")
};

export class CustomProvidersHelper {
  static isBundledProvider(providerId: string): boolean {
    return CustomProvidersStore.isBundledProvider(providerId);
  }

  static isCustomProvider(providerId: string): boolean {
    return CustomProvidersStore.isCustomProvider(providerId);
  }

  static shouldRunClientSide(providerId: string): boolean {
    return CustomProvidersStore.shouldRunClientSide(providerId);
  }

  static getChurchCustomProviders(): CustomContentProviderEntry[] {
    return CustomProvidersStore.getChurchCustomProviders();
  }

  static getLoadError(url: string): string | undefined {
    return CustomProvidersStore.getLoadError(url);
  }

  static syncOfficialProviders(): void {
    CustomProvidersStore.syncOfficialProviders();
  }

  static applyChurchCustomProviders(churchId: string, rawSetting?: string | null): Promise<CustomContentProviderEntry[]> {
    return CustomProvidersStore.applyChurchCustomProviders(churchId, rawSetting);
  }

  static addChurchCustomProvider(
    churchId: string,
    rawUrl: string
  ): Promise<{ entry: CustomContentProviderEntry; provider: ManifestProvider }> {
    return CustomProvidersStore.addChurchCustomProvider(churchId, rawUrl, membershipSettingsApi);
  }

  static refreshChurchCustomProvider(churchId: string, id: string): Promise<CustomContentProviderEntry> {
    return CustomProvidersStore.refreshChurchCustomProvider(churchId, id, membershipSettingsApi);
  }

  static removeChurchCustomProvider(churchId: string, id: string): Promise<CustomContentProviderEntry[]> {
    return CustomProvidersStore.removeChurchCustomProvider(churchId, id, membershipSettingsApi);
  }
}
