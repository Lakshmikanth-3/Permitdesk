import { z } from "zod";
import {
  DomainError,
  PermitContent,
  PermitType,
  permitTypes,
  ensure,
} from "./model";

export interface Field {
  key: string;
  label: string;
  kind:
    "text" | "textarea" | "number" | "datetime-local" | "checkbox" | "select";
  unit?: string;
  options?: readonly string[];
  min?: number;
  max?: number;
  hint?: string;
}
export interface TypeDefinition {
  label: string;
  shortLabel: string;
  description: string;
  fields: Field[];
  precautions: { key: string; label: string }[];
  gasTestRequired?: boolean;
}
// One registry drives server validation, creation inputs, detail fields and seeded examples.
// Add a permit type here and to the PermitType union; no copied form or lifecycle route.
export const typeDefinitions: Record<PermitType, TypeDefinition> = {
  EXCAVATION: {
    label: "Excavation",
    shortLabel: "Excavation",
    description: "Ground disturbance with utility and collapse controls",
    fields: [
      {
        key: "depth",
        label: "Excavation depth",
        kind: "number",
        unit: "metres",
        min: 0.1,
        max: 50,
      },
      {
        key: "diggingMethod",
        label: "Digging method",
        kind: "select",
        options: ["Hand digging", "Mechanical excavation", "Vacuum excavation"],
      },
      {
        key: "utilityClearanceRef",
        label: "Utility clearance reference",
        kind: "text",
        hint: "Approved survey or drawing reference",
      },
      {
        key: "undergroundServices",
        label: "Underground services and isolation",
        kind: "textarea",
        hint: "Known lines, marked locations and agreed protection or isolation",
      },
      {
        key: "groundProtection",
        label: "Ground and collapse protection plan",
        kind: "textarea",
        hint: "Record the competent person's chosen protection and its design reference",
      },
      { key: "safeAccess", label: "Safe access and escape", kind: "textarea" },
      {
        key: "waterControls",
        label: "Water and weather controls",
        kind: "textarea",
      },
      {
        key: "competentPerson",
        label: "Competent person inspecting the excavation",
        kind: "text",
      },
      {
        key: "inspectionTime",
        label: "Site inspection time",
        kind: "datetime-local",
      },
      {
        key: "utilitiesMarked",
        label: "Underground services located and marked",
        kind: "checkbox",
      },
      {
        key: "edgesBarricaded",
        label: "Excavation edges barricaded",
        kind: "checkbox",
      },
    ],
    precautions: [
      {
        key: "utility-clearance",
        label: "Utility clearance checked before ground disturbance",
      },
      {
        key: "ground-support",
        label:
          "Competent person confirms ground protection and adjacent structure stability",
      },
      {
        key: "spoil-and-plant",
        label:
          "Spoil heaps and mobile plant kept outside the assessed edge exclusion zone",
      },
      {
        key: "weather-review",
        label:
          "Stop and reinspect after rain, water ingress or a change in ground conditions",
      },
    ],
  },
  HOT_WORK: {
    gasTestRequired: true,
    label: "Hot work",
    shortLabel: "Hot work",
    description: "Welding, grinding, cutting or soldering",
    fields: [
      {
        key: "hotWorkType",
        label: "Type of hot work",
        kind: "select",
        options: ["Welding", "Grinding", "Cutting", "Soldering"],
      },
      { key: "fireWatch", label: "Fire watch assigned", kind: "text" },
      {
        key: "extinguisher",
        label: "Extinguisher type present",
        kind: "text",
        hint: "Type, capacity and location",
      },
      {
        key: "clearanceRadius",
        label: "Combustibles cleared",
        kind: "number",
        unit: "metres",
        min: 10,
        max: 1000,
      },
      { key: "lel", label: "LEL", kind: "number", unit: "%", min: 0, max: 100 },
      {
        key: "oxygen",
        label: "Oxygen",
        kind: "number",
        unit: "%",
        min: 0,
        max: 100,
      },
      { key: "testTime", label: "Gas test time", kind: "datetime-local" },
      { key: "testedBy", label: "Gas tested by", kind: "text" },
    ],
    precautions: [
      { key: "fire-watch", label: "Fire watch briefed and present" },
      {
        key: "combustibles",
        label: "Combustibles removed within the declared radius",
      },
      {
        key: "fire-controls",
        label: "Extinguisher inspected and access clear",
      },
      {
        key: "post-watch",
        label: "Post-work fire watch arranged for at least 60 minutes",
      },
    ],
  },
  CONFINED_SPACE: {
    gasTestRequired: true,
    label: "Confined space entry",
    shortLabel: "Confined space",
    description: "Entry into tanks, vessels, pits and enclosed spaces",
    fields: [
      { key: "spaceId", label: "Space ID", kind: "text" },
      { key: "entryPoint", label: "Entry point", kind: "text" },
      {
        key: "oxygen",
        label: "Oxygen",
        kind: "number",
        unit: "%",
        min: 0,
        max: 100,
      },
      { key: "lel", label: "LEL", kind: "number", unit: "%", min: 0, max: 100 },
      {
        key: "h2s",
        label: "Hydrogen sulphide",
        kind: "number",
        unit: "ppm",
        min: 0,
        max: 10000,
      },
      {
        key: "co",
        label: "Carbon monoxide",
        kind: "number",
        unit: "ppm",
        min: 0,
        max: 10000,
      },
      {
        key: "testTime",
        label: "Atmospheric test time",
        kind: "datetime-local",
      },
      { key: "testedBy", label: "Atmosphere tested by", kind: "text" },
      { key: "attendant", label: "Standby attendant", kind: "text" },
      { key: "rescuePlan", label: "Rescue plan", kind: "textarea" },
      { key: "ventilation", label: "Ventilation method", kind: "text" },
    ],
    precautions: [
      { key: "isolation", label: "All energy and process sources isolated" },
      {
        key: "rescue",
        label: "Rescue team, retrieval equipment and communications ready",
      },
      {
        key: "ventilation",
        label: "Ventilation established and continuous monitoring arranged",
      },
      {
        key: "attendant",
        label: "Attendant briefed; entry and exit register ready",
      },
    ],
  },
  WORKING_AT_HEIGHT: {
    label: "Working at height",
    shortLabel: "At height",
    description: "Elevated work with controlled access and fall protection",
    fields: [
      {
        key: "height",
        label: "Working height",
        kind: "number",
        unit: "metres",
        min: 0.1,
        max: 1000,
      },
      {
        key: "accessMethod",
        label: "Access method",
        kind: "select",
        options: ["Scaffold", "Ladder", "MEWP", "Rope"],
      },
      { key: "fallArrest", label: "Fall arrest equipment", kind: "textarea" },
      {
        key: "anchorChecked",
        label: "Anchor point inspected and checked",
        kind: "checkbox",
      },
      { key: "barricaded", label: "Area below barricaded", kind: "checkbox" },
    ],
    precautions: [
      {
        key: "access-inspected",
        label: "Access equipment inspected before use",
      },
      { key: "rescue-height", label: "Fall rescue arrangements communicated" },
      { key: "tools-secured", label: "Tools secured and drop zone controlled" },
    ],
  },
  ELECTRICAL_LOTO: {
    label: "Electrical / isolation",
    shortLabel: "Electrical / LOTO",
    description: "De-energization, lockout, tagout and verification",
    fields: [
      { key: "equipmentTag", label: "Equipment tag", kind: "text" },
      {
        key: "voltage",
        label: "Voltage level",
        kind: "number",
        unit: "V",
        min: 0,
        max: 1000000,
      },
      {
        key: "isolationPoints",
        label: "Isolation points",
        kind: "textarea",
        hint: "One isolation point per line",
      },
      {
        key: "lockNumbers",
        label: "Lock numbers",
        kind: "textarea",
        hint: "One lock number per line",
      },
      {
        key: "tagNumbers",
        label: "Tag numbers",
        kind: "textarea",
        hint: "One tag number per line",
      },
      { key: "earthed", label: "Earthing applied", kind: "checkbox" },
      { key: "testedDeadBy", label: "Tested dead by", kind: "text" },
    ],
    precautions: [
      {
        key: "energy-sources",
        label: "All electrical and stored energy sources identified",
      },
      {
        key: "locks",
        label: "Personal locks and tags applied at every isolation point",
      },
      {
        key: "try-out",
        label: "Zero energy verified with an inspected tester",
      },
    ],
  },
};
export const sharedPrecautions = [
  {
    key: "site-inspected",
    label: "Work area inspected and hazards communicated",
  },
  {
    key: "toolbox-talk",
    label: "Toolbox briefing completed with the work team",
  },
  {
    key: "emergency-access",
    label: "Emergency access and escape routes clear",
  },
];
export const hazardOptions = [
  "Fire / explosion",
  "Stored energy",
  "Electric shock",
  "Toxic atmosphere",
  "Oxygen deficiency",
  "Falls",
  "Falling objects",
  "Moving machinery",
  "Pressurised lines",
  "Heat / burns",
  "Ground collapse",
  "Underground services",
  "Water ingress",
];
export const ppeOptions = [
  "Safety helmet",
  "Safety footwear",
  "Gloves",
  "Eye protection",
  "Face shield",
  "Hearing protection",
  "Flame-resistant clothing",
  "Full-body harness",
  "Respiratory protection",
];
export function precautionsFor(type: PermitType) {
  return [...sharedPrecautions, ...typeDefinitions[type].precautions];
}

const draftSchema = z
  .object({
    type: z.enum(permitTypes),
    equipmentId: z.uuid().nullable(),
    title: z.string().trim().max(160),
    team: z.string().trim().max(200),
    description: z.string().trim().max(4000),
    exactLocation: z.string().trim().max(500),
    plannedStart: z.iso.datetime({ offset: true }).nullable(),
    plannedEnd: z.iso.datetime({ offset: true }).nullable(),
    hazards: z.array(z.string().trim().min(1).max(100)).max(30),
    ppe: z.array(z.string().trim().min(1).max(100)).max(30),
    precautions: z.array(z.string().max(100)).max(30),
    additionalPrecautions: z.string().trim().max(2000),
    workOrderRef: z.string().trim().max(100),
    referenceUrl: z
      .union([z.literal(""), z.url({ protocol: /^https?$/ })])
      .refine((v) => v.length <= 2000),
    typeData: z.record(
      z.string().max(80),
      z.union([z.string().max(4000), z.number().finite(), z.boolean()]),
    ),
  })
  .strict();
export function validateContent(
  raw: unknown,
  complete = false,
  now = new Date(),
): PermitContent {
  const parsed = draftSchema.safeParse(raw);
  if (!parsed.success)
    throw new DomainError(
      "INVALID_FIELDS",
      parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
      422,
    );
  const data = parsed.data;
  const def = typeDefinitions[data.type];
  const errors: string[] = [];
  const fieldKeys = new Set(def.fields.map((f) => f.key));
  if (Object.keys(data.typeData).some((k) => !fieldKeys.has(k)))
    errors.push("Unknown type-specific field");
  if (
    data.precautions.some(
      (k) => !precautionsFor(data.type).some((p) => p.key === k),
    )
  )
    errors.push("Unknown precaution");
  if (new Set(data.precautions).size !== data.precautions.length)
    errors.push("Duplicate precautions");
  for (const f of def.fields) {
    const value = data.typeData[f.key];
    if (value === undefined || value === "") {
      if (complete) errors.push(`${f.label} is required`);
      continue;
    }
    if (
      f.kind === "number" &&
      (typeof value !== "number" ||
        value < (f.min ?? -Infinity) ||
        value > (f.max ?? Infinity))
    )
      errors.push(`${f.label} must be between ${f.min} and ${f.max}`);
    if (
      f.kind === "checkbox" &&
      (typeof value !== "boolean" || (complete && !value))
    )
      errors.push(`${f.label} must be confirmed`);
    if (f.kind === "select" && !f.options?.includes(String(value)))
      errors.push(`${f.label} has an invalid option`);
    if (
      ["text", "textarea"].includes(f.kind) &&
      (typeof value !== "string" || !value.trim())
    )
      errors.push(`${f.label} is required`);
    if (
      f.kind === "datetime-local" &&
      (typeof value !== "string" ||
        !z.iso.datetime({ offset: true }).safeParse(value).success ||
        Date.parse(String(value)) > now.getTime())
    )
      errors.push(`${f.label} must be a valid timestamp, not in the future`);
  }
  if (
    data.plannedStart &&
    data.plannedEnd &&
    Date.parse(data.plannedEnd) <= Date.parse(data.plannedStart)
  )
    errors.push("End must be after start");
  if (complete) {
    if (!data.equipmentId) errors.push("Equipment is required");
    for (const k of ["title", "team", "description", "exactLocation"] as const)
      if (!data[k]) errors.push(`${k} is required`);
    if (!data.plannedStart || !data.plannedEnd)
      errors.push("Start and end are required");
    if (data.plannedEnd && Date.parse(data.plannedEnd) <= now.getTime())
      errors.push("Validity window has already ended");
    if (
      data.plannedStart &&
      data.plannedEnd &&
      Date.parse(data.plannedEnd) - Date.parse(data.plannedStart) > 8 * 3600000
    )
      errors.push("Initial validity is limited to one eight-hour shift");
    if (!data.hazards.length || !data.ppe.length)
      errors.push("Identify hazards and required PPE");
    if (
      precautionsFor(data.type).some((p) => !data.precautions.includes(p.key))
    )
      errors.push("Complete every required precaution");
    if (data.type === "ELECTRICAL_LOTO") {
      const counts = ["isolationPoints", "lockNumbers", "tagNumbers"].map(
        (k) =>
          String(data.typeData[k] ?? "")
            .split("\n")
            .filter((v) => v.trim()).length,
      );
      if (!counts[0] || counts.some((n) => n !== counts[0]))
        errors.push("Provide one lock and tag number for each isolation point");
    }
    validateAtmosphere(data, false, now, errors);
  }
  if (errors.length)
    throw new DomainError("INVALID_FIELDS", errors.join("; "), 422);
  return data;
}
export function validateAtmosphere(
  data: Pick<PermitContent, "type" | "typeData">,
  fresh: boolean,
  now: Date,
  errors: string[] = [],
) {
  if (!typeDefinitions[data.type].gasTestRequired) return;
  const v = data.typeData;
  if (Number(v.oxygen) < 19.5 || Number(v.oxygen) > 23.5)
    errors.push("Oxygen must be 19.5-23.5% under the demo site policy");
  if (Number(v.lel) !== 0)
    errors.push("LEL must be 0% under the demo site policy");
  if (
    data.type === "CONFINED_SPACE" &&
    (Number(v.h2s) >= 10 || Number(v.co) >= 25)
  )
    errors.push(
      "Atmospheric readings exceed the demo site limits (H2S <10 ppm, CO <25 ppm)",
    );
  if (
    fresh &&
    (!v.testTime ||
      now.getTime() - Date.parse(String(v.testTime)) > 60 * 60000 ||
      Date.parse(String(v.testTime)) > now.getTime())
  )
    errors.push(
      "A gas test within the last 60 minutes is required before starting or resuming",
    );
  if (fresh && errors.length)
    throw new DomainError("UNSAFE_ATMOSPHERE", errors.join("; "), 422);
}
export function emptyContent(type: PermitType = "HOT_WORK"): PermitContent {
  return {
    type,
    equipmentId: null,
    title: "",
    team: "",
    description: "",
    exactLocation: "",
    plannedStart: null,
    plannedEnd: null,
    hazards: [],
    ppe: [],
    precautions: [],
    additionalPrecautions: "",
    workOrderRef: "",
    referenceUrl: "",
    typeData: {},
  };
}

const gasFieldKeys = new Set([
  "oxygen",
  "lel",
  "h2s",
  "co",
  "testTime",
  "testedBy",
]);
export function gasFieldsFor(type: PermitType): Field[] {
  return typeDefinitions[type].gasTestRequired
    ? typeDefinitions[type].fields.filter((field) =>
        gasFieldKeys.has(field.key),
      )
    : [];
}
export function validateGasRetest(
  type: PermitType,
  raw: unknown,
  now: Date,
): Record<string, string | number> {
  const fields = gasFieldsFor(type);
  ensure(
    fields.length,
    "WRONG_TYPE",
    "This permit does not require atmospheric testing",
    422,
  );
  const shape: Record<string, z.ZodType> = {};
  for (const field of fields) {
    shape[field.key] =
      field.kind === "number"
        ? z
            .number()
            .finite()
            .min(field.min ?? 0)
            .max(field.max ?? 10000)
        : field.kind === "datetime-local"
          ? z.iso.datetime({ offset: true })
          : z.string().trim().min(1).max(200);
  }
  const result = z.object(shape).strict().safeParse(raw);
  if (!result.success)
    throw new DomainError(
      "INVALID_GAS_TEST",
      result.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; "),
      422,
    );
  const data = result.data as Record<string, string | number>;
  ensure(
    Date.parse(String(data.testTime)) <= now.getTime(),
    "FUTURE_GAS_TEST",
    "The test time cannot be in the future",
    422,
  );
  // An unsafe observation must still be recordable. Resume applies the safe limits.
  return data;
}
