import { config } from "dotenv";
import { pathToFileURL } from "node:url";
import { Actor, Permit, PermitType } from "../src/domain/model";
import { emptyContent, precautionsFor } from "../src/domain/permit-types";
import { hashPassword, loadActor } from "../src/server/auth";
import {
  databaseNow,
  expireDue,
  one,
  pool,
  transaction,
} from "../src/server/db";
import { actOnPermit, createPermit } from "../src/server/permits";
config({ path: ".env.local", quiet: true });
export const demoPassword = "PermitDesk!2026";
export const demoIds = {
  requester: "30000000-0000-4000-8000-000000000001",
  owner: "30000000-0000-4000-8000-000000000002",
  safety: "30000000-0000-4000-8000-000000000003",
  admin: "30000000-0000-4000-8000-000000000004",
  area: "20000000-0000-4000-8000-000000000001",
  otherArea: "20000000-0000-4000-8000-000000000004",
};
export function sampleTypeData(
  type: PermitType,
  now: Date,
): Record<string, string | number | boolean> {
  switch (type) {
    case "HOT_WORK":
      return {
        hotWorkType: "Welding",
        fireWatch: "S. Ravi",
        extinguisher: "DCP 9 kg beside north access gate",
        clearanceRadius: 10,
        lel: 0,
        oxygen: 20.9,
        testTime: now.toISOString(),
        testedBy: "Kavitha Rao",
      };
    case "CONFINED_SPACE":
      return {
        spaceId: "TK-204",
        entryPoint: "East manway, lower platform",
        oxygen: 20.9,
        lel: 0,
        h2s: 0,
        co: 0,
        testTime: now.toISOString(),
        testedBy: "Kavitha Rao",
        attendant: "P. Selvam",
        rescuePlan:
          "Non-entry retrieval using tripod and winch. Rescue team stationed at north gate; radio channel 3. Emergency contact: control room 100.",
        ventilation:
          "Forced fresh-air ventilation; continuous four-gas monitoring",
      };
    case "WORKING_AT_HEIGHT":
      return {
        height: 6,
        accessMethod: "Scaffold",
        fallArrest:
          "Inspected full-body harness with twin shock-absorbing lanyards; 100% tie-off",
        anchorChecked: true,
        barricaded: true,
      };
    case "EXCAVATION":
      return {
        depth: 1.8,
        diggingMethod: "Hand digging",
        utilityClearanceRef: "UC-204 / survey drawing UG-18 revision B",
        undergroundServices:
          "Water line located and marked. Electrical route traced; agreed exclusion zone marked with the utility owner.",
        groundProtection:
          "Competent person selected trench shielding under design TS-18; adjacent foundations assessed before digging.",
        safeAccess:
          "Inspected secured ladder at east end; access kept clear and escape route briefed.",
        waterControls:
          "Stop on rain or water ingress. Pump and discharge route prepared; reinspect before resuming.",
        competentPerson: "V. Karthik, excavation supervisor",
        inspectionTime: now.toISOString(),
        utilitiesMarked: true,
        edgesBarricaded: true,
      };
    case "ELECTRICAL_LOTO":
      return {
        equipmentTag: "MCC-03",
        voltage: 415,
        isolationPoints: "MCC-03 main incomer\nLocal disconnect LDI-03",
        lockNumbers: "LK-201\nLK-202",
        tagNumbers: "TAG-201\nTAG-202",
        earthed: true,
        testedDeadBy: "V. Karthik, authorized electrician",
      };
  }
}
export async function seed() {
  if (process.env.ALLOW_DEMO_SEED !== "true")
    throw new Error(
      "Set ALLOW_DEMO_SEED=true explicitly before creating demo users with public credentials",
    );
  const lock = await pool().connect();
  try {
    await lock.query("SELECT pg_advisory_lock(hashtext('permitdesk_seed'))");
    const passwordHash = await hashPassword(demoPassword);
    await transaction(async (c) => {
      await c.query(
        `INSERT INTO plants(id,name) VALUES('10000000-0000-4000-8000-000000000001','Chennai Works'),('10000000-0000-4000-8000-000000000002','Hosur Works') ON CONFLICT DO NOTHING`,
      );
      for (const [suffix, plant, name] of [
        ["1", "1", "Utilities"],
        ["2", "1", "Production"],
        ["3", "2", "Utilities"],
        ["4", "2", "Packaging"],
      ]) {
        await c.query(
          "INSERT INTO areas(id,plant_id,name) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
          [
            `20000000-0000-4000-8000-${suffix.padStart(12, "0")}`,
            `10000000-0000-4000-8000-${plant.padStart(12, "0")}`,
            name,
          ],
        );
      }
      for (const [id, name, email, role] of [
        [
          demoIds.requester,
          "Arun Kumar",
          "requester@permitdesk.test",
          "REQUESTER",
        ],
        [demoIds.owner, "Meera Iyer", "area@permitdesk.test", "AREA_OWNER"],
        [
          demoIds.safety,
          "Kavitha Rao",
          "safety@permitdesk.test",
          "SAFETY_OFFICER",
        ],
        [demoIds.admin, "Lakshmikanth", "admin@permitdesk.test", "ADMIN"],
      ]) {
        await c.query(
          "INSERT INTO users(id,name,email,role,password_hash) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
          [id, name, email, role, passwordHash],
        );
      }
      await c.query(
        `INSERT INTO user_areas(user_id,area_id) VALUES($1,'20000000-0000-4000-8000-000000000001'),($1,'20000000-0000-4000-8000-000000000002') ON CONFLICT DO NOTHING`,
        [demoIds.owner],
      );
      for (const [suffix, area, tag, name] of [
        ["1", "1", "PR-101", "North pipe rack"],
        ["2", "1", "TK-204", "Process water tank"],
        ["3", "2", "CV-012", "Assembly conveyor"],
        ["4", "2", "MCC-03", "Motor control centre"],
        ["5", "3", "CMP-007", "Air compressor"],
        ["6", "4", "RF-002", "Packaging roof access"],
      ]) {
        await c.query(
          "INSERT INTO equipment(id,area_id,tag,name) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
          [
            `40000000-0000-4000-8000-${suffix.padStart(12, "0")}`,
            `20000000-0000-4000-8000-${area.padStart(12, "0")}`,
            tag,
            name,
          ],
        );
      }
      await c.query(
        "CREATE TABLE IF NOT EXISTS demo_seed_records(key text PRIMARY KEY,permit_id uuid NOT NULL REFERENCES permits(id))",
      );
    });
    const requester = (await loadActor(demoIds.requester))!;
    const owner = (await loadActor(demoIds.owner))!;
    const safety = (await loadActor(demoIds.safety))!;
    const scenarios: {
      key: string;
      type: PermitType;
      asset: number;
      title: string;
      state: Permit["status"];
      future?: boolean;
    }[] = [
      {
        key: "active-hot",
        type: "HOT_WORK",
        asset: 1,
        title: "Weld support bracket on north pipe rack",
        state: "ACTIVE",
      },
      {
        key: "pending-entry",
        type: "CONFINED_SPACE",
        asset: 2,
        title: "Inspect tank lining through east manway",
        state: "PENDING_APPROVAL",
      },
      {
        key: "approved-height",
        type: "WORKING_AT_HEIGHT",
        asset: 3,
        title: "Replace overhead conveyor sensor",
        state: "APPROVED",
        future: true,
      },
      {
        key: "suspended-loto",
        type: "ELECTRICAL_LOTO",
        asset: 4,
        title: "Inspect MCC-03 outgoing breaker contacts",
        state: "SUSPENDED",
      },
      {
        key: "draft-hot",
        type: "HOT_WORK",
        asset: 5,
        title: "Repair compressor outlet pipe support",
        state: "DRAFT",
      },
      {
        key: "closed-hot",
        type: "HOT_WORK",
        asset: 1,
        title: "Grind sharp edge on maintenance platform",
        state: "CLOSED",
      },
      {
        key: "verified-loto",
        type: "ELECTRICAL_LOTO",
        asset: 4,
        title: "Replace panel cooling fan under isolation",
        state: "CLOSED_VERIFIED",
      },
      {
        key: "rejected-entry",
        type: "CONFINED_SPACE",
        asset: 2,
        title: "Clean sediment from process water tank",
        state: "REJECTED",
      },
      {
        key: "expired-hot",
        type: "HOT_WORK",
        asset: 1,
        title: "Cut redundant support during previous window",
        state: "EXPIRED",
      },
      {
        key: "cancelled-height",
        type: "WORKING_AT_HEIGHT",
        asset: 6,
        title: "Inspect packaging roof access guardrail",
        state: "CANCELLED",
      },
    ];
    scenarios.push({
      key: "pending-excavation",
      type: "EXCAVATION",
      asset: 1,
      title: "Expose buried water line beside north pipe rack",
      state: "PENDING_APPROVAL",
    });
    for (const s of scenarios) {
      if (await one("SELECT 1 FROM demo_seed_records WHERE key=$1", [s.key]))
        continue;
      const now = await databaseNow();
      const content = {
        ...emptyContent(s.type),
        equipmentId: `40000000-0000-4000-8000-${String(s.asset).padStart(12, "0")}`,
        title: s.title,
        team: "South Coast Maintenance / Team A",
        description: `${s.title}. Work limited to the identified equipment and marked access zone. Stop work immediately if plant conditions change.`,
        exactLocation:
          "North access platform, bay 2; equipment boundary marked on site",
        plannedStart: new Date(
          now.getTime() + (s.future ? 30 : -45) * 60000,
        ).toISOString(),
        plannedEnd: new Date(
          now.getTime() +
            (s.state === "EXPIRED"
              ? 30000
              : s.state === "ACTIVE"
                ? 90 * 60000
                : 4 * 3600000),
        ).toISOString(),
        hazards:
          s.type === "WORKING_AT_HEIGHT"
            ? ["Falls", "Falling objects"]
            : s.type === "ELECTRICAL_LOTO"
              ? ["Electric shock", "Stored energy"]
              : ["Fire / explosion", "Stored energy"],
        ppe: ["Safety helmet", "Safety footwear", "Gloves", "Eye protection"],
        precautions: precautionsFor(s.type).map((p) => p.key),
        additionalPrecautions:
          "Keep the control room informed before starting. Suspend on alarm or shift handover.",
        workOrderRef: `WO-${2400 + scenarios.indexOf(s)}`,
        typeData: sampleTypeData(s.type, now),
      };
      if (s.type === "CONFINED_SPACE")
        content.hazards = [
          "Toxic atmosphere",
          "Oxygen deficiency",
          "Stored energy",
        ];
      if (s.type === "EXCAVATION") {
        content.hazards = [
          "Ground collapse",
          "Underground services",
          "Water ingress",
        ];
        content.exactLocation =
          "Ground-level trench east of PR-101, between marked survey stakes E1 and E2";
      }
      if (s.key === "closed-hot") content.typeData.hotWorkType = "Grinding";
      let p = await createPermit(requester, content);
      const act = async (
        actor: Actor,
        action: string,
        comment: string,
        extra: Record<string, unknown> = {},
      ) => {
        await actOnPermit(p.id, actor, {
          action,
          expectedRevision: p.revision,
          comment,
          ...extra,
        });
        p = (await one<Permit>("SELECT * FROM permits WHERE id=$1", [p.id]))!;
      };
      if (s.state === "CANCELLED")
        await act(
          requester,
          "cancel",
          "Demo scenario: work deferred to the next shutdown",
        );
      else if (s.state !== "DRAFT") {
        await act(requester, "submit", "Demo scenario: work request submitted");
        if (s.state === "REJECTED")
          await act(
            safety,
            "reject",
            "Rescue team not available for this entry. Re-plan the job with confirmed rescue cover.",
          );
        else if (!["PENDING_APPROVAL", "EXPIRED"].includes(s.state)) {
          await act(
            owner,
            "approve_area",
            "Demo scenario: equipment released, area inspected and production interface checked",
          );
          await act(
            safety,
            "approve_safety",
            "Demo scenario: precautions, PPE and emergency arrangements verified",
          );
          if (s.state !== "APPROVED") {
            await act(
              requester,
              "activate",
              "Demo scenario: team briefed; work started inside authorization window",
            );
            if (s.state === "SUSPENDED")
              await act(
                safety,
                "suspend",
                "Shift handover: work stopped pending site reinspection",
              );
            else if (["CLOSED", "CLOSED_VERIFIED"].includes(s.state)) {
              await act(
                requester,
                "close",
                "Work complete. Tools and temporary materials removed; team clear of the equipment.",
              );
              if (s.state === "CLOSED_VERIFIED")
                await act(
                  safety,
                  "verify",
                  "Area inspected clean; equipment handed back safely to production.",
                  { areaClean: true, equipmentSafe: true },
                );
            }
          }
        }
      }
      await pool().query(
        "INSERT INTO demo_seed_records(key,permit_id) VALUES($1,$2)",
        [s.key, p.id],
      );
      console.log(`Seeded ${p.number}: ${s.state}`);
    }
    const expiringExample = await one<{ plannedEnd: string }>(
      "SELECT p.planned_end FROM permits p JOIN demo_seed_records d ON d.permit_id=p.id WHERE d.key='expired-hot' AND p.status<>'EXPIRED'",
    );
    if (expiringExample) {
      const remaining =
        Date.parse(expiringExample.plannedEnd) -
        (await databaseNow()).getTime();
      if (remaining > 0)
        await new Promise((resolve) => setTimeout(resolve, remaining + 100));
    }
    await expireDue();
    console.log(
      "Demo seed ready: 4 role users, 2 plants, 4 areas, 6 equipment items and 11 permit scenarios.",
    );
  } finally {
    await lock.query("SELECT pg_advisory_unlock(hashtext('permitdesk_seed'))");
    lock.release();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  seed()
    .then(() => pool().end())
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
