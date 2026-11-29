import { getProvider, TokenHelper } from "@churchapps/content-providers";
import { ApiHelper } from "@churchapps/apphelper";
import type { ContentProviderAuthData } from "@churchapps/content-providers";
import type { ContentProviderAuthInterface } from "./Interfaces";
import { CustomProvidersHelper } from "./CustomProvidersHelper";

export class ContentProviderAuthHelper {
  // Convert DB record to ContentProviderAuthData format
  private static toAuthData(record: ContentProviderAuthInterface): ContentProviderAuthData | null {
    if (!record.accessToken) return null;

    // Calculate created_at and expires_in from expiresAt
    // We need these for isAuthValid/isTokenExpired checks
    const now = Math.floor(Date.now() / 1000);
    let createdAt = now;
    let expiresIn = 3600; // Default 1 hour

    if (record.expiresAt) {
      const expiresAtTimestamp = Math.floor(new Date(record.expiresAt).getTime() / 1000);
      // Estimate created_at as 12 hours before expiry (typical token lifetime)
      // This gives us a reasonable expires_in value
      expiresIn = Math.max(expiresAtTimestamp - now, 0);
      createdAt = now; // Set created_at to now, expires_in to remaining time
    }

    return {
      access_token: record.accessToken,
      refresh_token: record.refreshToken || "",
      token_type: record.tokenType || "Bearer",
      created_at: createdAt,
      expires_in: expiresIn,
      scope: record.scope || ""
    };
  }

  static async getAuth(ministryId: string, providerId: string): Promise<ContentProviderAuthData | null> {
    try {
      const record = await ApiHelper.get(`/contentProviderAuths/ministry/${ministryId}/${providerId}`, "DoingApi");
      return record ? this.toAuthData(record) : null;
    } catch {
      return null;
    }
  }

  static async storeAuth(ministryId: string, providerId: string, auth: ContentProviderAuthData): Promise<void> {
    const expiresAt = new Date((auth.created_at + auth.expires_in) * 1000);
    await ApiHelper.post("/contentProviderAuths", [
      {
        ministryId,
        providerId,
        accessToken: auth.access_token,
        refreshToken: auth.refresh_token,
        tokenType: auth.token_type,
        expiresAt,
        scope: auth.scope
      }
    ], "DoingApi");
  }

  // Server-side PKCE exchange: token endpoint needs the client_secret (Api-only) and sends no CORS headers.
  static async exchangeCode(ministryId: string, providerId: string, code: string, codeVerifier: string, redirectUri: string): Promise<boolean> {
    try {
      const result = await ApiHelper.post("/contentProviderAuths/exchange", { ministryId, providerId, code, codeVerifier, redirectUri }, "DoingApi");
      return !result?.error;
    } catch {
      return false;
    }
  }

  static async removeAuth(authId: string): Promise<void> {
    await ApiHelper.delete(`/contentProviderAuths/${authId}`, "DoingApi");
  }

  static async getLinkedProviders(ministryId: string): Promise<ContentProviderAuthInterface[]> {
    try {
      return await ApiHelper.get(`/contentProviderAuths/ministry/${ministryId}`, "DoingApi");
    } catch {
      return [];
    }
  }

  static async getValidAuth(ministryId: string, providerId: string): Promise<ContentProviderAuthData | null> {
    const auth = await this.getAuth(ministryId, providerId);
    if (!auth) return null;

    const provider = getProvider(providerId);
    if (!provider) return null;

    const tokenHelper = new TokenHelper();
    if (tokenHelper.isAuthValid(auth)) return auth;

    try {
      if (CustomProvidersHelper.shouldRunClientSide(providerId)) {
        const refreshed = await tokenHelper.refreshToken(provider.config, auth);
        if (refreshed) {
          await this.storeAuth(ministryId, providerId, refreshed);
          return refreshed;
        }
        return null;
      }
      const record = await ApiHelper.post("/contentProviderAuths/refresh", { ministryId, providerId }, "DoingApi");
      return record ? this.toAuthData(record) : null;
    } catch {
      return null;
    }
  }

  static async isLinked(ministryId: string, providerId: string): Promise<boolean> {
    const auth = await this.getAuth(ministryId, providerId);
    return auth !== null;
  }
}
