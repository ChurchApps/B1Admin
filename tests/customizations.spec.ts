import { test, expect, request as pwRequest, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { login } from "./helpers/auth";
import { STORAGE_STATE_PATH } from "./global-setup";

// Church customization packs end to end: the Settings editor (validation, starter packs, upload, documentation
// link), manifest-synced custom fields on several object types that show up only where the JSON places them,
// person/fund/group slots, customizable tables, versions and rollback, Safe Mode, and disabling/deleting a pack
// without losing saved values. Customizations replaced Settings → Custom Fields: that section and its auto-listed
// person fields are gone, its old addresses land on Customizations, and the Titles list lives there now.
//
// Isolation: everything runs on a disposable person, fund and group created through the Api here, and the three
// packs this spec publishes (plus their fields) are deleted and purged before and after the run. Pack versions keep counting across deletes, so versions are read from the Api instead
// of assuming v1. Packs are church-wide while they exist: other specs running at the same time can see the extra
// person/fund columns and cards for the few minutes this spec runs.
const API = process.env.API_BASE || "http://localhost:8084";
const TS = Date.now();

const BG = "background-checks";
const GL = "accounting-gl-codes";
const CUSTOM = "zz-e2e-custom";
const PACK_IDS = [BG, GL, CUSTOM];
const DOCS_URL = "https://github.com/ChurchApps/Packages/blob/main/customizations/CUSTOMIZATIONS.md";

const PERSON_FIRST = "Zz";
const PERSON_LAST = `Customizer${TS}`;
const PERSON_EMAIL = `zz.customizer.${TS}+bg@example.com`;
const FUND_NAME = `Zz Custom Fund ${TS}`;
const GROUP_NAME = `Zz Custom Group ${TS}`;

// A hand-written pack covering what the starters don't: group fields (edited on group.edit, shown in a header badge
// and an ordered card), openModal, copyToClipboard, a custom view, section ordering, a person.edit field override and
// an edit-screen slot. Every field is placed explicitly: pack fields never render anywhere on their own.
const CUSTOM_MANIFEST = {
  engine: 1,
  id: CUSTOM,
  name: "Zz E2E Custom Pack",
  description: "Playwright fixture pack (tests/customizations.spec.ts). Safe to delete.",
  version: "1.0.0",
  objects: {
    person: { fields: [{ key: "zz_shirt_size", label: "Zz Shirt Size", type: "select", choices: ["Small", "Medium", "Large"], sort: 50 }] },
    group: {
      fields: [
        { key: "zz_room_code", label: "Zz Room Code", type: "text", sort: 50 },
        { key: "zz_childcare", label: "Zz Childcare", type: "boolean", defaultValue: false, sort: 51 }
      ]
    }
  },
  screens: {
    "person.overview": {
      slots: {
        "identity.actions": [
          { type: "action", id: "zz-copy-name", label: "Zz Copy Name", variant: "text", action: "copyToClipboard", text: "{person.name.display}" },
          {
            type: "action",
            id: "zz-shirt-modal",
            label: "Zz Shirt Size",
            variant: "outlined",
            action: "openModal",
            modal: { title: "Zz Shirt for {person.name.display}", blocks: [{ type: "form", id: "zz-shirt-form", submitLabel: "Save Shirt", fields: [{ bind: "custom.zz_shirt_size", input: "select" }] }] }
          }
        ],
        "identity.details": [{ type: "text", label: "Zz Shirt", bind: "custom.zz_shirt_size", showIf: "isNotEmpty(custom.zz_shirt_size)" }]
      },
      customViews: [{ id: "zz-view", label: "Zz Custom View", icon: "Shield", blocks: [{ type: "alert", id: "zz-view-alert", severity: "info", title: "Zz Custom View", text: "Shirt size: {custom.zz_shirt_size}" }] }]
    },
    "person.edit": {
      fieldOverrides: { "person.nametagNotes": { label: "Zz Badge Notes", helperText: "Printed on the name tag" } },
      slots: { "after.demographics": [{ bind: "custom.zz_shirt_size", input: "select", grid: { xs: 12, sm: 6 } }] }
    },
    "group.edit": {
      slots: {
        "fields.extra": [
          { bind: "custom.zz_room_code", input: "text", grid: { xs: 12, sm: 6 } },
          { bind: "custom.zz_childcare", input: "switch", grid: { xs: 12, sm: 6 } }
        ]
      }
    },
    "group.overview": {
      sections: { order: ["custom:zz-group-card", "members"] },
      slots: {
        "header.badges": [{ type: "badge", bind: "custom.zz_room_code", showIf: "isNotEmpty(custom.zz_room_code)", defaultColor: "info" }],
        "overview.sections": [
          {
            id: "zz-group-card",
            type: "card",
            title: "Zz Group Details",
            icon: "MenuBook",
            children: [
              {
                type: "keyValueGrid",
                columns: 2,
                items: [
                  { type: "text", label: "Room", bind: "custom.zz_room_code", emptyText: "Not set" },
                  { type: "boolean", label: "Childcare", bind: "custom.zz_childcare", trueLabel: "Provided", falseLabel: "Not provided" }
                ]
              }
            ]
          }
        ]
      }
    }
  }
};

// Fails validation twice: a javascript: URL and an https host that isn't in allowedHosts.
const UNSAFE_MANIFEST = {
  engine: 1,
  id: "zz-e2e-unsafe",
  name: "Zz Unsafe",
  screens: {
    "person.overview": {
      slots: {
        "identity.actions": [
          { type: "action", label: "Bad Script", action: "openUrl", url: "javascript:alert(1)" },
          { type: "action", label: "Bad Host", action: "openUrl", url: "https://evil.example.com/x/{person.id}", target: "_blank" }
        ]
      }
    }
  }
};

// ---------------------------------------------------------------------------------------------------------------
// Api helpers
// ---------------------------------------------------------------------------------------------------------------

// Api row shapes this spec reads.
interface PackRow { packId: string; name?: string; version: number | string; enabled?: boolean; manifestJson: string }
interface FieldRow { id: string; entityType: string; keyName: string; name: string; fieldType: string; source?: string; packId?: string | null; archived?: boolean }
interface ValueRow { fieldKey: string; value: string }
interface LoginBody { userChurches?: { jwt?: string; church?: { id?: string } }[] }

const auth = (jwt: string) => ({ headers: { Authorization: "Bearer " + jwt } });

async function apiLogin(api: APIRequestContext): Promise<string> {
  const res = await api.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  expect(res.ok()).toBeTruthy();
  const body: LoginBody = await res.json();
  const uc = (body.userChurches || []).find((c) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
  expect(uc?.jwt).toBeTruthy();
  return uc?.jwt as string;
}

const first = <T>(body: T | T[]): T => (Array.isArray(body) ? body[0] : body);

async function getJson<T>(api: APIRequestContext, jwt: string, path: string): Promise<T> {
  const res = await api.get(API + path, auth(jwt));
  expect(res.ok(), `GET ${path} → ${res.status()}`).toBeTruthy();
  return res.json();
}

async function packVersions(api: APIRequestContext, jwt: string, packId: string): Promise<PackRow[]> {
  const res = await api.get(`${API}/membership/customizations/${packId}/history`, auth(jwt));
  if (!res.ok()) return [];
  const rows = await res.json();
  return Array.isArray(rows) ? rows : [];
}

async function maxPackVersion(api: APIRequestContext, jwt: string, packId: string): Promise<number> {
  return Math.max(0, ...(await packVersions(api, jwt, packId)).map((r) => Number(r.version) || 0));
}

async function customValues(api: APIRequestContext, jwt: string, entityType: string, entityId: string): Promise<Record<string, string>> {
  const rows = await getJson<ValueRow[]>(api, jwt, `/membership/customfieldvalues/${entityType}/${entityId}`);
  const map: Record<string, string> = {};
  for (const r of Array.isArray(rows) ? rows : []) map[r.fieldKey] = r.value;
  return map;
}

// Deletes this spec's packs (soft: history stays, which is why versions are read from the Api) and purges every
// field they owned, values included.
async function cleanupCustomizations(api: APIRequestContext, jwt: string) {
  for (const packId of PACK_IDS) await api.delete(`${API}/membership/customizations/${packId}`, auth(jwt)).catch(() => { });
  const res = await api.get(`${API}/membership/customfields?includeArchived=true`, auth(jwt)).catch((): null => null);
  const fields: FieldRow[] = res?.ok() ? await res.json() : [];
  for (const f of Array.isArray(fields) ? fields : []) {
    if (f.packId && PACK_IDS.includes(f.packId)) {
      await api.delete(`${API}/membership/customfields/${f.id}?purge=true`, auth(jwt)).catch(() => { });
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------------------------------------------

// MUI select whose data-testid sits on the hidden native input (CustomFieldInput): open its combobox sibling.
async function pickCustomSelect(scope: Page | Locator, page: Page, inputTestId: string, option: string) {
  await scope.getByTestId(inputTestId).locator("..").getByRole("combobox").click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
}

// MUI TextField select whose data-testid sits on the root.
async function pickRootSelect(page: Page, rootTestId: string, optionTestId: string) {
  await page.getByTestId(rootTestId).getByRole("combobox").click();
  await page.getByTestId(optionTestId).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
}

const isCustomValuesSave = (r: { url: () => string; request: () => { method: () => string } }) =>
  r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/customfieldvalues");

const toast = (page: Page) => page.getByTestId("customization-toast");

async function readClipboard(page: Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText());
}

async function openedUrls(page: Page): Promise<string[][]> {
  return page.evaluate(() => (window as unknown as { __openedUrls?: string[][] }).__openedUrls || []);
}

// ---------------------------------------------------------------------------------------------------------------

test.describe.serial("Church customizations", () => {
  // Every step builds on the packs and values saved by the ones before it; a retry would publish extra versions.
  test.describe.configure({ retries: 0 });

  let page: Page;
  let api: APIRequestContext;
  let jwt: string;
  let personId = "";
  let personName = "";
  let fundId = "";
  let groupId = "";
  // First version this run publishes of background-checks (versions survive deletes, so it isn't always 1).
  let bgV1 = 0;

  const gotoSettingsCustomizations = async () => {
    await page.goto("/settings#customizations");
    await expect(page.getByTestId("customizations-section")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("add-customization-pack-btn")).toBeVisible();
  };

  const gotoPerson = async (query = "") => {
    await page.goto(`/people/${personId}${query}`);
    await expect(page.locator("#page-header-title")).toHaveText(personName, { timeout: 15000 });
  };

  const openAddPack = async () => {
    await page.getByTestId("add-customization-pack-btn").click();
    const dialog = page.getByTestId("customization-editor-dialog");
    await expect(dialog).toBeVisible();
    return dialog;
  };

  const publishFromDialog = async (dialog: Locator) => {
    const publishBtn = dialog.getByTestId("publish-customization-btn");
    await expect(publishBtn).toBeEnabled({ timeout: 10000 });
    const published = page.waitForResponse((r) => r.url().includes("/customizations/publish") && r.request().method() === "POST", { timeout: 15000 });
    await publishBtn.click();
    expect((await published).status()).toBe(200);
    await expect(dialog).toBeHidden({ timeout: 10000 });
  };

  const publishStarter = async (starterId: string) => {
    const dialog = await openAddPack();
    await pickRootSelect(page, "starter-pack-select", `starter-pack-option-${starterId}`);
    await expect(dialog.getByTestId("customization-json-input")).toHaveValue(new RegExp(`"id": "${starterId}"`));
    await expect(dialog.getByTestId("customization-validation-ok")).toBeVisible({ timeout: 10000 });
    await publishFromDialog(dialog);
  };

  test.beforeAll(async ({ browser }) => {
    api = await pwRequest.newContext();
    jwt = await apiLogin(api);
    await cleanupCustomizations(api, jwt);

    const person = first(await (await api.post(`${API}/membership/people`, { ...auth(jwt), data: [{ name: { first: PERSON_FIRST, last: PERSON_LAST }, contactInfo: { email: PERSON_EMAIL }, membershipStatus: "Visitor" }] })).json());
    personId = person.id;
    expect(personId).toBeTruthy();
    personName = (await getJson<{ name?: { display?: string } }>(api, jwt, `/membership/people/${personId}`)).name?.display || `${PERSON_FIRST} ${PERSON_LAST}`;

    const fund = first(await (await api.post(`${API}/giving/funds`, { ...auth(jwt), data: [{ name: FUND_NAME, taxDeductible: true }] })).json());
    fundId = fund.id;
    expect(fundId).toBeTruthy();

    const group = first(await (await api.post(`${API}/membership/groups`, { ...auth(jwt), data: [{ name: GROUP_NAME, categoryName: "Zz Customizations", tags: "standard" }] })).json());
    groupId = group.id;
    expect(groupId).toBeTruthy();

    bgV1 = (await maxPackVersion(api, jwt, BG)) + 1;

    const context = await browser.newContext({ storageState: STORAGE_STATE_PATH, permissions: ["clipboard-read", "clipboard-write"] });
    page = await context.newPage();
    // openUrl actions call window.open(url, "_blank", "noopener,noreferrer"); record the calls instead of leaving the app.
    await page.addInitScript(() => {
      const w = window as unknown as { __openedUrls: unknown[][]; open: (...args: unknown[]) => null };
      w.__openedUrls = [];
      w.open = (...args: unknown[]) => { w.__openedUrls.push(args); return null; };
    });
    await login(page);
  });

  test.afterAll(async () => {
    await page?.context().close();
    if (api && jwt) {
      await cleanupCustomizations(api, jwt);
      if (personId) await api.delete(`${API}/membership/people/${personId}`, auth(jwt)).catch(() => { });
      if (fundId) await api.delete(`${API}/giving/funds/${fundId}`, auth(jwt)).catch(() => { });
      if (groupId) await api.delete(`${API}/membership/groups/${groupId}`, auth(jwt)).catch(() => { });
    }
    await api?.dispose();
  });

  // -------------------------------------------------------------------------------------------------------------
  // 1. Settings → Customizations: editor, validation, starter packs
  // -------------------------------------------------------------------------------------------------------------

  test("invalid JSON shows a parse error and blocks Publish", async () => {
    await gotoSettingsCustomizations();
    const dialog = await openAddPack();
    await dialog.getByTestId("customization-json-input").fill('{ "engine": 1, "id": "zz-broken", ');
    const errors = dialog.getByTestId("customization-validation-errors");
    await expect(errors).toBeVisible({ timeout: 5000 });
    await expect(errors).toContainText("Invalid JSON");
    await expect(errors.getByTestId("customization-validation-error").first()).toContainText("$");
    await expect(dialog.getByTestId("customization-validation-ok")).toHaveCount(0);
    await expect(dialog.getByTestId("publish-customization-btn")).toBeDisabled();
    await expect(dialog.getByTestId("customization-format-json-btn")).toBeDisabled();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
  });

  test("an unsafe javascript: URL and an unlisted host are caught at their JSON paths", async () => {
    const dialog = await openAddPack();
    await dialog.getByTestId("customization-json-input").fill(JSON.stringify(UNSAFE_MANIFEST, null, 2));
    const errors = dialog.getByTestId("customization-validation-errors");
    await expect(errors).toBeVisible({ timeout: 5000 });
    await expect(errors).toContainText("2 error(s)");
    const items = errors.getByTestId("customization-validation-error");
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText("screens['person.overview'].slots['identity.actions'][0].url");
    await expect(items.nth(0)).toContainText("\"javascript:\" URLs aren't allowed");
    await expect(items.nth(1)).toContainText("screens['person.overview'].slots['identity.actions'][1].url");
    await expect(items.nth(1)).toContainText("host \"evil.example.com\" isn't in allowedHosts");
    await expect(dialog.getByTestId("customization-impact-summary")).toHaveCount(0);
    await expect(dialog.getByTestId("publish-customization-btn")).toBeDisabled();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
  });

  test("the background-checks starter validates, summarizes its impact and publishes", async () => {
    const dialog = await openAddPack();
    await pickRootSelect(page, "starter-pack-select", `starter-pack-option-${BG}`);
    await expect(dialog.getByTestId("customization-validation-ok")).toBeVisible({ timeout: 5000 });
    await expect(dialog.getByTestId("customization-validation-errors")).toHaveCount(0);
    const impact = dialog.getByTestId("customization-impact-summary");
    await expect(impact).toContainText("+3 custom fields on Person");
    await expect(impact).toContainText("Customizes Person record");
    await expect(impact).toContainText("section layout");
    await expect(impact).toContainText("People directory table: +2 columns");
    await expect(impact).toContainText("2 link/buttons in total");
    await publishFromDialog(dialog);

    await expect(toast(page)).toContainText(`Published Child Safety & Background Checks (v${bgV1}).`);
    const row = page.getByTestId(`pack-row-${BG}`);
    await expect(row).toBeVisible();
    await expect(page.getByTestId(`pack-version-${BG}`)).toHaveText(`v${bgV1}`);
    await expect(page.getByTestId(`pack-toggle-${BG}`)).toBeChecked();
  });

  test("the published pack survives a reload and is stored in the database", async () => {
    await page.reload();
    await expect(page.getByTestId(`pack-row-${BG}`)).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId(`pack-version-${BG}`)).toHaveText(`v${bgV1}`);

    // Stored by the Api (no external hosting): the manifest comes back from /customizations and /customizations/active.
    const packs = await getJson<PackRow[]>(api, jwt, "/membership/customizations");
    const stored = packs.find((p) => p.packId === BG);
    expect(stored?.version).toBe(bgV1);
    expect(JSON.parse(stored?.manifestJson || "{}").allowedHosts).toEqual(["app.protectmyministry.com"]);
    const active = await getJson<{ merged: { packIds: string[] } }>(api, jwt, "/membership/customizations/active");
    expect(active.merged.packIds).toContain(BG);

    // Its fields were synced as manifest-owned person fields.
    const fields = await getJson<FieldRow[]>(api, jwt, "/membership/customfields?entityType=person");
    const keys = fields.filter((f) => f.packId === BG && f.source === "manifest").map((f) => f.keyName).sort();
    expect(keys).toEqual(["bg_check_date", "bg_check_status", "pmm_applicant_id"]);
  });

  test("Documentation links to the manual authoring guide; there's no Copy AI Prompt button", async () => {
    const docs = page.getByTestId("customizations-docs-link");
    await expect(docs).toBeVisible();
    await expect(docs).toHaveAttribute("href", DOCS_URL);
    await expect(docs).toHaveAttribute("target", "_blank");
    await expect(docs).toHaveAttribute("rel", /noopener/);
    await expect(page.getByTestId("copy-ai-prompt-btn")).toHaveCount(0);

    // The editor keeps the same link beside Load starter pack and Upload .json.
    const dialog = await openAddPack();
    const editorDocs = dialog.getByTestId("customization-docs-link");
    await expect(editorDocs).toHaveAttribute("href", DOCS_URL);
    await expect(editorDocs).toHaveAttribute("target", "_blank");
    await expect(dialog.getByTestId("starter-pack-select")).toBeVisible();
    await expect(dialog.getByTestId("customization-copy-ai-prompt-btn")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
  });

  test("the accounting-gl-codes starter publishes", async () => {
    const before = await maxPackVersion(api, jwt, GL);
    await publishStarter(GL);
    await expect(toast(page)).toContainText("Published Fund GL Account Codes & Restriction Flags");
    await expect(page.getByTestId(`pack-row-${GL}`)).toBeVisible();
    await expect(page.getByTestId(`pack-version-${GL}`)).toHaveText(`v${before + 1}`);
  });

  test("a hand-written pack uploaded as a .json file validates and publishes", async () => {
    const dialog = await openAddPack();
    await dialog.getByTestId("customization-upload-input").setInputFiles({ name: `${CUSTOM}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(CUSTOM_MANIFEST)) });
    await expect(dialog.getByTestId("customization-json-input")).toHaveValue(new RegExp(`"id": "${CUSTOM}"`));
    await expect(dialog.getByTestId("customization-validation-ok")).toBeVisible({ timeout: 5000 });
    await expect(dialog.getByTestId("customization-validation-warnings")).toHaveCount(0);
    const impact = dialog.getByTestId("customization-impact-summary");
    await expect(impact).toContainText("+2 custom fields on Group");
    await expect(impact).toContainText("1 custom view");
    await expect(impact).toContainText("1 field override");
    await publishFromDialog(dialog);
    await expect(page.getByTestId(`pack-row-${CUSTOM}`)).toBeVisible();
  });

  // -------------------------------------------------------------------------------------------------------------
  // 2. Settings → Custom Fields is retired: Customizations owns custom fields and the Titles list
  // -------------------------------------------------------------------------------------------------------------

  test("Settings has no Custom Fields section; Customizations holds the Titles list", async () => {
    await gotoSettingsCustomizations();
    await expect(page.locator("#section-custom-fields")).toHaveCount(0);
    await expect(page.locator('[data-testid="settings-section-custom-fields"]')).toHaveCount(0);
    await expect(page.locator("#section-customizations").getByTestId("titles-card")).toBeVisible();
    // Pack person fields are ordinary manifest fields owned by their pack.
    const personFields = await getJson<FieldRow[]>(api, jwt, "/membership/customfields?entityType=person");
    expect(personFields.some((f) => f.keyName === "bg_check_status" && f.source === "manifest" && f.packId === BG)).toBeTruthy();
  });

  test("the old Custom Fields addresses land on Customizations", async () => {
    // A full load each time (a hash-only goto from /settings would stay on the same document).
    await page.goto("/people");
    await page.goto("/settings/custom-fields");
    await expect(page).toHaveURL(/\/settings#customizations$/);
    await expect(page.getByTestId("customizations-section")).toBeInViewport({ timeout: 15000 });
    await expect(page.locator("#section-customizations").getByTestId("titles-card")).toBeVisible();

    await page.goto("/people");
    await page.goto("/settings#custom-fields");
    await expect(page.getByTestId("customizations-section")).toBeInViewport({ timeout: 15000 });
    await expect(page.locator("#section-custom-fields")).toHaveCount(0);
  });

  // -------------------------------------------------------------------------------------------------------------
  // 3. Person record: conditional actions, inline form, badges, alerts, edit screen, custom view, modal, clipboard
  // -------------------------------------------------------------------------------------------------------------

  test("with no applicant id the person shows Order Background Check, not View", async () => {
    await gotoPerson();
    const order = page.getByTestId("custom-action-order-background-check");
    await expect(order).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("custom-action-view-background-check")).toHaveCount(0);
    await expect(page.getByTestId("custom-slot-person-overview-identity-badges")).toHaveCount(0);
    await expect(page.getByTestId("custom-alert")).toHaveCount(0);

    // The order link carries the person's email and name, each URL-encoded.
    await order.click();
    const opened = await openedUrls(page);
    expect(opened.at(-1)).toEqual([
      `https://app.protectmyministry.com/new?email=${encodeURIComponent(PERSON_EMAIL)}&name=${encodeURIComponent(personName)}`,
      "_blank",
      "noopener,noreferrer"
    ]);
  });

  test("the screening card sits after Groups (section order) and saves inline", async () => {
    const card = page.getByTestId("custom-card-safety");
    await expect(card).toBeVisible();
    await expect(card).toContainText("Child Safety & Screening");
    // Inside the person record the card renders flat like native summaries: a <section> titled by a RecordHeading
    // h2, with no MUI Card chrome around or inside it.
    await expect(card).toHaveJSProperty("tagName", "SECTION");
    await expect(card.locator("h2").first()).toHaveText("Child Safety & Screening");
    await expect(card.locator(".MuiCard-root")).toHaveCount(0);
    await expect(page.locator(".MuiCard-root").filter({ has: card })).toHaveCount(0);
    // sections.order: ["attendance", "giving", "groups", "custom:safety"] puts the card right after Groups.
    const groups = page.getByTestId("person-groups-section");
    await expect(groups).toBeVisible();
    const groupsBox = await groups.boundingBox();
    const cardBox = await card.boundingBox();
    expect(groupsBox && cardBox && groupsBox.y < cardBox.y).toBeTruthy();

    await pickCustomSelect(card, page, "custom-input-bg_check_status", "Cleared");
    await card.getByTestId("custom-input-bg_check_date").fill("2023-01-15");
    await card.getByTestId("custom-input-pmm_applicant_id").fill("PMM-98765");
    const saved = page.waitForResponse(isCustomValuesSave, { timeout: 10000 });
    await card.getByTestId("custom-form-form-submit").click();
    expect((await saved).status()).toBe(200);
    await expect(toast(page)).toContainText("Saved");

    const values = await customValues(api, jwt, "person", personId);
    expect(values.bg_check_status).toBe("Cleared");
    expect(values.bg_check_date?.slice(0, 10)).toBe("2023-01-15");
    expect(values.pmm_applicant_id).toBe("PMM-98765");
  });

  const expectScreenedPerson = async () => {
    await expect(page.getByTestId("custom-slot-person-overview-identity-badges")).toContainText("Cleared", { timeout: 15000 });
    const alert = page.getByTestId("custom-slot-person-overview-summary-top").getByTestId("custom-alert");
    await expect(alert).toContainText("Background Check Expiring");
    await expect(alert).toContainText("Renewal is required every 2 years.");
    await expect(page.getByTestId("custom-action-view-background-check")).toBeVisible();
    await expect(page.getByTestId("custom-action-order-background-check")).toHaveCount(0);
  };

  test("the badge, expiring alert and View action update live and persist", async () => {
    await expectScreenedPerson();

    await page.getByTestId("custom-action-view-background-check").click();
    expect((await openedUrls(page)).at(-1)).toEqual(["https://app.protectmyministry.com/applicants/PMM-98765", "_blank", "noopener,noreferrer"]);

    await page.reload();
    await expect(page.locator("#page-header-title")).toHaveText(personName, { timeout: 15000 });
    await expectScreenedPerson();
    const card = page.getByTestId("custom-card-safety");
    await expect(card.getByTestId("custom-input-pmm_applicant_id")).toHaveValue("PMM-98765");
    await expect(card.getByTestId("custom-input-bg_check_date")).toHaveValue("2023-01-15");
  });

  test("person.edit applies the field override and saves the slot field", async () => {
    await page.getByTestId("edit-person-button").click();
    const form = page.locator("#personDetailsBox");
    await expect(form).toBeVisible({ timeout: 10000 });
    await expect(form.getByLabel("Zz Badge Notes")).toBeVisible();
    await expect(form.getByText("Printed on the name tag")).toBeVisible();

    // Pack person fields appear only in the slots their JSON names: the shirt size in after.demographics, and the
    // background-check fields (placed only on person.overview) nowhere on this form.
    await expect(form.getByTestId("custom-input-zz_shirt_size")).toHaveCount(1);
    await expect(form.getByTestId("custom-input-bg_check_status")).toHaveCount(0);
    await expect(form.getByTestId("custom-input-pmm_applicant_id")).toHaveCount(0);
    await expect(form.getByTestId("person-custom-fields")).toHaveCount(0);

    const slot = form.getByTestId("custom-slot-person-edit-after-demographics");
    await pickCustomSelect(slot, page, "custom-input-zz_shirt_size", "Medium");
    const saved = page.waitForResponse(isCustomValuesSave, { timeout: 15000 });
    await form.getByRole("button", { name: "Save" }).click();
    expect((await saved).status()).toBe(200);
    await expect(form).toBeHidden({ timeout: 10000 });

    await expect(page.getByTestId("custom-slot-person-overview-identity-details")).toContainText("Medium", { timeout: 10000 });
    expect((await customValues(api, jwt, "person", personId)).zz_shirt_size).toBe("Medium");
  });

  test("pack fields never list themselves on the person record or edit form", async () => {
    await gotoPerson();
    const contact = page.getByTestId("person-contact");
    await expect(contact).toBeVisible({ timeout: 15000 });
    // Pack fields with values (bg_check_status, pmm_applicant_id) don't add themselves to the identity card; only
    // the badge and the identity.details "Zz Shirt" row their packs place show.
    await expect(page.getByTestId("custom-slot-person-overview-identity-details")).toContainText("Zz Shirt");
    await expect(page.getByTestId("custom-slot-person-overview-identity-badges")).toContainText("Cleared");
    await expect(contact).not.toContainText("Background Check");
    await expect(contact).not.toContainText("PMM Applicant ID");
    await expect(contact).not.toContainText("PMM-98765");
    await expect(contact).not.toContainText("Zz Shirt Size");

    // The edit form has no auto-listed "Custom Fields" section: only the slot inputs the JSON places.
    await page.getByTestId("edit-person-button").click();
    const form = page.locator("#personDetailsBox");
    await expect(form).toBeVisible({ timeout: 10000 });
    await expect(form.getByTestId("custom-input-zz_shirt_size")).toHaveCount(1);
    await expect(form.getByTestId("person-custom-fields")).toHaveCount(0);
    for (const key of ["bg_check_status", "bg_check_date", "pmm_applicant_id"]) await expect(form.getByTestId(`custom-input-${key}`)).toHaveCount(0);
    await form.locator("button").getByText("Cancel").click();
    await expect(form).toBeHidden({ timeout: 10000 });
  });

  test("a custom view opens at ?view=custom:<id>", async () => {
    await gotoPerson("?view=custom:zz-view");
    const alert = page.getByTestId("custom-alert-zz-view-alert");
    await expect(alert).toBeVisible({ timeout: 15000 });
    await expect(alert).toContainText("Shirt size: Medium");
    await expect(page.getByTestId("custom-card-safety")).toHaveCount(0);
  });

  test("an openModal action edits a value in a dialog", async () => {
    await gotoPerson();
    await page.getByTestId("custom-action-zz-shirt-modal").click();
    const modal = page.getByTestId("custom-action-zz-shirt-modal-modal");
    await expect(modal).toBeVisible();
    await expect(modal).toContainText(`Zz Shirt for ${personName}`);
    await pickCustomSelect(modal, page, "custom-input-zz_shirt_size", "Large");
    const saved = page.waitForResponse(isCustomValuesSave, { timeout: 10000 });
    await modal.getByTestId("custom-form-zz-shirt-form-submit").click();
    expect((await saved).status()).toBe(200);
    await expect(modal).toBeHidden({ timeout: 10000 });
    await expect(page.getByTestId("custom-slot-person-overview-identity-details")).toContainText("Large", { timeout: 10000 });
  });

  test("a copyToClipboard action copies the filled template", async () => {
    await page.getByTestId("custom-action-zz-copy-name").click();
    await expect(toast(page)).toContainText("Copied to clipboard");
    expect(await readClipboard(page)).toBe(personName);
  });

  // -------------------------------------------------------------------------------------------------------------
  // 4. Fund and group custom fields, customizable tables
  // -------------------------------------------------------------------------------------------------------------

  const fundRow = () => page.locator("table tbody tr").filter({ hasText: FUND_NAME });

  test("fund edit saves the GL code and restricted flag", async () => {
    await page.goto("/donations/funds");
    await expect(fundRow()).toBeVisible({ timeout: 15000 });
    await fundRow().locator('[data-cy^="edit-"]').click();
    const box = page.locator("#fundsBox");
    await expect(box).toBeVisible({ timeout: 10000 });
    await expect(box).toContainText("Accounting");
    await box.getByTestId("custom-input-gl_account_code").fill("4100-GEN");
    await box.getByTestId("custom-input-restricted_fund").check();
    const saved = page.waitForResponse(isCustomValuesSave, { timeout: 15000 });
    await box.locator("button").filter({ hasText: /^save$/i }).first().click();
    expect((await saved).status()).toBe(200);
    await expect(box).toBeHidden({ timeout: 10000 });

    const values = await customValues(api, jwt, "fund", fundId);
    expect(values.gl_account_code).toBe("4100-GEN");
    expect(values.restricted_fund).toBe("true");
  });

  test("the funds list shows the GL Code and Restricted columns", async () => {
    await page.reload();
    const head = page.locator("table thead");
    await expect(head).toContainText("GL Code", { timeout: 15000 });
    await expect(head).toContainText("Department");
    await expect(head).toContainText("Restricted");
    await expect(fundRow().getByTestId("custom-cell-glCode")).toHaveText("4100-GEN", { timeout: 10000 });
    await expect(fundRow().getByTestId("custom-cell-restricted")).toContainText("Restricted");
  });

  test("the column picker hides a column and resets to the church default", async () => {
    await page.getByTestId("table-columns-funds-list-btn").click();
    const dialog = page.getByTestId("table-columns-funds-list-dialog");
    await expect(dialog).toBeVisible();
    const reset = dialog.getByTestId("table-columns-funds-list-reset");
    await expect(reset).toBeDisabled();
    const glBox = dialog.getByTestId("table-columns-funds-list-checkbox-glCode").locator("input");
    await expect(glBox).toBeChecked();
    await glBox.uncheck();
    await expect(page.locator("table thead")).not.toContainText("GL Code");
    await expect(fundRow().getByTestId("custom-cell-glCode")).toHaveCount(0);

    await expect(reset).toBeEnabled();
    await reset.click();
    await expect(glBox).toBeChecked();
    await expect(page.locator("table thead")).toContainText("GL Code");
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
    await expect(fundRow().getByTestId("custom-cell-glCode")).toHaveText("4100-GEN");
  });

  test("the people directory shows the BG Check badge column, batch loaded", async () => {
    await page.goto("/people");
    await page.getByTestId("people-view-table").click();
    const batch = page.waitForResponse((r) => r.url().includes("/customfieldvalues/query") && r.request().method() === "POST", { timeout: 15000 });
    await page.locator('input[name="searchText"]').fill(PERSON_LAST);
    expect((await batch).status()).toBe(200);
    await expect(page.locator("#peopleTable thead")).toContainText("BG Check", { timeout: 15000 });
    const row = page.locator("#peopleTable tbody tr").filter({ hasText: PERSON_LAST });
    await expect(row.getByTestId("custom-cell-bgStatus")).toHaveText("Cleared", { timeout: 15000 });
    // BG Check Date is defaultVisible: false.
    await expect(page.locator("#peopleTable thead")).not.toContainText("BG Check Date");
  });

  test("the fund page shows the custom badges, details and Copy GL Code", async () => {
    await page.goto(`/donations/funds/${fundId}`);
    await expect(page.getByTestId("custom-slot-fund-overview-header-badges")).toContainText("Restricted", { timeout: 15000 });
    const details = page.getByTestId("custom-slot-fund-overview-overview-details");
    await expect(details).toContainText("4100-GEN");
    await expect(details).toContainText("GL Account Code");
    // Only the overview.details grid shows the values; nothing lists the fund's fields on its own.
    await expect(page.getByTestId("fund-custom-fields")).toHaveCount(0);
    await expect(page.getByText("Restricted Fund", { exact: true })).toHaveCount(0);
    await page.getByTestId("custom-action-copy-gl-code").click();
    await expect(toast(page)).toContainText("Copied to clipboard");
    expect(await readClipboard(page)).toBe("4100-GEN");
  });

  test("group fields edit only in the JSON-placed group.edit slot and show only in their badge and card", async () => {
    await page.goto(`/groups/${groupId}`);
    // Before any value: no badge, and no automatic custom-field list on the record.
    await expect(page.getByTestId("group-plate-custom-zz-group-card")).toContainText("Not set", { timeout: 15000 });
    await expect(page.getByTestId("group-custom-fields")).toHaveCount(0);

    await page.getByTestId("edit-group-button").click();
    const box = page.locator("#groupDetailsBox");
    await expect(box).toBeVisible({ timeout: 10000 });
    await expect(box.getByTestId("group-custom-fields-edit")).toHaveCount(0);
    const slot = box.getByTestId("custom-slot-group-edit-fields-extra");
    await expect(slot.getByTestId("custom-input-zz_childcare")).toHaveCount(1);
    await slot.getByTestId("custom-input-zz_room_code").fill("B-204");
    const saved = page.waitForResponse(isCustomValuesSave, { timeout: 15000 });
    await box.locator("button").filter({ hasText: /^save$/i }).first().click();
    expect((await saved).status()).toBe(200);
    await expect(box).toBeHidden({ timeout: 10000 });

    await page.reload();
    await expect(page.getByTestId("custom-slot-group-overview-header-badges")).toContainText("B-204", { timeout: 15000 });
    const card = page.getByTestId("group-plate-custom-zz-group-card");
    await expect(card).toContainText("Zz Group Details");
    await expect(card).toContainText("B-204");
    await expect(card).toContainText("Not provided");
    // The field labels never appear: the badge and card label the values themselves.
    await expect(page.getByTestId("group-custom-fields")).toHaveCount(0);
    await expect(page.getByText("Zz Room Code")).toHaveCount(0);
    await expect(page.getByText("Zz Childcare")).toHaveCount(0);

    // sections.order puts the custom card before Members.
    const members = page.getByTestId("group-plate-members");
    await expect(members).toBeVisible();
    const cardBox = await card.boundingBox();
    const membersBox = await members.boundingBox();
    expect(cardBox && membersBox && cardBox.y < membersBox.y).toBeTruthy();

    const values = await customValues(api, jwt, "group", groupId);
    expect(values.zz_room_code).toBe("B-204");
  });

  // -------------------------------------------------------------------------------------------------------------
  // 5. Versions, rollback, Safe Mode, disable and delete
  // -------------------------------------------------------------------------------------------------------------

  test("editing background-checks publishes the next version", async () => {
    await gotoSettingsCustomizations();
    await page.getByTestId(`pack-edit-${BG}`).click();
    const dialog = page.getByTestId("customization-editor-dialog");
    await expect(dialog).toBeVisible();
    const input = dialog.getByTestId("customization-json-input");
    const current = await input.inputValue();
    expect(current).toContain("\"title\": \"Child Safety & Screening\"");
    await input.fill(current.replace("\"title\": \"Child Safety & Screening\"", "\"title\": \"Child Safety & Screening v2\""));
    await publishFromDialog(dialog);
    await expect(page.getByTestId(`pack-version-${BG}`)).toHaveText(`v${bgV1 + 1}`);

    await gotoPerson();
    await expect(page.getByTestId("custom-card-safety")).toContainText("Child Safety & Screening v2", { timeout: 15000 });
  });

  test("rolling back to the first version saves it as a new version and keeps the values", async () => {
    await gotoSettingsCustomizations();
    await page.getByTestId(`pack-history-${BG}`).click();
    const history = page.getByTestId("customization-history-dialog");
    await expect(history).toBeVisible();
    await expect(history.getByTestId(`pack-history-row-v${bgV1 + 1}`)).toContainText("Current");
    await expect(history.getByTestId(`pack-rollback-v${bgV1 + 1}`)).toHaveCount(0);
    const rolledBack = page.waitForResponse((r) => r.url().includes(`/customizations/${BG}/rollback/${bgV1}`) && r.request().method() === "POST", { timeout: 15000 });
    await history.getByTestId(`pack-rollback-v${bgV1}`).click();
    expect((await rolledBack).status()).toBe(200);
    await expect(history).toBeHidden({ timeout: 10000 });
    await expect(toast(page)).toContainText(`to v${bgV1} (saved as v${bgV1 + 2})`);
    await expect(page.getByTestId(`pack-version-${BG}`)).toHaveText(`v${bgV1 + 2}`);

    const versions = await packVersions(api, jwt, BG);
    const v1 = versions.find((r) => Number(r.version) === bgV1);
    const v3 = versions.find((r) => Number(r.version) === bgV1 + 2);
    expect(v1 && v3).toBeTruthy();
    expect(JSON.parse(v3?.manifestJson || "null")).toEqual(JSON.parse(v1?.manifestJson || "{}"));

    await gotoPerson();
    const card = page.getByTestId("custom-card-safety");
    await expect(card).toContainText("Child Safety & Screening", { timeout: 15000 });
    await expect(card).not.toContainText("Screening v2");
    await expectScreenedPerson();
  });

  test("Safe Mode from Settings pauses every pack until Exit Safe Mode", async () => {
    await gotoSettingsCustomizations();
    await page.getByTestId("safe-mode-toggle").check();
    await expect(page.getByTestId("customizations-safe-mode-banner")).toBeVisible();
    await expect(page.getByTestId("customizations-safe-mode-notice")).toBeVisible();

    await gotoPerson();
    await expect(page.getByTestId("customizations-safe-mode-banner")).toBeVisible();
    await expect(page.getByTestId("edit-person-button")).toBeVisible();
    await expect(page.getByTestId("custom-slot-person-overview-identity-badges")).toHaveCount(0);
    await expect(page.getByTestId("custom-action-view-background-check")).toHaveCount(0);
    await expect(page.getByTestId("custom-card-safety")).toHaveCount(0);

    await page.getByTestId("exit-safe-mode-btn").click();
    await expect(page.getByTestId("customizations-safe-mode-banner")).toHaveCount(0);
    await expectScreenedPerson();
    await expect(page.getByTestId("custom-card-safety")).toBeVisible();
  });

  test("?safeMode=1 pauses packs for one visit and Exit drops the parameter", async () => {
    await page.goto("/donations/funds?safeMode=1");
    await expect(page.getByTestId("customizations-safe-mode-banner")).toBeVisible({ timeout: 15000 });
    await expect(fundRow()).toBeVisible({ timeout: 15000 });
    await expect(page.locator("table thead")).not.toContainText("GL Code");
    await expect(page.getByTestId("table-columns-funds-list-btn")).toHaveCount(0);

    await page.getByTestId("exit-safe-mode-btn").click();
    await page.waitForURL((url) => !url.search.includes("safeMode"), { timeout: 15000 });
    await expect(page.getByTestId("customizations-safe-mode-banner")).toHaveCount(0);
    await expect(page.locator("table thead")).toContainText("GL Code", { timeout: 15000 });
    await expect(fundRow().getByTestId("custom-cell-glCode")).toHaveText("4100-GEN");
  });

  test("disabling a pack hides its fields and re-enabling brings the saved values back", async () => {
    await gotoSettingsCustomizations();
    const toggle = page.getByTestId(`pack-toggle-${BG}`);
    let toggled = page.waitForResponse((r) => r.url().includes(`/customizations/${BG}/toggle`), { timeout: 15000 });
    await toggle.uncheck();
    expect((await toggled).status()).toBe(200);
    await expect(toggle).not.toBeChecked();

    const activeFields = await getJson<FieldRow[]>(api, jwt, "/membership/customfields?entityType=person");
    expect(activeFields.some((f) => f.keyName === "bg_check_status")).toBeFalsy();

    await gotoPerson();
    await expect(page.getByTestId("custom-action-zz-copy-name")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("custom-slot-person-overview-identity-badges")).toHaveCount(0);
    await expect(page.getByTestId("custom-card-safety")).toHaveCount(0);
    await expect(page.getByTestId("custom-action-view-background-check")).toHaveCount(0);

    await gotoSettingsCustomizations();
    toggled = page.waitForResponse((r) => r.url().includes(`/customizations/${BG}/toggle`), { timeout: 15000 });
    await page.getByTestId(`pack-toggle-${BG}`).check();
    expect((await toggled).status()).toBe(200);

    await gotoPerson();
    await expectScreenedPerson();
  });

  test("deleting a pack archives its fields and re-publishing restores the values", async () => {
    await gotoSettingsCustomizations();
    await page.getByTestId(`pack-delete-${GL}`).click();
    const confirm = page.getByTestId("delete-customization-dialog");
    await expect(confirm).toBeVisible();
    const deleted = page.waitForResponse((r) => r.url().includes(`/customizations/${GL}`) && r.request().method() === "DELETE", { timeout: 15000 });
    await confirm.getByRole("button", { name: "Delete" }).click();
    expect((await deleted).status()).toBe(200);
    await expect(page.getByTestId(`pack-row-${GL}`)).toHaveCount(0);

    const fundFields = await getJson<FieldRow[]>(api, jwt, "/membership/customfields?entityType=fund");
    expect(fundFields.some((f) => f.keyName === "gl_account_code")).toBeFalsy();
    const archived = await getJson<FieldRow[]>(api, jwt, "/membership/customfields?entityType=fund&includeArchived=true");
    expect(archived.find((f) => f.keyName === "gl_account_code")?.archived).toBe(true);

    await page.goto(`/donations/funds/${fundId}`);
    await expect(page.locator("#page-header-title")).toContainText(FUND_NAME, { timeout: 15000 });
    await expect(page.getByText("4100-GEN")).toHaveCount(0);
    await expect(page.getByTestId("custom-action-copy-gl-code")).toHaveCount(0);

    await gotoSettingsCustomizations();
    await publishStarter(GL);
    await expect(page.getByTestId(`pack-row-${GL}`)).toBeVisible();

    await page.goto(`/donations/funds/${fundId}`);
    await expect(page.getByTestId("custom-slot-fund-overview-overview-details")).toContainText("4100-GEN", { timeout: 15000 });
    await expect(page.getByTestId("custom-slot-fund-overview-header-badges")).toContainText("Restricted");
  });
});
