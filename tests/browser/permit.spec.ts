import { test, expect, Page, Browser } from "@playwright/test";
async function login(page: Page, role: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(`${role}@permitdesk.test`);
  await page.getByLabel("Password", { exact: true }).fill("PermitDesk!2026");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { name: "Permit register", exact: true }),
  ).toBeVisible();
}
test("request, independently approve, activate, suspend, resume and verify handback", async ({
  page,
  browser,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error("Browser exception:", error.message);
  });
  await login(page, "requester");
  await page.screenshot({
    path: ".local/qa/dashboard-desktop.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: "New permit" }).click();
  await page
    .getByRole("button", { name: /Working at height Elevated/ })
    .click();
  await page
    .getByLabel("Work title", { exact: true })
    .fill("Inspect north platform guardrail");
  await page
    .getByLabel("Contractor / team", { exact: true })
    .fill("Coastal Maintenance / scaffold team");
  await page
    .getByLabel("Work description", { exact: true })
    .fill(
      "Inspect guardrail fixings on the north access platform and replace the loose fastener. Keep the drop zone barricaded.",
    );
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Plant", exact: true })
    .selectOption({ label: "Chennai Works" });
  await page
    .getByRole("combobox", { name: "Area", exact: true })
    .selectOption({ label: "Utilities" });
  await page
    .getByRole("combobox", { name: "Equipment", exact: true })
    .selectOption({ label: "PR-101 · North pipe rack" });
  await page
    .getByLabel("Exact work location", { exact: true })
    .fill("North access platform, bay 2, elevation +6 m");
  await page
    .getByLabel("Planned end", { exact: true })
    .fill(new Date(Date.now() + (90 + 330) * 60000).toISOString().slice(0, 16));
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Working height").fill("6");
  await page.getByLabel("Access method").selectOption("Scaffold");
  await page
    .getByLabel("Fall arrest equipment")
    .fill(
      "Inspected full-body harness, twin shock-absorbing lanyard, continuous tie-off",
    );
  await page.getByLabel("Anchor point inspected and checked").check();
  await page.getByLabel("Area below barricaded").check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page
    .getByRole("group", { name: "Hazards identified" })
    .getByLabel("Falls", { exact: true })
    .check();
  await page
    .getByRole("group", { name: "PPE required" })
    .getByLabel("Full-body harness", { exact: true })
    .check();
  const precautions = page
    .getByRole("group", { name: "Precautions checklist" })
    .getByRole("checkbox");
  for (let i = 0; i < (await precautions.count()); i++)
    await precautions.nth(i).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page
    .getByRole("button", { name: "Submit for approval", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Inspect north platform guardrail",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/permits\/[a-f0-9-]{36}$/);
  const permitUrl = page.url();
  await expect(
    page.getByRole("button", { name: "Activate permit", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Approve as area owner", exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: ".local/qa/permit-pending-desktop.png",
    fullPage: true,
  });
  const ownerContext = await browser.newContext({
    baseURL: process.env.BROWSER_BASE_URL ?? "http://127.0.0.1:3107",
  });
  const owner = await ownerContext.newPage();
  await login(owner, "area");
  await owner.goto(permitUrl);
  await owner
    .getByRole("button", { name: "Approve as area owner", exact: true })
    .click();
  const ownerDialog = owner.getByRole("dialog");
  await ownerDialog
    .getByLabel("Comment / reason", { exact: true })
    .fill(
      "Production interface checked, access inspected and drop zone released.",
    );
  const canvas = ownerDialog.locator("canvas");
  const box = await canvas.boundingBox();
  if (box) {
    await owner.mouse.move(box.x + 30, box.y + 70);
    await owner.mouse.down();
    await owner.mouse.move(box.x + 80, box.y + 35);
    await owner.mouse.move(box.x + 120, box.y + 75);
    await owner.mouse.up();
  }
  await ownerDialog
    .getByRole("button", { name: "Approve as area owner", exact: true })
    .click();
  await expect(ownerDialog).toHaveCount(0);
  const safetyContext = await browser.newContext({
    baseURL: process.env.BROWSER_BASE_URL ?? "http://127.0.0.1:3107",
  });
  const safety = await safetyContext.newPage();
  await login(safety, "safety");
  await safety.goto(permitUrl);
  await safety
    .getByRole("button", { name: "Approve as safety officer", exact: true })
    .click();
  await safety
    .getByRole("dialog")
    .getByLabel("Comment / reason", { exact: true })
    .fill(
      "Harness, anchor, scaffold inspection and rescue arrangements verified.",
    );
  await safety
    .getByRole("dialog")
    .getByRole("button", { name: "Approve as safety officer", exact: true })
    .click();
  await expect(safety.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await page
    .getByRole("button", { name: "Activate permit", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Activate permit", exact: true })
    .click();
  await expect(
    page.getByText("WORK AUTHORIZED", { exact: true }),
  ).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Permit register", exact: true })).toBeVisible();
  await page.screenshot({
    path: ".local/qa/dashboard-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Permit register", exact: true })).toBeVisible();
  await expect.poll(async () => { const box = await page.locator(".sidebar").boundingBox(); return !!box && box.x + box.width <= 1; }).toBe(true);
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.screenshot({
    path: ".local/qa/dashboard-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.goto(permitUrl.replace("/permits/", "/field/"));
  await expect(
    page.getByText("WORK AUTHORIZED", { exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.screenshot({ path: ".local/qa/field-mobile.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(permitUrl);
  await safety.reload();
  await safety
    .getByRole("button", { name: "Suspend now", exact: true })
    .click();
  await expect(safety.getByText("STOP WORK", { exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Complete work", exact: true }),
  ).toHaveCount(0);
  await safety
    .getByRole("button", { name: "Resume work", exact: true })
    .click();
  await safety
    .getByRole("dialog")
    .getByLabel("Comment / reason", { exact: true })
    .fill(
      "Site reinspected after handover; controls unchanged and team rebriefed.",
    );
  await safety
    .getByRole("dialog")
    .getByRole("button", { name: "Resume work", exact: true })
    .click();
  await expect(
    safety.getByText("WORK AUTHORIZED", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole("button", { name: "Complete work", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Completion notes")
    .fill(
      "Guardrail fixings inspected and loose fastener replaced. Tools removed; team clear of the platform.",
    );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Complete work", exact: true })
    .click();
  await expect(
    page.getByText("Awaiting verification", { exact: true }),
  ).toBeVisible();
  await safety.reload();
  await safety
    .getByRole("button", { name: "Verify handback", exact: true })
    .click();
  await safety
    .getByRole("dialog")
    .getByLabel("Area inspected clean; tools and temporary materials removed")
    .check();
  await safety
    .getByRole("dialog")
    .getByLabel("Equipment safely handed back to the area owner")
    .check();
  await safety
    .getByRole("dialog")
    .getByLabel("Verification notes")
    .fill(
      "Area inspected clean. Equipment and access handed back safely to production.",
    );
  await safety
    .getByRole("dialog")
    .getByRole("button", { name: "Verify handback", exact: true })
    .click();
  await expect(
    safety.getByText("Verified closed", { exact: true }),
  ).toBeVisible();
  await safety.getByRole("tab", { name: /Audit trail/ }).click();
  await expect(
    safety.getByText("Permit status changed", { exact: true }).first(),
  ).toBeVisible();
  await safety.screenshot({
    path: ".local/qa/audit-desktop.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
  await ownerContext.close();
  await safetyContext.close();
});
