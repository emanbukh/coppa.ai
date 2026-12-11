import { expect, test, type Page } from "@playwright/test";
import { signUpWithInstitution, uniqueEmail } from "./helpers";

function trackCspViolations(page: Page): string[] {
  const violations: string[] = [];
  page.on("console", (msg) => {
    if (/Content Security Policy|Refused to (load|execute|apply)/i.test(msg.text())) violations.push(`${page.url()} :: ${msg.text().slice(0, 60)}`);
  });
  return violations;
}

test("no CSP violations across key pages; nonced theme script runs", async ({ page }) => {
  const violations = trackCspViolations(page);
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("coursefile-theme", "dark"));
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/); // inline script executed ⇒ nonce accepted
  await page.evaluate(() => localStorage.setItem("coursefile-theme", "light"));

  await signUpWithInstitution(page, { email: uniqueEmail("csp"), name: "Cass Policy", institution: `CSP Uni ${Date.now()}` });
  await page.goto("/workspace/documents");
  const form = page.getByRole("form", { name: "New document" });
  await form.getByLabel("Title").fill("CSP doc");
  await form.getByRole("button", { name: "Create document" }).click();
  await expect(page).toHaveURL(/\/workspace\/documents\/[0-9a-f-]{36}$/);
  await page.getByLabel("Document content").click();
  await page.keyboard.type(" typed under CSP");
  await page.getByRole("button", { name: "Save version" }).click();
  await expect(page.getByTestId("doc-version")).toHaveText("v2");

  for (const path of ["/workspace", "/workspace/agents/jarvis", "/workspace/programmes", "/workspace/settings/rulesets", "/workspace/settings/knowledge"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(violations).toEqual([]);
});
