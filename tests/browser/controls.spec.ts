import { test, expect, BrowserContext, Page } from "@playwright/test";
import { Permit, PermitType } from "../../src/domain/model";
import { emptyContent, precautionsFor } from "../../src/domain/permit-types";

const base = process.env.BROWSER_BASE_URL ?? "http://127.0.0.1:3107";
const origin = new URL(base).origin;
const run = Date.now().toString(36);
const contexts: Record<string, BrowserContext> = {};
let workPermit: Permit;
let workActivatedAt = 0;
async function request(
  role: string,
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const cookie = (await contexts[role].cookies())
    .map((item) => `${item.name}=${item.value}`)
    .join("; ");
  const response = await contexts[role].request.fetch(`/api${path}`, {
    method,
    data: body,
    headers: { Origin: origin, Cookie: cookie },
  });
  const data = await response.json();
  expect(response.ok(), JSON.stringify(data)).toBeTruthy();
  return data;
}
async function action(
  id: string,
  role: string,
  action: string,
  extra: Record<string, unknown> = {},
) {
  const detail = await request(role, `/permits/${id}`);
  return request(role, `/permits/${id}/actions`, {
    action,
    expectedRevision: detail.permit.revision,
    comment: "Browser verification: site conditions reviewed",
    ...extra,
  });
}
async function fixture(
  type: PermitType,
  title: string,
  active = false,
): Promise<Permit> {
  const now = Date.now();
  const gas = {
    oxygen: 20.9,
    lel: 0,
    testTime: new Date(now - 60000).toISOString(),
    testedBy: "Browser QA gas tester",
  };
  const typeData =
    type === "HOT_WORK"
      ? {
          ...gas,
          hotWorkType: "Welding",
          fireWatch: "Browser QA fire watch",
          extinguisher: "DCP 9 kg at access gate",
          clearanceRadius: 10,
        }
      : type === "CONFINED_SPACE"
        ? {
            ...gas,
            h2s: 0,
            co: 0,
            spaceId: "TK-204",
            entryPoint: "East manway",
            attendant: "Browser QA attendant",
            rescuePlan:
              "Standby rescue crew, tripod and retrieval winch; radio channel 3",
            ventilation: "Forced fresh air with continuous monitoring",
          }
        : {
            height: 6,
            accessMethod: "Scaffold",
            fallArrest: "Inspected harness and twin lanyard",
            anchorChecked: true,
            barricaded: true,
          };
  const p = await request("requester", "/permits", {
    ...emptyContent(type),
    title,
    team: "Browser QA maintenance",
    description: "Controlled browser verification job",
    exactLocation: "North platform, bay 2",
    equipmentId:
      type === "CONFINED_SPACE"
        ? "40000000-0000-4000-8000-000000000002"
        : "40000000-0000-4000-8000-000000000001",
    plannedStart: new Date(now - 120000).toISOString(),
    plannedEnd: new Date(now + 90 * 60000).toISOString(),
    hazards: ["Stored energy"],
    ppe: ["Safety helmet"],
    precautions: precautionsFor(type).map((item) => item.key),
    typeData,
  });
  await action(p.id, "requester", "submit");
  if (active) {
    await action(p.id, "area", "approve_area");
    await action(p.id, "safety", "approve_safety");
    await action(p.id, "requester", "activate");
  }
  return p;
}
test.beforeAll(async ({ browser }) => {
  for (const role of ["requester", "area", "safety", "admin"]) {
    contexts[role] = await browser.newContext({ baseURL: base });
    const result = await contexts[role].request.post("/api/auth/login", {
      data: { email: `${role}@permitdesk.test`, password: "PermitDesk!2026" },
      headers: { Origin: origin },
    });
    expect(result.ok()).toBeTruthy();
  }
  workPermit = await fixture(
    "WORKING_AT_HEIGHT",
    "Elapsed work logging verification",
    true,
  );
  workActivatedAt = Date.now();
});
test.afterAll(async () => {
  for (const context of Object.values(contexts)) await context.close();
});

test("all five adaptive drafts persist, register filters work, and QR opens an authenticated field view", async () => {
  const page = await contexts.requester.newPage();
  const cases = [
    {
      label: /^Hot work Welding/,
      field: "Type of hot work",
      value: "Grinding",
      select: true,
    },
    {
      label: /^Confined space entry Entry/,
      field: "Space ID",
      value: `SPACE-${run}`,
    },
    {
      label: /^Working at height Elevated/,
      field: "Working height",
      value: "8",
    },
    {
      label: /^Electrical \/ isolation De-energization/,
      field: "Voltage level",
      value: "415",
    },
    {
      label: /^Excavation Ground disturbance/,
      field: "Excavation depth",
      value: "1.8",
    },
  ];
  const ids: string[] = [];
  for (const [index, item] of cases.entries()) {
    await page.goto("/permits/new");
    await expect(
      page.getByRole("heading", { name: "Create permit" }),
    ).toBeVisible();
    await page.getByRole("button", { name: item.label }).click();
    await page
      .getByLabel("Work title", { exact: true })
      .fill(`Draft ${index} ${run}`);
    const created = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/permits") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const p = await response.json();
    ids.push(p.id);
    await expect(
      page.getByText(`${p.number} saved`, { exact: true }),
    ).toBeVisible();
    await page.goto(`/permits/${p.id}/edit`);
    await expect(page.getByLabel("Work title", { exact: true })).toHaveValue(
      `Draft ${index} ${run}`,
    );
    await page
      .getByRole("button", { name: "2 Location & time", exact: true })
      .click();
    await page
      .getByRole("combobox", { name: "Plant", exact: true })
      .selectOption({ label: "Chennai Works" });
    await page
      .getByRole("combobox", { name: "Area", exact: true })
      .selectOption({ label: "Utilities" });
    await page
      .getByRole("combobox", { name: "Equipment", exact: true })
      .selectOption("40000000-0000-4000-8000-000000000001");
    await page
      .getByRole("button", { name: "3 Site checks", exact: true })
      .click();
    if (item.select) await page.getByLabel(item.field).selectOption(item.value);
    else await page.getByLabel(item.field).fill(item.value);
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/permits/${p.id}`) &&
        response.request().method() === "PATCH",
    );
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    expect((await saved).status()).toBe(200);
    await expect(
      page.getByText(`${p.number} saved`, { exact: true }),
    ).toBeVisible();
    await page.reload();
    await page
      .getByRole("button", { name: "3 Site checks", exact: true })
      .click();
    await expect(page.getByLabel(item.field)).toHaveValue(item.value);
    if (item.field === "Excavation depth")
      await page.screenshot({
        path: ".local/qa/excavation-form.png",
        fullPage: true,
      });
  }
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Permit register", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Search permits").fill(run);
  await expect(page.locator("tbody tr")).toHaveCount(cases.length);
  await page.getByLabel("Filter by status").selectOption("DRAFT");
  await expect(page.locator("tbody tr")).toHaveCount(cases.length);
  await page.getByLabel("Filter by permit type").selectOption("HOT_WORK");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByLabel("Filter by permit type").selectOption("");
  await page
    .getByLabel("Filter by area")
    .selectOption("20000000-0000-4000-8000-000000000001");
  await expect(page.locator("tbody tr")).toHaveCount(cases.length);
  await page.getByRole("button", { name: "Dates", exact: true }).click();
  const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  await page.getByLabel("From", { exact: true }).fill(day);
  await page.getByLabel("To", { exact: true }).fill(day);
  await expect(page.locator("tbody tr")).toHaveCount(cases.length);
  await page.goto(`/permits/${ids[0]}`);
  await page
    .getByRole("button", { name: "Field view / QR", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  const qr = dialog.getByRole("img", { name: /QR code for/ });
  await expect(qr).toBeVisible();
  await expect
    .poll(() =>
      qr.evaluate((image) => (image as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  await dialog
    .getByRole("link", { name: "Open field view", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/field/${ids[0]}$`));
  await expect(
    page.getByText("WORK NOT YET AUTHORIZED", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Full permit & work log", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/permits/${ids[0]}$`));
  await page.close();
});

test("gas retest, overlap warnings, extension approval and rejection dialogs work", async () => {
  const hot = await fixture("HOT_WORK", `Hot work controls ${run}`, true);
  const confined = await fixture(
    "CONFINED_SPACE",
    `Confined-space review ${run}`,
  );
  const safety = await contexts.safety.newPage();
  const requester = await contexts.requester.newPage();
  await safety.goto(`/permits/${hot.id}`);
  await expect(
    safety.getByText("Simultaneous work in this area", { exact: true }),
  ).toBeVisible();
  await safety
    .getByRole("button", { name: "Suspend now", exact: true })
    .click();
  await expect(safety.getByText("STOP WORK", { exact: true })).toBeVisible();
  await expect(
    safety.getByRole("region", { name: "Start readiness" }),
  ).toBeVisible();
  for (const oxygen of ["18", "20.9"]) {
    await safety
      .getByRole("button", { name: "Record gas retest", exact: true })
      .click();
    const dialog = safety.getByRole("dialog");
    await dialog.getByLabel(/^Oxygen/).fill(oxygen);
    await dialog.getByLabel(/^LEL/).fill("0");
    await dialog
      .getByLabel("Test conditions", { exact: true })
      .fill(`Browser verification: oxygen ${oxygen}%, ventilation reassessed`);
    await dialog
      .getByRole("button", { name: "Record test", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    if (oxygen === "18") {
      await expect(
        safety.getByRole("button", { name: "Resume work", exact: true }),
      ).toHaveCount(0);
      await expect(
        safety.getByRole("region", { name: "Start readiness" }),
      ).toContainText("Oxygen must be 19.5-23.5%");
      await safety.setViewportSize({ width: 390, height: 844 });
      await expect
        .poll(() =>
          safety.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        )
        .toBe(true);
      await safety
        .getByRole("region", { name: "Start readiness" })
        .screenshot({ path: ".local/qa/readiness-mobile.png" });
      await safety.setViewportSize({ width: 1440, height: 1000 });
    } else {
      await expect(
        safety.getByRole("region", { name: "Start readiness" }),
      ).toContainText("Safety must resume the permit");
    }
  }
  await safety
    .getByRole("button", { name: "Resume work", exact: true })
    .click();
  await safety
    .getByRole("dialog")
    .getByLabel("Comment / reason", { exact: true })
    .fill("Fresh gas test acceptable; controls reinspected and team briefed");
  await safety
    .getByRole("dialog")
    .getByRole("button", { name: "Resume work", exact: true })
    .click();
  await expect(
    safety.getByText("WORK AUTHORIZED", { exact: true }),
  ).toBeVisible();
  await safety.getByRole("tab", { name: /Audit trail/ }).click();
  await expect(
    safety.getByText("Gas retest recorded", { exact: true }),
  ).toHaveCount(2);
  await safety.screenshot({
    path: ".local/qa/gas-retest-audit.png",
    fullPage: true,
  });
  const before = await request("requester", `/permits/${hot.id}`);
  await requester.goto(`/permits/${hot.id}`);
  await requester
    .getByRole("button", { name: "Request extension", exact: true })
    .click();
  await requester
    .getByRole("dialog")
    .getByRole("combobox", { name: "Additional hours", exact: true })
    .selectOption("2");
  await requester
    .getByRole("dialog")
    .getByLabel("Reason for extension", { exact: true })
    .fill(
      "Additional bracket alignment requires two hours; controls remain in place",
    );
  await requester
    .getByRole("dialog")
    .getByRole("button", { name: "Request extension", exact: true })
    .click();
  await expect(requester.getByRole("dialog")).toHaveCount(0);
  await safety.reload();
  await safety
    .getByRole("button", { name: "Approve extension", exact: true })
    .click();
  await safety
    .getByRole("dialog")
    .getByLabel("Comment / reason", { exact: true })
    .fill("Reassessed remaining scope and safeguards; two hours authorized");
  await safety
    .getByRole("dialog")
    .getByRole("button", { name: "Approve extension", exact: true })
    .click();
  await expect(safety.getByRole("dialog")).toHaveCount(0);
  const after = await request("requester", `/permits/${hot.id}`);
  expect(
    Date.parse(after.permit.plannedEnd) - Date.parse(before.permit.plannedEnd),
  ).toBe(7200000);
  await safety.goto(`/permits/${confined.id}`);
  await safety
    .getByRole("button", { name: "Reject permit", exact: true })
    .click();
  await expect(
    safety
      .getByRole("dialog")
      .getByRole("button", { name: "Reject permit", exact: true }),
  ).toBeDisabled();
  await safety
    .getByRole("dialog")
    .getByLabel("Reason for rejection", { exact: true })
    .fill("Rescue crew availability is not confirmed for this entry window");
  await safety
    .getByRole("dialog")
    .getByRole("button", { name: "Reject permit", exact: true })
    .click();
  await expect(
    safety.getByText("Rejected", { exact: true }).first(),
  ).toBeVisible();
  await action(hot.id, "requester", "cancel", {
    comment: "Browser verification complete; no physical work performed",
  });
  await safety.close();
  await requester.close();
});

test("administrator can create, assign and retire workspace records", async () => {
  const page = await contexts.admin.newPage();
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Administration", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Add user", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill(`QA technician ${run}`);
  await dialog
    .getByLabel("Email", { exact: true })
    .fill(`qa-${run}@permitdesk.test`);
  await dialog.getByLabel("Password").fill("BrowserQA!2026");
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await page
    .getByRole("button", { name: `Edit QA technician ${run}`, exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Role", exact: true })
    .selectOption("AREA_OWNER");
  await dialog
    .getByRole("group", { name: "Assigned areas" })
    .getByLabel(/Chennai Works.*Utilities/)
    .check();
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  const people = await request("admin", "/admin");
  const user = people.users.find(
    (person: any) => person.email === `qa-${run}@permitdesk.test`,
  );
  expect(user.role).toBe("AREA_OWNER");
  expect(user.areaIds).toContain("20000000-0000-4000-8000-000000000001");
  await page.getByRole("tab", { name: /Plant areas/ }).click();
  await page.getByRole("button", { name: "Add area", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill(`QA area ${run}`);
  await dialog
    .getByRole("combobox", { name: "Plant", exact: true })
    .selectOption({ label: "Chennai Works" });
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("tab", { name: /Equipment/ }).click();
  await page
    .getByRole("button", { name: "Add equipment item", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Name", { exact: true })
    .fill(`QA inspection rig ${run}`);
  await dialog.getByLabel("Equipment tag", { exact: true }).fill(`QA-${run}`);
  await dialog
    .getByRole("combobox", { name: /^Area/ })
    .selectOption({ label: `Chennai Works · QA area ${run}` });
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await page
    .getByRole("button", { name: `Edit QA-${run}`, exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Active", { exact: true }).uncheck();
  await dialog
    .getByRole("button", { name: "Save record", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("row").filter({ hasText: `QA-${run}` }),
  ).toContainText("Inactive");
  await page.close();
});

test("session startup shows recovery and confirms identity before showing controls", async () => {
  const page = await contexts.requester.newPage();
  let attempts = 0;
  await page.route("**/api/session", async (route) => {
    attempts++;
    if (attempts === 1)
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: "Temporary connection failure",
          code: "UNAVAILABLE",
        }),
      });
    else await route.continue();
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Connection interrupted", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Permit register", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Retry connection", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Permit register", exact: true }),
  ).toBeVisible();
  expect(attempts).toBe(2);
  await page.close();
});

test("work logging rejects unelapsed time and persists an authorized minute", async () => {
  const page = await contexts.requester.newPage();
  await page.goto(`/permits/${workPermit.id}`);
  await page.getByRole("tab", { name: "Work & handback", exact: true }).click();
  await page.getByRole("button", { name: "Log work", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/^Minutes worked/).fill("1");
  const note =
    "Browser verification: one authorized minute of simulated inspection recorded";
  await dialog.getByLabel("Work completed", { exact: true }).fill(note);
  if (Date.now() - workActivatedAt < 60000) {
    await dialog.getByRole("button", { name: "Log work", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("elapsed time");
  }
  // Observe actual elapsed authorization time; never forge an activation timestamp.
  await expect
    .poll(() => Date.now() - workActivatedAt, {
      timeout: 70000,
      intervals: [1000, 3000, 5000],
    })
    .toBeGreaterThanOrEqual(61000);
  await dialog.getByRole("button", { name: "Log work", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.locator(".work-log").filter({ hasText: note }),
  ).toBeVisible();
  const detail = await request("requester", `/permits/${workPermit.id}`);
  expect(
    detail.workLogs.some(
      (entry: any) => entry.minutes === 1 && entry.note === note,
    ),
  ).toBe(true);
  expect(
    detail.audit.some(
      (event: any) =>
        event.action === "WORK_LOGGED" && event.toValue.minutes === 1,
    ),
  ).toBe(true);
  await action(workPermit.id, "requester", "cancel", {
    comment: "Browser QA scenario finished; no physical plant work performed",
  });
  await page.close();
});

test("register pages through server-filtered results and resets the page when filters change", async () => {
  const title = `Pagination browser ${run}`;
  for (let i = 0; i < 27; i++)
    await fixture("WORKING_AT_HEIGHT", `${title} ${i}`);
  const page = await contexts.requester.newPage();
  await page.goto("/");
  await page.getByLabel("Search permits").fill(title);
  await expect(page.locator("tbody tr")).toHaveCount(25);
  const pages = page.getByRole("navigation", {
    name: "Permit pages",
    exact: true,
  });
  await expect(pages).toContainText("1–25 of 27");
  await pages.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(pages).toContainText("26–27 of 27");
  await expect(
    pages.getByRole("button", { name: "Next page", exact: true }),
  ).toBeDisabled();
  await page.getByLabel("Filter by status").selectOption("PENDING_APPROVAL");
  await expect(pages).toContainText("1–25 of 27");
  await expect(page.locator("tbody tr")).toHaveCount(25);
  await expect(
    pages.getByRole("button", { name: "Previous page", exact: true }),
  ).toBeDisabled();
  await page.close();
});


test("field status fails closed after a refresh failure and recovers on retry", async () => {
  const permit = await fixture("WORKING_AT_HEIGHT", `Field refresh ${run}`, true);
  const page = await contexts.requester.newPage();
  let fail = false;
  await page.route(`**/api/permits/${permit.id}`, async (route) => {
    if (!fail) return route.continue();
    await route.fulfill({ status: 503, json: { error: "Status service unavailable", code: "UNAVAILABLE" } });
  });
  await page.goto(`/field/${permit.id}`);
  await expect(page.getByText("WORK AUTHORIZED", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Request extension", exact: true })).toBeVisible();
  fail = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByText("STATUS NOT CONFIRMED", { exact: true })).toBeVisible();
  await expect(page.getByText("WORK AUTHORIZED", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Request extension", exact: true })).toHaveCount(0);
  await expect(page.getByText("Last known status", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole("button", { name: "Refresh permit status", exact: true })).toBeVisible();
  await page.screenshot({ path: ".local/qa/status-unconfirmed-mobile.png", fullPage: true });
  fail = false;
  await page.getByRole("button", { name: "Refresh permit status", exact: true }).click();
  await expect(page.getByText("WORK AUTHORIZED", { exact: true })).toBeVisible();
  await expect(page.getByText("Current permit status is not confirmed.", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Request extension", exact: true })).toBeVisible();
  await action(permit.id, "requester", "cancel");
  await page.close();
});

test("a delayed active response cannot overwrite a newer suspension", async () => {
  const permit = await fixture("WORKING_AT_HEIGHT", `Refresh ordering ${run}`, true);
  const active = await request("requester", `/permits/${permit.id}`);
  const page = await contexts.requester.newPage();
  let calls = 0;
  let release!: () => void;
  let delivered!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const completed = new Promise<void>((resolve) => { delivered = resolve; });
  await page.route(`**/api/permits/${permit.id}`, async (route) => {
    calls++;
    if (calls === 2) {
      await held;
      try { await route.fulfill({ json: active }); } finally { delivered(); }
    } else if (calls === 1) await route.fulfill({ json: active });
    else await route.continue();
  });
  try {
    await page.goto(`/permits/${permit.id}`);
    await expect(page.getByText("WORK AUTHORIZED", { exact: true })).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => calls).toBe(2);
    await action(permit.id, "safety", "suspend");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByText("STOP WORK", { exact: true })).toBeVisible();
    const lateResponse = page.waitForResponse((response) => response.url().endsWith(`/api/permits/${permit.id}`));
    release();
    await completed;
    await (await lateResponse).finished();
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(page.getByText("STOP WORK", { exact: true })).toBeVisible();
    await expect(page.getByText("WORK AUTHORIZED", { exact: true })).toHaveCount(0);
  } finally {
    release();
    await action(permit.id, "requester", "cancel");
    await page.close();
  }
});

test("safety can still stop work when the latest status read fails", async () => {
  const permit = await fixture("WORKING_AT_HEIGHT", `Emergency stale status ${run}`, true);
  const page = await contexts.safety.newPage();
  let fail = false;
  await page.route(`**/api/permits/${permit.id}`, async (route) => {
    if (!fail || route.request().method() !== "GET") return route.continue();
    await route.fulfill({ status: 503, json: { error: "Status unavailable", code: "UNAVAILABLE" } });
  });
  await page.goto(`/field/${permit.id}`);
  await expect(page.getByText("WORK AUTHORIZED", { exact: true })).toBeVisible();
  fail = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByText("STATUS NOT CONFIRMED", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Suspend now", exact: true }).click();
  await expect.poll(async () => (await request("safety", `/permits/${permit.id}`)).permit.status).toBe("SUSPENDED");
  fail = false;
  await page.getByRole("button", { name: "Refresh permit status", exact: true }).click();
  await expect(page.getByText("STOP WORK", { exact: true })).toBeVisible();
  await action(permit.id, "requester", "cancel");
  await page.close();
});
