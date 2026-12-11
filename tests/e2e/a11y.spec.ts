import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signUpWithInstitution, uniqueEmail } from "./helpers";

test.describe.configure({ mode: "serial" });

async function scan(page: Page, label: string) {
  // Scan the settled UI: hydrated, no pending requests, no CSS transitions in flight.
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const summary = serious.map((v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(summary, `${label}: serious/critical accessibility violations`).toEqual([]);
}

/** Save the theme and reload so the pre-paint init script applies it (no transitions mid-scan). */
async function setTheme(page: Page, theme: "light" | "dark") {
  await page.evaluate((t) => localStorage.setItem("coursefile-theme", t), theme);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(theme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
}

for (const theme of ["light", "dark"] as const) {
  test(`public pages have no serious accessibility violations (${theme})`, async ({ page }) => {
    for (const path of ["/", "/login", "/signup"]) {
      await page.goto(path);
      await setTheme(page, theme);
      await scan(page, `${path} [${theme}]`);
    }
  });
}

test("workspace pages have no serious accessibility violations (light and dark)", async ({ page }) => {
  test.setTimeout(120_000); // ~18 full-page scans
  await signUpWithInstitution(page, { email: uniqueEmail("a11y"), name: "Ada Access", institution: `A11y Uni ${Date.now()}` });
  // Create some content so pages are not empty.
  await page.goto("/workspace/programmes");
  const addCourse = page.getByRole("form", { name: "Add course" });
  await addCourse.getByLabel("Code").fill("AX101");
  await addCourse.getByLabel("Name").fill("Accessible Design");
  await addCourse.getByRole("button", { name: "Add course" }).click();
  await expect(addCourse.getByRole("status")).toBeVisible();
  await page.getByRole("link", { name: "AX101" }).click();
  const courseUrl = page.url();
  await page.goto("/workspace/documents");
  const form = page.getByRole("form", { name: "New document" });
  await form.getByLabel("Title").fill("A11y doc");
  await form.getByRole("button", { name: "Create document" }).click();
  await expect(page).toHaveURL(/\/workspace\/documents\/[0-9a-f-]{36}$/);
  const docUrl = page.url();

  for (const theme of ["light", "dark"] as const) {
    for (const path of [
      "/workspace",
      "/workspace/programmes",
      courseUrl,
      "/workspace/documents",
      docUrl,
      "/workspace/agents/jarvis",
      "/workspace/agents/jebat",
      "/workspace/files",
      "/workspace/settings",
      "/workspace/settings/rulesets",
      "/workspace/settings/templates",
      "/workspace/settings/knowledge",
      "/workspace/settings/audit",
    ]) {
      await page.goto(path);
      await setTheme(page, theme);
      await scan(page, `${path} [${theme}]`);
    }
  }
});
