import { test, expect } from "@playwright/test";
import { hasTokenInUrl, scrubEvent } from "../src/helpers/sentryPrivacy";
import { plainCsvText } from "../src/helpers/plainCsvText";

test.describe("tokens stay out of error reports", () => {
  test("removes sign-in and invite tokens anywhere in an event", () => {
    const event = scrubEvent({
      request: { url: "https://admin.b1.church/login?churchId=c1&auth=inv.123" },
      breadcrumbs: [{ category: "navigation", data: { from: "/login?returnUrl=/#jwt=aaa.bbb-c", to: "/people?author=Sam" } }]
    });
    expect(event.request.url).toBe("https://admin.b1.church/login?churchId=c1&auth=[removed]");
    expect(event.breadcrumbs[0].data).toEqual({ from: "/login?returnUrl=/#jwt=[removed]", to: "/people?author=Sam" });
  });

  test("spots an address that carries a token", () => {
    expect(hasTokenInUrl("https://admin.b1.church/login#jwt=abc")).toBe(true);
    expect(hasTokenInUrl("https://admin.b1.church/login?returnUrl=/people")).toBe(false);
  });
});

test("registration export shows formula-like answers as text and leaves numbers alone", () => {
  expect(plainCsvText("=HYPERLINK(\"https://example.com\")")).toBe("'=HYPERLINK(\"https://example.com\")");
  expect(plainCsvText("@SUM(A1)")).toBe("'@SUM(A1)");
  expect(plainCsvText("+cmd|x")).toBe("'+cmd|x");
  expect(plainCsvText("+1 (555) 123-4567")).toBe("+1 (555) 123-4567");
  expect(plainCsvText("-12.50")).toBe("-12.50");
});
