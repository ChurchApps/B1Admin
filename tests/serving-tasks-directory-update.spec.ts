import { request as pwRequest, type APIRequestContext } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";
import { apiLogin, deletePack, publishPack } from "./helpers/customizations";

// ChurchAppsSupport#1554: a member asking to add a family member can include an email and a photo.
// Staff approving the request create the person with both, and the photo becomes their profile photo.
const API = process.env.API_BASE || "http://localhost:8084";
const CHURCH_ID = "CHU00000001";
const DEMO_PERSON_ID = "PER00000082"; // demo@b1.church
const FIRST = "Zeruiahfamily";
const PHOTO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAIAAAAuKetIAAAAZElEQVR4nO3PUQkAIBTAwBfHOMY2liH8OITBAtzm7PV1wwUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY8dgGMoQDivq/y5gAAAABJRU5ErkJggg==";

const auth = (jwt: string) => ({ headers: { Authorization: "Bearer " + jwt } });

test.describe.serial("Directory update: family member with email and photo", () => {
  let ctx: APIRequestContext;
  let jwt = "";

  const findFamily = async () => ((await (await ctx.get(`${API}/membership/people/search?term=${FIRST}`, auth(jwt))).json()) as any[]) || [];
  const removeFamily = async () => { for (const p of await findFamily()) await ctx.delete(`${API}/membership/people/${p.id}`, auth(jwt)); };

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const login = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
    jwt = (login.userChurches || []).find((c: any) => c.church?.id === CHURCH_ID)?.jwt;
    expect(jwt).toBeTruthy();
    await removeFamily();
  });

  test.afterAll(async () => {
    await removeFamily();
    await ctx.dispose();
  });

  test("shows the requested email and photo, and applies both to the new person", async ({ page }) => {
    const member = { first: FIRST, last: "Approvalson", email: "zeruiah.family@example.com", householdRole: "Child", photo: PHOTO };
    const taskRes = await ctx.post(`${API}/doing/tasks?type=directoryUpdate`, {
      ...auth(jwt),
      data: [
        {
          dateCreated: new Date(),
          associatedWithType: "person",
          associatedWithId: DEMO_PERSON_ID,
          associatedWithLabel: "Demo User",
          createdByType: "person",
          createdById: DEMO_PERSON_ID,
          createdByLabel: "Demo User",
          title: "Profile changes for Demo User",
          status: "Open",
          data: JSON.stringify([{ field: "familyMember", label: "Add Family Member", value: JSON.stringify(member) }])
        }
      ]
    });
    expect(taskRes.ok()).toBeTruthy();
    const task = (await taskRes.json())[0];

    await page.goto("/serving/tasks/" + task.id);
    await expect(page.getByText("Requested Changes", { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/zeruiah\.family@example\.com/)).toBeVisible();
    await expect(page.getByTestId("family-member-photo")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("after.png"), fullPage: true });

    await page.getByRole("button", { name: "Apply" }).click();
    await page.waitForURL(/\/serving\/tasks$/, { timeout: 20000 });

    const [created] = await findFamily();
    expect(created).toBeTruthy();
    const full = await (await ctx.get(`${API}/membership/people/${created.id}`, auth(jwt))).json();
    const me = await (await ctx.get(`${API}/membership/people/${DEMO_PERSON_ID}`, auth(jwt))).json();
    expect(full.householdId).toBe(me.householdId);
    expect(full.contactInfo.email).toBe("zeruiah.family@example.com");
    expect(full.photo).toContain("/membership/people/" + created.id + ".png?dt=");
    const file = await ctx.get(API + "/content" + full.photo);
    expect(file.status()).toBe(200);
  });
});

// A member can request an anniversary change from the app; approving it saves the date.
test.describe.serial("Directory update: anniversary", () => {
  let ctx: APIRequestContext;
  let jwt = "";

  const resetAnniversary = async () => {
    const me = await (await ctx.get(`${API}/membership/people/${DEMO_PERSON_ID}`, auth(jwt))).json();
    // The demo seed has no anniversary.
    await ctx.post(`${API}/membership/people`, { ...auth(jwt), data: [{ ...me, anniversary: null }] });
  };

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const login = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
    jwt = (login.userChurches || []).find((c: any) => c.church?.id === CHURCH_ID)?.jwt;
    expect(jwt).toBeTruthy();
  });

  test.afterAll(async () => {
    await resetAnniversary();
    await ctx.dispose();
  });

  test("shows the requested anniversary and applies it", async ({ page }) => {
    const taskRes = await ctx.post(`${API}/doing/tasks?type=directoryUpdate`, {
      ...auth(jwt),
      data: [
        {
          dateCreated: new Date(),
          associatedWithType: "person",
          associatedWithId: DEMO_PERSON_ID,
          associatedWithLabel: "Demo User",
          createdByType: "person",
          createdById: DEMO_PERSON_ID,
          createdByLabel: "Demo User",
          title: "Profile changes for Demo User",
          status: "Open",
          data: JSON.stringify([{ field: "anniversary", label: "Anniversary", value: "2011-06-18" }])
        }
      ]
    });
    expect(taskRes.ok()).toBeTruthy();
    const task = (await taskRes.json())[0];

    await page.goto("/serving/tasks/" + task.id);
    await expect(page.getByText("Requested Changes", { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("cell", { name: "Anniversary" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "2011-06-18" })).toBeVisible();

    await page.getByRole("button", { name: "Apply" }).click();
    await page.waitForURL(/\/serving\/tasks$/, { timeout: 20000 });

    const me = await (await ctx.get(`${API}/membership/people/${DEMO_PERSON_ID}`, auth(jwt))).json();
    expect(String(me.anniversary).slice(0, 10)).toBe("2011-06-18");
  });
});

// A member can ask to take their photo down from the app (a "photo" change with an empty value); approving it clears the photo.
test.describe.serial("Directory update: remove photo", () => {
  let ctx: APIRequestContext;
  let jwt = "";
  let original: any;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const login = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
    jwt = (login.userChurches || []).find((c: any) => c.church?.id === CHURCH_ID)?.jwt;
    expect(jwt).toBeTruthy();
    original = await (await ctx.get(`${API}/membership/people/${DEMO_PERSON_ID}`, auth(jwt))).json();
    // Give the person a photo to remove.
    await ctx.post(`${API}/membership/people`, { ...auth(jwt), data: [{ ...original, photoUpdated: new Date() }] });
  });

  test.afterAll(async () => {
    const me = await (await ctx.get(`${API}/membership/people/${DEMO_PERSON_ID}`, auth(jwt))).json();
    await ctx.post(`${API}/membership/people`, { ...auth(jwt), data: [{ ...me, photoUpdated: original?.photoUpdated ?? null }] });
    await ctx.dispose();
  });

  test("shows Remove photo and clears the photo when applied", async ({ page }) => {
    const taskRes = await ctx.post(`${API}/doing/tasks?type=directoryUpdate`, {
      ...auth(jwt),
      data: [
        {
          dateCreated: new Date(),
          associatedWithType: "person",
          associatedWithId: DEMO_PERSON_ID,
          associatedWithLabel: "Demo User",
          createdByType: "person",
          createdById: DEMO_PERSON_ID,
          createdByLabel: "Demo User",
          title: "Profile changes for Demo User",
          status: "Open",
          data: JSON.stringify([{ field: "photo", label: "Photo", value: "" }])
        }
      ]
    });
    expect(taskRes.ok()).toBeTruthy();
    const task = (await taskRes.json())[0];

    await page.goto("/serving/tasks/" + task.id);
    await expect(page.getByText("Requested Changes", { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("requested-change-remove-photo")).toHaveText("Remove photo");

    await page.getByRole("button", { name: "Apply" }).click();
    await page.waitForURL(/\/serving\/tasks$/, { timeout: 20000 });

    const me = await (await ctx.get(`${API}/membership/people/${DEMO_PERSON_ID}`, auth(jwt))).json();
    expect(me.photoUpdated ?? null).toBeNull();
  });
});

// ChurchAppsSupport#1905: a member can ask to change a custom field their church opened to members; approving it saves the value.
test.describe.serial("Directory update: custom fields", () => {
  const PACK_ID = "e2e-member-app-fields";
  let ctx: APIRequestContext;
  let jwt = "";
  const taskIds: string[] = [];

  const publish = () => publishPack(ctx, jwt, {
    engine: 1,
    id: PACK_ID,
    name: "E2E member app fields",
    objects: {
      person: {
        fields: [
          { key: "e2e_shirt_size", label: "Shirt Size", type: "select", choices: ["Small", "Medium", "Large"], memberApp: "edit" },
          { key: "e2e_skills", label: "Skills", type: "multiSelect", choices: ["Sound", "Greeting", "Nursery"], memberApp: "edit" },
          { key: "e2e_can_drive", label: "Can Drive", type: "boolean", memberApp: "edit" }
        ]
      }
    }
  });

  const personValues = async (): Promise<Record<string, string>> => {
    const rows: { fieldKey: string; value: string }[] = await (await ctx.get(`${API}/membership/customfieldvalues/person/${DEMO_PERSON_ID}`, auth(jwt))).json();
    return Object.fromEntries(rows.map((r) => [r.fieldKey, r.value]));
  };

  const requestChanges = async (changes: { field: string; label: string; value: unknown }[]): Promise<{ id: string; status: string }> => {
    const res = await ctx.post(`${API}/doing/tasks?type=directoryUpdate`, {
      ...auth(jwt),
      data: [
        {
          dateCreated: new Date(),
          associatedWithType: "person",
          associatedWithId: DEMO_PERSON_ID,
          associatedWithLabel: "Demo User",
          createdByType: "person",
          createdById: DEMO_PERSON_ID,
          createdByLabel: "Demo User",
          title: "Profile changes for Demo User",
          status: "Open",
          data: JSON.stringify(changes)
        }
      ]
    });
    expect(res.ok()).toBeTruthy();
    const [task] = await res.json();
    taskIds.push(task.id);
    return task;
  };

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    jwt = await apiLogin(ctx);
    await deletePack(ctx, jwt, PACK_ID);
    await publish();
  });

  test.afterAll(async () => {
    for (const id of taskIds) await ctx.delete(`${API}/doing/tasks/${id}`, auth(jwt));
    await deletePack(ctx, jwt, PACK_ID);
    await ctx.dispose();
  });

  test("shows the requested custom values and saves them to the person", async ({ page }) => {
    const task = await requestChanges([
      { field: "custom.e2e_shirt_size", label: "Shirt Size", value: "Medium" },
      { field: "custom.e2e_skills", label: "Skills", value: ["Sound", "Nursery"] },
      { field: "custom.e2e_can_drive", label: "Can Drive", value: true }
    ]);
    await page.goto("/serving/tasks/" + task.id);
    await expect(page.getByText("Requested Changes", { exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("row", { name: "Shirt Size Medium" })).toBeVisible();
    await expect(page.getByRole("row", { name: "Skills Sound, Nursery" })).toBeVisible();
    await expect(page.getByRole("row", { name: "Can Drive Yes" })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("custom-fields.png") });

    await page.getByRole("button", { name: "Apply" }).click();
    await page.waitForURL(/\/serving\/tasks$/, { timeout: 20000 });
    expect(await personValues()).toMatchObject({ e2e_shirt_size: "Medium", e2e_skills: "[\"Sound\",\"Nursery\"]", e2e_can_drive: "true" });
  });

  test("keeps the request open when a custom field can no longer be saved", async ({ page }) => {
    const task = await requestChanges([{ field: "custom.e2e_shirt_size", label: "Shirt Size", value: "Large" }]);
    await page.goto("/serving/tasks/" + task.id);
    await expect(page.getByText("Requested Changes", { exact: true })).toBeVisible({ timeout: 15000 });
    // The field is deleted while the request waits.
    await deletePack(ctx, jwt, PACK_ID);
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByTestId("requested-changes-error")).toContainText("e2e_shirt_size", { timeout: 15000 });
    const saved = await (await ctx.get(`${API}/doing/tasks/${task.id}`, auth(jwt))).json();
    expect(saved.status).toBe("Open");
  });
});
