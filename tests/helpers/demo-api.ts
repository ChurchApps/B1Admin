import type { LoginResponseInterface } from "@churchapps/helpers";
import { expect, type APIRequestContext } from "@playwright/test";

export const API = process.env.API_BASE || "http://localhost:8084";

export interface DemoAuth {
  headers: { Authorization: string };
}

export async function demoAuth(ctx: APIRequestContext): Promise<DemoAuth> {
  const response = await ctx.post(API + "/membership/users/login", { data: { email: "demo@b1.church", password: "password" } });
  expect(response.ok()).toBeTruthy();
  const { userChurches }: LoginResponseInterface = await response.json();
  const church = userChurches?.find((c) => c.church?.id === "CHU00000001") || userChurches?.[0];
  if (!church?.jwt) throw new Error("Demo login returned no church token");
  return { headers: { Authorization: "Bearer " + church.jwt } };
}
