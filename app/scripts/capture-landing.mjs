// Captures real screens of the running app for the landing page (public/landing/*.jpg).
// Usage: start the API and web app, then `node scripts/capture-landing.mjs [baseURL]`.
// It signs up a fresh demo learner and creates real content first, so every picture shows working features.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public", "landing");
const base = process.argv[2] ?? "http://localhost:3000";
mkdirSync(out, { recursive: true });

const transcript = {
  segments: [
    { start: 4, end: 11, text: "A linked list stores each value in a node. Every node keeps a pointer to the next node." },
    { start: 12, end: 19, text: "Inserting after the head only rewires two pointers, so it takes constant time." },
    { start: 20, end: 28, text: "Reaching the k-th node means following k next pointers, so access by index is linear time." },
  ],
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: "dark" });
const shot = (name, target = page) => target.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 86 });

await page.goto(`${base}/register`);
await page.getByLabel("Email address").fill(`studio-${Date.now()}@example.com`);
await page.getByLabel("Password", { exact: true }).fill("landing-demo-passphrase");
await page.getByRole("button", { name: "Create account" }).click();
await page.waitForURL(/dashboard|\/$/);

// Resources + tutor with a verified citation.
await page.goto(`${base}/resources`);
await page.getByLabel("Title", { exact: true }).fill("Lecture 3 · Linked lists");
await page.locator(".paste-form select").selectOption("transcript");
await page.getByLabel("Text", { exact: true }).fill(JSON.stringify(transcript));
await page.getByRole("button", { name: "Add pasted text" }).click();
await page.getByRole("button", { name: "Lecture 3 · Linked lists", exact: true }).waitFor();
await page.goto(`${base}/tutor`);
await page.getByLabel("Ask a question").fill("Why is inserting after the head constant time?");
await page.getByRole("button", { name: "Ask tutor" }).click();
await page.locator(".grounded-claim").first().waitFor();
await shot("tutor", page.locator(".chat-main"));

// Quick Notes with a refined version.
await page.goto(`${base}/notes`);
await page.getByRole("button", { name: "Create a new note" }).click();
await page.getByLabel("Note title").fill("Pointers, in my own words");
await page
  .getByLabel("Raw note content")
  .fill(
    "A node holds a value and a `next` pointer.\n\nInsert after head: point the new node at head.next, then point head at the new node. Two pointer moves, O(1).\n\nIndexing walks the chain: O(n).",
  );
await page.getByRole("status").filter({ hasText: "All changes saved" }).waitFor();
await page.getByRole("button", { name: "Refine" }).click();
await page.locator(".refinement-review").waitFor();
await shot("notes", page.locator(".note-editor"));

// Code Lab: a stack run part-way through, with the trace visible.
await page.goto(`${base}/code-lab?module=stack`);
await page.getByRole("heading", { name: "Stack Lab" }).waitFor();
await page.locator(".monaco-editor .view-lines").first().waitFor({ timeout: 60_000 });
await page.getByRole("button", { name: "Run program" }).click();
await page.locator(".event-timeline li").first().waitFor();
for (let step = 0; step < 4; step += 1) await page.getByRole("button", { name: "Step", exact: true }).click();
await page.waitForTimeout(400);
await shot("lab", page.locator(".code-lab-workspace"));

// Linked List lab in prediction mode, with one server-judged prediction recorded.
await page.goto(`${base}/code-lab?module=linked-list`);
await page.getByRole("heading", { name: "Linked List Lab" }).waitFor();
await page.locator(".monaco-editor .view-lines").first().waitFor({ timeout: 60_000 });
await page.getByLabel("Predict next step").check();
await page.getByRole("button", { name: "Run program" }).click();
await page.getByLabel(/What happens at step 1/).selectOption("node_created");
await page.getByRole("button", { name: "Check prediction" }).click();
await page.getByRole("status").filter({ hasText: "Correct." }).waitFor();
await page.getByRole("button", { name: "Step", exact: true }).click();
await page.waitForTimeout(400);
await shot("lab-predict", page.locator(".code-lab-workspace"));

// Brain showcase with a region selected.
await page.goto(`${base}/learn/brain`);
await page.getByRole("button", { name: /Hippocampus/ }).click();
await page.waitForTimeout(1500);
await shot("brain", page.locator(".subject-visual-panel"));

// Evidence: a quiz and a prediction recorded, then My Learning.
await page.goto(`${base}/learning`);
await page
  .getByPlaceholder("Explain your reasoning in your own words.")
  .fill("Each node keeps a pointer to the next node, so following next links visits the list.");
await page.getByRole("button", { name: "Submit evidence" }).click();
await page.locator(".assessment-feedback").waitFor();
const layout = await page.locator(".learning-layout").boundingBox();
await page.screenshot({
  path: path.join(out, "learning.jpg"),
  type: "jpeg",
  quality: 86,
  clip: { x: layout.x, y: layout.y, width: layout.width, height: Math.min(layout.height, 760) },
});

await browser.close();
console.log(`Saved landing screenshots to ${out}`);
