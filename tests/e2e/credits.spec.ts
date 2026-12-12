import { expect, test } from "@playwright/test";
import { signUpWithInstitution, uniqueEmail, signIn } from "./helpers";

test.describe("Credit System", () => {
  test.describe.configure({ mode: "serial" });

  const email = uniqueEmail("credit");
  const institution = `Credit Test ${Date.now()}`;

  test("new user gets 2 free credits on dashboard", async ({ page }) => {
    await signUpWithInstitution(page, { email, name: "Credit Tester", institution });

    // Dashboard should show credit balance
    await expect(page.getByText(/credits?\s*remaining/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("2")).toBeVisible();
  });

  test("credit balance API returns correct data", async ({ page }) => {
    await signIn(page, email);

    const response = await page.request.get("/api/credits/balance");
    expect(response.ok()).toBe(true);

    const data = await response.json();
    expect(data.total).toBe(2);
    expect(data.purchased).toBe(2); // free credits stored as purchased
    expect(data.monthly).toBe(0);
  });

  test("pricing page shows credit packs", async ({ page }) => {
    await page.goto("/pricing");

    // Credit packs section should exist
    await expect(page.getByText("Credit Packs")).toBeVisible();
    await expect(page.getByText("5 Credits")).toBeVisible();
    await expect(page.getByText("15 Credits")).toBeVisible();
    await expect(page.getByText("50 Credits")).toBeVisible();

    // Prices should be visible
    await expect(page.getByText("RM 15")).toBeVisible();
    await expect(page.getByText("RM 35")).toBeVisible();
    await expect(page.getByText("RM 99")).toBeVisible();
  });

  test("subscription page shows credit balance and packs", async ({ page }) => {
    await signIn(page, email);
    await page.goto("/workspace/settings/subscription");

    // Credit balance visible
    await expect(page.getByText(/credits?\s*remaining/i)).toBeVisible({ timeout: 10_000 });

    // Credit packs with buy buttons
    await expect(page.getByText("Credit Packs")).toBeVisible();
    await expect(page.getByRole("button", { name: "Buy" }).first()).toBeVisible();
  });

  test("free tier cannot download DOCX (403)", async ({ page }) => {
    await signIn(page, email);

    const response = await page.request.get(
      "/api/coursefiles/download?path=coursefiles/test/test.docx"
    );
    expect(response.status()).toBe(403);

    const data = await response.json();
    expect(data.error.code).toBe("upgrade_required");
  });

  test("free tier can download PDF", async ({ page }) => {
    await signIn(page, email);

    // PDF format should not be blocked by tier (but may 404 if file doesn't exist)
    const response = await page.request.get(
      "/api/coursefiles/download?path=coursefiles/test/test.docx&format=pdf"
    );
    // 404 is fine (file doesn't exist), but NOT 403
    expect(response.status()).not.toBe(403);
  });

  test("free tier cannot edit documents (403)", async ({ page }) => {
    await signIn(page, email);

    const response = await page.request.post(
      "/api/coursefiles/edit?path=coursefiles/test/test.docx"
    );
    expect(response.status()).toBe(403);

    const data = await response.json();
    expect(data.error.code).toBe("upgrade_required");
  });

  test("free tier sees upgrade prompt on JARVIS page", async ({ page }) => {
    await signIn(page, email);
    await page.goto("/workspace/agents/jarvis");

    await expect(page.getByText(/upgrade.*jarvis/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("link", { name: /upgrade/i })).toBeVisible();
  });

  test("upload page shows credit balance", async ({ page }) => {
    await signIn(page, email);
    await page.goto("/workspace/upload");

    await expect(page.getByText(/credits?\s*remaining/i)).toBeVisible({ timeout: 10_000 });
  });
});
