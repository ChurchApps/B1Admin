import { expect, type APIRequestContext } from "@playwright/test";

// Api helpers for specs that need custom fields: a field is defined by publishing a small customization pack
// (objects.<entity>.fields) and appears only where the pack's JSON places it. Packs are church-wide while they exist,
// so each spec uses its own disposable pack id and deletes it (purging its fields and values) before and after.
export const API = process.env.API_BASE || "http://localhost:8084";

interface LoginBody { userChurches?: { jwt?: string; church?: { id?: string } }[] }
interface FieldRow { id: string; packId?: string | null }

export const apiAuth = (jwt: string) => ({ headers: { Authorization: "Bearer " + jwt } });

export async function apiLogin(api: APIRequestContext): Promise<string> {
  const res = await api.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  expect(res.ok()).toBeTruthy();
  const body: LoginBody = await res.json();
  const uc = (body.userChurches || []).find((c) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
  expect(uc?.jwt).toBeTruthy();
  return uc?.jwt as string;
}

/** Publishes (or republishes) a pack; its fields sync into customFields as source "manifest". */
export async function publishPack(api: APIRequestContext, jwt: string, manifest: { id: string } & Record<string, unknown>) {
  const res = await api.post(`${API}/membership/customizations/publish`, { ...apiAuth(jwt), data: { manifest } });
  expect(res.status(), `publish ${manifest.id}: ${await res.text()}`).toBe(200);
}

/** Deletes a pack and purges every field it defined, values included. Safe to call when the pack doesn't exist. */
export async function deletePack(api: APIRequestContext, jwt: string, packId: string) {
  await api.delete(`${API}/membership/customizations/${packId}`, apiAuth(jwt)).catch(() => { });
  const res = await api.get(`${API}/membership/customfields?includeArchived=true`, apiAuth(jwt)).catch((): null => null);
  const fields: FieldRow[] = res?.ok() ? await res.json() : [];
  for (const f of Array.isArray(fields) ? fields : []) {
    if (f.packId === packId) await api.delete(`${API}/membership/customfields/${f.id}?purge=true`, apiAuth(jwt)).catch(() => { });
  }
}
