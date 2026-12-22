import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// The suite blocks service workers so page.route sees every request; these tests are about the worker itself.
test.use({ serviceWorkers: "allow" });

const workerReady = (page: import("@playwright/test").Page) => page.evaluate(async () => { await navigator.serviceWorker.ready; });

test("shows the offline screen instead of the browser's error, and stores nothing else", async ({ page, context }) => {
  await workerReady(page);
  await context.setOffline(true);
  await page.goto("/people").catch(() => {});
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  expect(await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) urls.push(new URL(r.url).pathname);
    return urls;
  })).toEqual(["/offline.html"]);
  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "You're offline" })).toHaveCount(0);
});

test("a push shows a notification, and clicking it opens the record without touching open windows", async ({ page, context, baseURL }) => {
  await workerReady(page);
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  // Headless Chrome has no notification center, so run the worker's own handlers and record what they ask the browser to do.
  const run = (payload: object) => worker.evaluate(async (data) => {
    interface Shown { data: unknown }
    const sw = self as unknown as EventTarget & {
      registration: { showNotification: (title: string, o: Shown) => Promise<void> };
      clients: { openWindow: (url: string) => Promise<void> };
      PushEvent: new (type: string, init: { data: string }) => Event;
      ExtendableEvent: new (type: string) => Event;
    };
    const seen = { title: "", opened: "" };
    let options: Shown = { data: null };
    sw.registration.showNotification = async (title, o) => { seen.title = title; options = o; };
    sw.clients.openWindow = async (url) => { seen.opened = url; };
    sw.dispatchEvent(new sw.PushEvent("push", { data: JSON.stringify(data) }));
    sw.dispatchEvent(Object.assign(new sw.ExtendableEvent("notificationclick"), { notification: { close() {}, data: options.data } }));
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    return seen;
  }, payload);
  const login = (path: string, churchId?: string) => `${baseURL}/login?${new URLSearchParams({ ...(churchId ? { churchId } : {}), returnUrl: path })}`;

  expect(await run({ title: "New Form Submission: Camp", innerType: "form", innerId: "F1", churchId: "CHU1" })).toEqual({ title: "New Form Submission: Camp", opened: login("/forms/F1?tab=submissions", "CHU1") });
  expect((await run({ title: "Task", innerType: "task", innerId: "T1", churchId: "CHU1" })).opened).toBe(login("/serving/tasks/T1", "CHU1"));
  expect((await run({ title: "Event", innerType: "event", link: baseURL + "/calendars/approvals?request=E1", churchId: "CHU1" })).opened).toBe(login("/calendars/approvals?request=E1", "CHU1"));
  // Another site's link falls back to the dashboard, which this page already has open, so it is focused instead.
  await expect(page).toHaveURL(baseURL + "/");
  expect((await run({ title: "Elsewhere", link: "https://evil.example/x" })).opened).toBe("");
});

test("the link a notification opens lands a signed-in person on the record", async ({ page }) => {
  await page.goto("/login?returnUrl=" + encodeURIComponent("/serving/tasks"));
  await expect(page).toHaveURL(/\/serving\/tasks$/, { timeout: 20000 });
});

test("notifications can be turned on and off from the profile, and signing out turns them off", async ({ page }) => {
  const posts: string[] = [];
  // A real subscription needs the browser vendor's push service, so stand in for it.
  await page.addInitScript(() => {
    const sub = { endpoint: "https://push.example/" + "x".repeat(40), toJSON() { return { endpoint: this.endpoint, keys: { p256dh: "p", auth: "a" } }; }, unsubscribe: async () => { sessionStorage.removeItem("sub"); return true; } };
    Object.defineProperty(Notification, "permission", { get: () => (sessionStorage.getItem("granted") ? "granted" : "default") });
    Notification.requestPermission = async () => { sessionStorage.setItem("granted", "1"); return "granted"; };
    PushManager.prototype.getSubscription = async () => (sessionStorage.getItem("sub") ? sub : null) as unknown as PushSubscription;
    PushManager.prototype.subscribe = async () => { sessionStorage.setItem("sub", "1"); return sub as unknown as PushSubscription; };
  });
  await page.route(/\/webpush\//, async (route) => {
    const url = route.request().url();
    if (url.endsWith("publicKey")) return route.fulfill({ json: { publicKey: "BAAA", enabled: true } });
    if (route.request().method() === "POST") posts.push(url.split("/webpush/")[1] + ":" + (route.request().postDataJSON().appName || ""));
    return route.fulfill({ json: { success: true } });
  });
  await page.goto("/profile");
  const toggle = page.getByRole("switch", { name: "Push notifications" });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  expect(posts).toContain("subscribe:B1AdminPwa");
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect(posts).toContain("unsubscribe:");

  await toggle.click();
  await expect(toggle).toBeChecked();
  posts.length = 0;
  await page.goto("/login?action=logout");
  await expect.poll(() => posts).toContain("unsubscribe:");
});

test("the account menu opens the member app signed in", async ({ page }) => {
  let target = "";
  await page.route(/\/login\?churchId=.*returnUrl=%2Fmobile%2Fdashboard/, (route) => { target = route.request().url(); return route.fulfill({ contentType: "text/html", body: "member app" }); });
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByTestId("open-member-app").click();
  await expect(page.getByText("member app", { exact: true })).toBeVisible();
  expect(new URL(target || page.url()).searchParams.get("churchId")).toBeTruthy();
  expect(await page.evaluate(() => location.hash)).toMatch(/^#jwt=.+/);
});
