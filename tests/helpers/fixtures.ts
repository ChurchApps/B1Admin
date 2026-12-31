import type { Locator, Page } from "@playwright/test";
import { navigateToPeople, navigateToGroups } from "./navigation";

// Named seed people known to exist in the reset demo database (see
// Api/tools/dbScripts/membership/demo.sql). Tests should prefer
// these over "first row" lookups, which are order-dependent.
export const SEED_PEOPLE = {
  DONALD: "Donald Clark",
  DONALD_EMAIL: "donald.clark@email.com",
  CAROL: "Carol Clark",
  DOROTHY: "Dorothy Jackson",
  JENNIFER: "Jennifer Williams",
  JESSICA: "Jessica Taylor",
  PATRICIA: "Patricia Moore",
  ROBERT: "Robert Moore",
  DEMO: "Demo User"
} as const;

export type SeedPersonName = (typeof SEED_PEOPLE)[keyof typeof SEED_PEOPLE];

export const SEED_GROUP = "Sunday Morning Service";

// The person picker lists "Recent people" until a search comes back (#799), so taking the first add button
// right after searching can pick a recent person instead. Take the add button on the row showing that person.
export function personAddButton(scope: Page | Locator, name: string | RegExp) {
  return scope.locator("tr").filter({ hasText: name }).locator('[data-testid^="add-person-button-"]').first();
}
export const SESSION_GROUP = "Prayer Team";

export async function openSeedGroup(page: Page, name = SEED_GROUP) {
  if (!/\/groups\/?(\?|$)/.test(page.url())) await navigateToGroups(page);
  const search = page.locator('[data-testid="groups-search"] input');
  await search.waitFor({ state: "visible", timeout: 10000 });
  await search.fill(name);
  const link = page.locator("table tbody tr a").filter({ hasText: name }).first();
  await link.waitFor({ state: "visible", timeout: 10000 });
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await page.waitForURL(/\/groups\/(?!health|pending)[^/?#]+/, { timeout: 10000, waitUntil: "commit" });
}

// Replaces the brittle `page.locator('table tbody tr').first()` pattern that depends on default sort + prior test mutations.
export async function openKnownPerson(page: Page, name: SeedPersonName) {
  await navigateToPeople(page);
  await openPersonRow(page, name);
}

// Assumes you're already on /people.
export async function openPersonRow(page: Page, name: SeedPersonName | string) {
  const row = page.locator("table tbody tr").filter({ hasText: name }).first();
  // The default /people view only lists the first page of members (50,
  // alphabetical by last name) — seed people late in the alphabet (the
  // Moores) fall past the cutoff. Filter via the instant search box when
  // the row isn't already on screen.
  if (!(await row.isVisible({ timeout: 3000 }).catch(() => false))) {
    const search = page.locator('input[name="searchText"]');
    const searched = page.waitForResponse((r) => r.url().includes("/people/advancedSearch") && r.status() === 200, { timeout: 10000 }).catch((): null => null);
    await search.fill(String(name));
    await searched;
  }
  await row.waitFor({ state: "visible", timeout: 10000 });
  // Household rows open the head; click the person's own name link when present.
  const personLink = row.getByRole("link", { name: String(name), exact: true });
  if (await personLink.count()) await personLink.first().click();
  else await row.click();
  await page.waitForURL(/\/people\/(?!demographics|lists)[^/?#]+/, { timeout: 10000, waitUntil: "commit" });
}

// MUI icon-only button helpers. Matches buttons whose icon SVG carries the
// canonical MUI `data-testid` (auto-injected by `@mui/icons-material`). Does
// NOT broaden to text-labeled buttons (e.g. "Edit Settings"), which would
// change `.nth()` indexing in callers.

export function editIconButton(page: Page) {
  return page.locator('button:has(svg[data-testid="EditIcon"])');
}

// The person-details "Personal Details" box surfaces edit via a DisplayBox editContent
// button, not the banner EditIcon svg the page used to show.
export function personDetailsEditButton(page: Page) {
  return page.locator('[data-testid="edit-person-button"]');
}

export function closeIconButton(page: Page) {
  return page.locator('button:has(svg[data-testid="CloseIcon"])');
}

export function addIconButton(page: Page) {
  return page.locator('button:has(svg[data-testid="AddIcon"])');
}

export function checkIconButton(page: Page) {
  return page.locator('button:has(svg[data-testid="CheckIcon"])');
}

export function trashIconButton(page: Page) {
  return page.locator('button:has(svg[data-testid="DeleteIcon"])');
}

// Recover from Vite's stale-chunk error boundary: when an HMR update or
// route transition can't fetch a previously-cached chunk, the app renders
// "Failed to fetch dynamically imported module" with a Retry button.
// Click Retry first (forces the app's own retry path); fall back to a hard
// reload, which re-fetches the chunk manifest. Loop up to 4 times.
export async function recoverFromViteError(page: import("@playwright/test").Page, successLocator?: import("@playwright/test").Locator) {
  const viteError = page.locator("text=Failed to fetch dynamically imported module");
  const retryBtn = page.getByRole("button", { name: "Retry" });
  for (let i = 0; i < 4; i++) {
    if (successLocator) {
      const result = await Promise.race([
        viteError.waitFor({ state: "visible", timeout: 8000 }).then(() => "error" as const).catch((): null => null),
        successLocator.waitFor({ state: "visible", timeout: 8000 }).then(() => "success" as const).catch((): null => null)
      ]);
      if (result === "success") return;
      if (result !== "error") return;
    } else {
      if (!(await viteError.isVisible({ timeout: 500 }).catch(() => false))) return;
    }
    // Try the in-app Retry button first; if that fails twice, hard-reload.
    if (i < 2 && (await retryBtn.isVisible({ timeout: 200 }).catch(() => false))) {
      await retryBtn.click().catch(() => { });
    } else {
      await page.reload();
    }
    await page.waitForLoadState("domcontentloaded").catch(() => { });
  }
}

// The Edit Group form's labels load after it opens and push its buttons down; a click pressed during that move is lost.
export async function waitForGroupLabels(page: Page) {
  await page.getByTestId("label-checkbox-children").waitFor({ state: "visible" });
}

// Styled MUI ConfirmDialog (src/components/ui/ConfirmDialog.tsx) replaced the
// native window.confirm for deletes/archives. Click its contained confirm
// button (the only contained button in the dialog). `.last()` targets the
// topmost dialog so this works even when the edit form is itself in a dialog.
export async function confirmDelete(page: Page, timeout = 8000) {
  const dialog = page.locator('div[role="dialog"]').last();
  const confirmBtn = dialog.locator("button.MuiButton-contained");
  await confirmBtn.waitFor({ state: "visible", timeout });
  await confirmBtn.click();
}

// SendInviteDialog appears whenever a person with an email is added to a
// group, team, or role. Most demo people have emails, so any add-person flow
// must dismiss this dialog before the test continues. The dialog is opened by
// the API response (POST /groupMembers etc.), which can take >2s on a cold
// dev server — wait the full timeout before giving up. Loop in case the
// dialog reappears (some flows re-trigger it on subsequent renders).
export async function dismissSendInviteIfPresent(page: Page, timeout = 8000) {
  const dialog = page.locator('div[role="dialog"]:has-text("Send Invite Email")');
  // isVisible() does not wait, and the dialog opens a moment after the save.
  if (!(await dialog.waitFor({ state: "visible", timeout }).then(() => true, () => false))) return;
  for (let i = 0; i < 3; i++) {
    if (!(await dialog.isVisible({ timeout: 100 }).catch(() => false))) return;
    const noThanks = dialog.locator('button:has-text("No Thanks")');
    await noThanks.click({ force: true }).catch(() => { });
    await dialog.waitFor({ state: "hidden", timeout: 5000 }).catch(() => { });
  }
}

// The plan's cards grow as their rows load, which moves these links out from under a click.
export async function openPlanTeam(page: Page) {
  await page.getByTestId("plan-team-link").press("Enter");
}

export async function openPlanOrder(page: Page) {
  await page.getByTestId("plan-order-link").press("Enter");
}
