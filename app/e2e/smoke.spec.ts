import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "e2e-secure-passphrase";

function uniqueEmail(label: string): string {
  return `e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

async function register(page: Page, label: string): Promise<string> {
  const email = uniqueEmail(label);
  await page.goto("/register");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1, name: /studio/ })).toBeVisible();
  return email;
}

test.beforeEach(async ({ page }) => {
  // Fail on Content-Security-Policy violations: they mean a feature silently broke under the policy.
  page.on("console", (message) => {
    if (message.type() === "error" && /Content Security Policy/i.test(message.text())) throw new Error(`CSP violation: ${message.text()}`);
  });
});

test("signed-out visitors are sent to sign-in and returned afterwards", async ({ page }) => {
  await page.goto("/notes");
  await expect(page).toHaveURL(/\/login\?next=%2Fnotes/);
  const email = uniqueEmail("redirect");
  await page.goto("/register?next=%2Fnotes");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/notes$/);
  // The account menu in the top bar names the signed-in learner.
  await expect(page.locator(".account-name")).toHaveText(email.split("@")[0]);
});

test("a note autosaves, survives reload and records history", async ({ page }) => {
  await register(page, "notes");
  await page.goto("/notes");
  await page.getByRole("button", { name: "Create a new note" }).click();
  await page.getByLabel("Note title").fill("Pointer notes");
  await page.getByLabel("Raw note content").fill("A node stores a value and a next pointer.");
  await expect(page.getByRole("status").filter({ hasText: "All changes saved" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /Pointer notes/ })).toBeVisible();
  await page.getByRole("button", { name: /Pointer notes/ }).click();
  await page.getByRole("button", { name: "History" }).click();
  await expect(page.getByRole("button", { name: /v1 Raw edit/ })).toBeVisible();
});

test("the stack lab runs and the server judges a prediction", async ({ page }) => {
  await register(page, "lab");
  await page.goto("/code-lab?module=stack");
  await expect(page.getByRole("heading", { name: "Stack Lab" })).toBeVisible();
  await page.getByLabel("Predict next step").check();
  await page.getByRole("button", { name: "Run program" }).click();
  await page.getByLabel(/What happens at step 1/).selectOption("item_pushed");
  await page.getByRole("button", { name: "Check prediction" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Correct." })).toBeVisible();
});

test("tutor answers from pasted material with a citation that opens the source", async ({ page }) => {
  await register(page, "tutor");
  await page.goto("/resources");
  await page.getByLabel("Title", { exact: true }).fill("Hashing lecture");
  await page.getByLabel("Text", { exact: true }).fill("Hash tables map keys to values by applying a hash function to each key.");
  await page.getByRole("button", { name: "Add pasted text" }).click();
  await expect(page.getByRole("button", { name: "Hashing lecture", exact: true })).toBeVisible();
  await page.goto("/tutor");
  await page.getByLabel("Ask a question").fill("How do hash tables map keys?");
  await page.getByRole("button", { name: "Ask tutor" }).click();
  const citation = page.getByRole("link", { name: /Hashing lecture/ }).first();
  await expect(citation).toBeVisible();
  await citation.click();
  await expect(page.locator(".chunk-focus")).toContainText("Hash tables map keys to values");
});

test("signing out everywhere ends the session", async ({ page }) => {
  await register(page, "settings");
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login\?next=/);
});

test("the brain lab works without loading third-party code", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!["localhost", "127.0.0.1"].includes(url.hostname)) external.push(url.hostname);
  });
  await register(page, "brain");
  await page.goto("/learn/brain");
  await page.getByRole("button", { name: /Occipital lobe/ }).click();
  await expect(page.getByRole("heading", { name: "Occipital lobe" })).toBeVisible();
  expect(external).toEqual([]);
});

test("the landing page explains the product and its live stack preview works", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Learn it by doing." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create your studio" }).first()).toHaveAttribute("href", "/register");
  await page.getByLabel("A stack program to run").fill("push 1, push 2, pop");
  await expect(page.getByText("Pop 2 from the top (s1).")).toBeVisible();
  await page.getByRole("button", { name: "push x, pop, pop" }).click();
  await expect(page.getByText(/pop requires a non-empty stack/)).toBeVisible();
});

test("the dashboard shows the learning loop with the next step", async ({ page }) => {
  await register(page, "dashboard");
  await expect(page.getByRole("list", { name: "Your learning loop" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Resources.*Add your first resource/ })).toBeVisible();
  await page.getByRole("tab", { name: "Activity" }).click();
  await expect(page.getByText(/Nothing yet/)).toBeVisible();
});
