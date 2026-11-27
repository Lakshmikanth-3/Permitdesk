"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ClipboardCheck,
  MapPin,
  Save,
  ShieldCheck,
} from "lucide-react";
import { Permit, PermitContent, PermitType } from "@/domain/model";
import {
  emptyContent,
  hazardOptions,
  ppeOptions,
  precautionsFor,
  typeDefinitions,
} from "@/domain/permit-types";
import { Action } from "@/domain/lifecycle";
import { api, send } from "./api-client";
import { useAuth } from "./providers";
import { ErrorBanner, formatDate, Loading, TypeIcon, TypeLabel } from "./ui";
import { PermitFields } from "./permit-fields";
interface Catalog {
  plants: { id: string; name: string }[];
  areas: { id: string; name: string; plantId: string }[];
  equipment: { id: string; name: string; tag: string; areaId: string }[];
}
const steps = [
  "Work details",
  "Location & time",
  "Site checks",
  "Hazards & controls",
  "Review",
];
const toInput = (value: string | null) =>
  value
    ? new Date(Date.parse(value) + 330 * 60000).toISOString().slice(0, 16)
    : "";
const fromInput = (value: string) =>
  value ? new Date(`${value}+05:30`).toISOString() : null;
function extractContent(p: Permit): PermitContent {
  return Object.fromEntries(
    Object.keys(emptyContent()).map((key) => [
      key,
      p[key as keyof PermitContent],
    ]),
  ) as unknown as PermitContent;
}
export function PermitForm({ id: initialId }: { id?: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const [content, setContent] = useState<PermitContent>(() => ({
    ...emptyContent(),
    plannedStart: new Date().toISOString(),
    plannedEnd: new Date(Date.now() + 14400000).toISOString(),
  }));
  const [catalog, setCatalog] = useState<Catalog>({
    plants: [],
    areas: [],
    equipment: [],
  });
  const [permit, setPermit] = useState<Permit | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(0);
  const [plant, setPlant] = useState("");
  const [area, setArea] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(!initialId);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [comment, setComment] = useState("");
  const [allowed, setAllowed] = useState(true);
  const submitted = !!permit && permit.status !== "DRAFT";
  const scopeReadOnly = user?.role === "SAFETY_OFFICER";
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const cat = await api<Catalog>("/api/catalog");
        if (!alive) return;
        setCatalog(cat);
        if (initialId) {
          const detail = await api<{ permit: Permit; actions: Action[] }>(
            `/api/permits/${initialId}`,
          );
          if (!alive) return;
          setPermit(detail.permit);
          setContent(extractContent(detail.permit));
          setAllowed(detail.actions.includes("amend"));
          const equipment = cat.equipment.find(
            (e) => e.id === detail.permit.equipmentId,
          );
          const selectedArea = cat.areas.find(
            (a) => a.id === equipment?.areaId,
          );
          setArea(selectedArea?.id ?? "");
          setPlant(selectedArea?.plantId ?? "");
        }
      } catch (e) {
        if (alive) setError((e as Error).message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [initialId]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const update = <K extends keyof PermitContent>(
    key: K,
    value: PermitContent[K],
  ) => {
    setContent((previous) => ({ ...previous, [key]: value }));
    setDirty(true);
    setSaved("");
  };
  function typeChange(type: PermitType) {
    setContent((p) => ({
      ...p,
      type,
      typeData: {},
      precautions: p.precautions.filter((k) =>
        ["site-inspected", "toolbox-talk", "emergency-access"].includes(k),
      ),
    }));
    setDirty(true);
    setSaved("");
  }
  function fieldChange(
    key: string,
    value: string | number | boolean | undefined,
  ) {
    const data = { ...content.typeData };
    if (value === undefined) delete data[key];
    else data[key] = value;
    update("typeData", data);
  }
  function toggle(key: "hazards" | "ppe" | "precautions", value: string) {
    update(
      key,
      content[key].includes(value)
        ? content[key].filter((v) => v !== value)
        : [...content[key], value],
    );
  }
  async function save(): Promise<Permit> {
    if (permit && !dirty) return permit;
    if (permit) {
      await send(
        `/api/permits/${permit.id}`,
        {
          expectedRevision: permit.revision,
          comment: submitted ? comment : "Draft updated",
          content,
        },
        "PATCH",
      );
      const detail = await api<{ permit: Permit }>(`/api/permits/${permit.id}`);
      setPermit(detail.permit);
      setDirty(false);
      return detail.permit;
    }
    const created = await send<Permit>("/api/permits", content);
    setPermit(created);
    setDirty(false);
    return created;
  }
  async function saveDraft(exit = false) {
    setBusy(true);
    setError("");
    try {
      const p = await save();
      setSaved(`${p.number} saved`);
      if (exit) router.push(`/permits/${p.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function finish() {
    setBusy(true);
    setError("");
    try {
      const p = await save();
      if (p.status === "DRAFT")
        await send(`/api/permits/${p.id}/actions`, {
          action: "submit",
          expectedRevision: p.revision,
          comment: "Submitted for area and safety approval",
        });
      router.push(`/permits/${p.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <Loading label="Preparing permit form…" />;
  if (
    !allowed ||
    (!initialId && user && !["REQUESTER", "ADMIN"].includes(user.role))
  )
    return (
      <>
        <ErrorBanner message="You cannot create or edit this permit in your current role or its current state." />
        <Link
          className="button secondary"
          href={initialId ? `/permits/${initialId}` : "/"}
        >
          Return to permits
        </Link>
      </>
    );
  const selectedEquipment = catalog.equipment.find(
    (e) => e.id === content.equipmentId,
  );
  const selectedArea = catalog.areas.find((a) => a.id === area);
  const selectedPlant = catalog.plants.find((p) => p.id === plant);
  return (
    <>
      <Link className="back-link" href={permit ? `/permits/${permit.id}` : "/"}>
        <ChevronLeft size={17} />
        Permit register
      </Link>
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            {submitted ? "AMENDMENT" : (permit?.number ?? "NEW REQUEST")}
          </div>
          <h1>{initialId ? "Edit permit" : "Create permit"}</h1>
          <p>
            {submitted
              ? "Changes invalidate the current approvals. Both reviewers must approve again."
              : "Define the job and the conditions that make it safe to proceed."}
          </p>
        </div>
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => void saveDraft()}
        >
          <Save size={17} />
          {busy ? "Saving…" : submitted ? "Save changes" : "Save draft"}
        </button>
      </div>
      <div className="form-layout">
        <aside className="form-steps" aria-label="Permit creation steps">
          {steps.map((label, index) => (
            <button
              key={label}
              className={`${index === step ? "current" : ""} ${index < step ? "complete" : ""}`}
              onClick={() => setStep(index)}
            >
              <span>{index < step ? <Check size={16} /> : index + 1}</span>
              <strong>{label}</strong>
            </button>
          ))}
          <div className="form-step-note">
            <ShieldCheck size={22} />
            <p>Saving a draft does not authorize work.</p>
          </div>
        </aside>
        <div className="form-main">
          {error && <ErrorBanner message={error} />}{" "}
          {saved && (
            <div className="success-banner" role="status">
              <Check size={17} />
              {saved}
            </div>
          )}
          <section className="panel form-panel">
            <div className="section-heading">
              <div>
                <span className="eyebrow">
                  STEP {step + 1} OF {steps.length}
                </span>
                <h2>{steps[step]}</h2>
              </div>
              <span className="step-count mono">0{step + 1} / 05</span>
            </div>
            {step === 0 && (
              <>
                <div className="field-label">Permit type</div>
                <div className="type-picker">
                  {Object.entries(typeDefinitions).map(([key, def]) => (
                    <button
                      key={key}
                      className={`type-option ${content.type === key ? "selected" : ""}`}
                      disabled={scopeReadOnly}
                      onClick={() => typeChange(key as PermitType)}
                    >
                      <TypeIcon type={key as PermitType} size={23} />
                      <strong>{def.label}</strong>
                      <span>{def.description}</span>
                      {content.type === key && (
                        <Check size={17} className="type-option-check" />
                      )}
                    </button>
                  ))}
                </div>
                <div className="form-fields">
                  <label>
                    Work title
                    <input
                      value={content.title}
                      readOnly={scopeReadOnly}
                      maxLength={160}
                      onChange={(e) => update("title", e.target.value)}
                      placeholder="e.g. Weld a support bracket on the north pipe rack"
                    />
                  </label>
                  <label>
                    Contractor / team
                    <input
                      value={content.team}
                      readOnly={scopeReadOnly}
                      maxLength={200}
                      onChange={(e) => update("team", e.target.value)}
                      placeholder="Company and team performing the work"
                    />
                  </label>
                  <label>
                    Work description
                    <textarea
                      rows={4}
                      value={content.description}
                      readOnly={scopeReadOnly}
                      onChange={(e) => update("description", e.target.value)}
                      maxLength={4000}
                      placeholder="Describe the exact job, its boundaries and the equipment affected."
                    />
                  </label>
                  <div className="requester-display">
                    <span>Requester</span>
                    <strong>{permit?.requesterName ?? user?.name}</strong>
                    <span>Recorded from your signed-in account</span>
                  </div>
                </div>
              </>
            )}
            {step === 1 && (
              <div className="form-fields">
                <div className="form-grid">
                  <label>
                    Plant
                    <select
                      value={plant}
                      disabled={scopeReadOnly}
                      onChange={(e) => {
                        setPlant(e.target.value);
                        setArea("");
                        update("equipmentId", null);
                      }}
                    >
                      <option value="">Select plant</option>
                      {catalog.plants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Area
                    <select
                      value={area}
                      disabled={!plant || scopeReadOnly}
                      onChange={(e) => {
                        setArea(e.target.value);
                        update("equipmentId", null);
                      }}
                    >
                      <option value="">Select area</option>
                      {catalog.areas
                        .filter((a) => a.plantId === plant)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
                <label>
                  Equipment
                  <select
                    value={content.equipmentId ?? ""}
                    disabled={!area || scopeReadOnly}
                    onChange={(e) =>
                      update("equipmentId", e.target.value || null)
                    }
                  >
                    <option value="">Select equipment</option>
                    {catalog.equipment
                      .filter((e) => e.areaId === area)
                      .map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.tag} · {e.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Exact work location
                  <textarea
                    rows={2}
                    readOnly={scopeReadOnly}
                    value={content.exactLocation}
                    maxLength={500}
                    onChange={(e) => update("exactLocation", e.target.value)}
                    placeholder="Floor, bay, elevation and access point"
                  />
                </label>
                <div className="form-section-label">
                  <ClockIcon />
                  Validity window <span>India Standard Time · UTC+05:30</span>
                </div>
                <div className="form-grid">
                  <label>
                    Planned start
                    <input
                      type="datetime-local"
                      readOnly={scopeReadOnly}
                      value={toInput(content.plannedStart)}
                      onChange={(e) =>
                        update("plannedStart", fromInput(e.target.value))
                      }
                    />
                  </label>
                  <label>
                    Planned end
                    <input
                      type="datetime-local"
                      readOnly={scopeReadOnly}
                      value={toInput(content.plannedEnd)}
                      onChange={(e) =>
                        update("plannedEnd", fromInput(e.target.value))
                      }
                    />
                  </label>
                </div>
                <p className="input-hint">
                  Initial permits cover a maximum of eight hours. Approval does
                  not allow an early start.
                </p>
                <div className="form-grid">
                  <label>
                    Work order reference{" "}
                    <span className="optional">Optional</span>
                    <input
                      readOnly={scopeReadOnly}
                      value={content.workOrderRef}
                      maxLength={100}
                      onChange={(e) => update("workOrderRef", e.target.value)}
                      placeholder="WO-2401"
                    />
                  </label>
                  <label>
                    Reference URL <span className="optional">Optional</span>
                    <input
                      type="url"
                      readOnly={scopeReadOnly}
                      value={content.referenceUrl}
                      onChange={(e) => update("referenceUrl", e.target.value)}
                      placeholder="https://…"
                    />
                  </label>
                </div>
              </div>
            )}
            {step === 2 && (
              <>
                <div className="type-section-heading">
                  <TypeIcon type={content.type} size={24} />
                  <div>
                    <strong>{typeDefinitions[content.type].label}</strong>
                    <p>Record the conditions and checks at the work site.</p>
                  </div>
                </div>
                <div className="form-grid type-fields">
                  {typeDefinitions[content.type].fields.map((field) => (
                    <label
                      key={field.key}
                      className={
                        field.kind === "textarea"
                          ? "field-wide"
                          : field.kind === "checkbox"
                            ? "check-field"
                            : ""
                      }
                    >
                      {field.kind === "checkbox" ? (
                        <>
                          <input
                            type="checkbox"
                            checked={content.typeData[field.key] === true}
                            onChange={(e) =>
                              fieldChange(field.key, e.target.checked)
                            }
                          />
                          <span>{field.label}</span>
                        </>
                      ) : (
                        <>
                          <span>
                            {field.label}
                            {field.unit && (
                              <span className="field-unit">
                                {" "}
                                ({field.unit})
                              </span>
                            )}
                          </span>
                          {field.kind === "textarea" ? (
                            <textarea
                              rows={3}
                              value={String(content.typeData[field.key] ?? "")}
                              onChange={(e) =>
                                fieldChange(field.key, e.target.value)
                              }
                            />
                          ) : field.kind === "select" ? (
                            <select
                              value={String(content.typeData[field.key] ?? "")}
                              onChange={(e) =>
                                fieldChange(field.key, e.target.value)
                              }
                            >
                              <option value="">Select</option>
                              {field.options?.map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type={field.kind}
                              min={field.min}
                              max={field.max}
                              step={field.kind === "number" ? "any" : undefined}
                              value={
                                field.kind === "datetime-local"
                                  ? toInput(
                                      content.typeData[field.key]
                                        ? String(content.typeData[field.key])
                                        : null,
                                    )
                                  : String(content.typeData[field.key] ?? "")
                              }
                              onChange={(e) =>
                                fieldChange(
                                  field.key,
                                  field.kind === "number"
                                    ? e.target.value === ""
                                      ? undefined
                                      : Number(e.target.value)
                                    : field.kind === "datetime-local"
                                      ? (fromInput(e.target.value) ?? undefined)
                                      : e.target.value,
                                )
                              }
                            />
                          )}{" "}
                          {field.hint && <small>{field.hint}</small>}
                          {field.key === "equipmentTag" && selectedEquipment && (
                            <small>
                              Must match selected equipment: {selectedEquipment.tag}
                            </small>
                          )}
                        </>
                      )}
                    </label>
                  ))}
                </div>
                {["HOT_WORK", "CONFINED_SPACE"].includes(content.type) && (
                  <div className="info-note">
                    Gas tests must be no more than 60 minutes old when starting
                    or resuming work. Test timestamps are entered in IST.
                  </div>
                )}
              </>
            )}
            {step === 3 && (
              <div className="controls-form">
                <fieldset disabled={scopeReadOnly}>
                  <legend>Hazards identified</legend>
                  <p className="muted">
                    Select every hazard relevant to this job.
                  </p>
                  <div className="check-grid">
                    {hazardOptions.map((value) => (
                      <label className="check-option" key={value}>
                        <input
                          type="checkbox"
                          checked={content.hazards.includes(value)}
                          onChange={() => toggle("hazards", value)}
                        />
                        <span>{value}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <fieldset disabled={scopeReadOnly}>
                  <legend>PPE required</legend>
                  <div className="check-grid">
                    {ppeOptions.map((value) => (
                      <label className="check-option" key={value}>
                        <input
                          type="checkbox"
                          checked={content.ppe.includes(value)}
                          onChange={() => toggle("ppe", value)}
                        />
                        <span>{value}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend>Precautions checklist</legend>
                  <p className="muted">
                    Confirm each item after it has been checked on site.
                  </p>
                  <div className="precaution-checks">
                    {precautionsFor(content.type).map((value) => (
                      <label className="check-option" key={value.key}>
                        <input
                          type="checkbox"
                          checked={content.precautions.includes(value.key)}
                          onChange={() => toggle("precautions", value.key)}
                        />
                        <span>{value.label}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label>
                  Additional precautions{" "}
                  <span className="optional">Optional</span>
                  <textarea
                    rows={3}
                    value={content.additionalPrecautions}
                    onChange={(e) =>
                      update("additionalPrecautions", e.target.value)
                    }
                    maxLength={2000}
                  />
                </label>
              </div>
            )}
            {step === 4 && (
              <div className="review-content">
                <div className="review-title">
                  <TypeLabel type={content.type} />
                  <h3>{content.title || "Untitled draft"}</h3>
                  <p>
                    {content.description || "No work description recorded."}
                  </p>
                </div>
                <dl className="field-grid">
                  <div>
                    <dt>Team</dt>
                    <dd>{content.team || "Not set"}</dd>
                  </div>
                  <div>
                    <dt>Location</dt>
                    <dd>
                      {selectedPlant?.name ?? "Not set"} ·{" "}
                      {selectedArea?.name ?? "Not set"}
                      <br />
                      {selectedEquipment?.tag} {selectedEquipment?.name}
                    </dd>
                  </div>
                  <div className="field-wide">
                    <dt>Exact location</dt>
                    <dd>{content.exactLocation || "Not set"}</dd>
                  </div>
                  <div>
                    <dt>Start · IST</dt>
                    <dd>{formatDate(content.plannedStart)}</dd>
                  </div>
                  <div>
                    <dt>End · IST</dt>
                    <dd>{formatDate(content.plannedEnd)}</dd>
                  </div>
                </dl>
                <h3>Site checks</h3>
                <PermitFields permit={content} />
                <h3>Hazards & PPE</h3>
                <p>{content.hazards.join(", ") || "No hazards identified"}</p>
                <p>{content.ppe.join(", ") || "No PPE selected"}</p>
                <div className="review-controls">
                  <ShieldCheck size={20} />
                  <span>
                    <strong>
                      {content.precautions.length} /{" "}
                      {precautionsFor(content.type).length}
                    </strong>{" "}
                    precautions confirmed
                  </span>
                </div>
                <div className="info-note">
                  <ClipboardCheck size={20} />
                  <span>
                    Both the area owner and safety officer must approve before
                    this work can be activated.
                  </span>
                </div>
              </div>
            )}
            {submitted && (
              <label className="amendment-reason">
                Reason for amendment
                <textarea
                  rows={2}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Explain what changed and why"
                  maxLength={2000}
                />
              </label>
            )}
            <div className="form-navigation">
              <button
                className="button secondary"
                disabled={busy || step === 0}
                onClick={() => setStep(step - 1)}
              >
                Back
              </button>
              <div>
                {step < 4 ? (
                  <button
                    className="button primary"
                    onClick={() => setStep(step + 1)}
                  >
                    Continue
                  </button>
                ) : (
                  <>
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => void saveDraft(true)}
                    >
                      Save and exit
                    </button>
                    <button
                      className="button primary"
                      disabled={busy || (submitted && dirty && !comment.trim())}
                      onClick={() => void finish()}
                    >
                      {busy
                        ? "Saving…"
                        : submitted
                          ? "Save amendment"
                          : "Submit for approval"}
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>
          <div className="form-caption">
            <MapPin size={15} />
            <span>
              Work is authorized only for the equipment, scope and window
              recorded here.
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
function ClockIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}
