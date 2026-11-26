"use client";
import { useCallback, useEffect, useState } from "react";
import { Plus, Settings2, SquarePen } from "lucide-react";
import { roles } from "@/domain/model";
import { useAuth } from "./providers";
import { api, send } from "./api-client";
import { Empty, ErrorBanner, Loading, Modal, roleLabel } from "./ui";
interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  areaIds: string[];
}
interface Area {
  id: string;
  name: string;
  plantId: string;
  plantName: string;
  active: boolean;
}
interface Equipment {
  id: string;
  name: string;
  tag: string;
  areaId: string;
  areaName: string;
  plantName: string;
  active: boolean;
}
interface Data {
  users: User[];
  areas: Area[];
  equipment: Equipment[];
  plants: { id: string; name: string }[];
}
type Section = "users" | "areas" | "equipment";
interface Draft {
  id?: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  areaIds: string[];
  password: string;
  plantId: string;
  areaId: string;
  tag: string;
}
const empty: Draft = {
  name: "",
  email: "",
  role: "REQUESTER",
  active: true,
  areaIds: [],
  password: "",
  plantId: "",
  areaId: "",
  tag: "",
};
export function AdminPanel() {
  const { user } = useAuth();
  const [data, setData] = useState<Data | null>(null);
  const [section, setSection] = useState<Section>("users");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    try {
      setData(await api<Data>("/api/admin"));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    if (user?.role === "ADMIN") void load();
  }, [user, load]);
  const close = useCallback(() => {
    if (!busy) setDraft(null);
  }, [busy]);
  if (user?.role !== "ADMIN")
    return <ErrorBanner message="Administrator access is required." />;
  if (!data)
    return error ? (
      <ErrorBanner message={error} />
    ) : (
      <Loading label="Loading administration…" />
    );
  const noun = { users: "user", areas: "area", equipment: "equipment item" }[
    section
  ];
  const update = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((previous) =>
      previous ? { ...previous, [key]: value } : previous,
    );
  async function save() {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const body =
        section === "users"
          ? {
              name: draft.name,
              email: draft.email,
              role: draft.role,
              active: draft.active,
              areaIds: draft.areaIds,
              ...(draft.password ? { password: draft.password } : {}),
            }
          : section === "areas"
            ? { name: draft.name, plantId: draft.plantId, active: draft.active }
            : {
                name: draft.name,
                tag: draft.tag,
                areaId: draft.areaId,
                active: draft.active,
              };
      await send(
        `/api/admin/${section}${draft.id ? `/${draft.id}` : ""}`,
        body,
        draft.id ? "PATCH" : "POST",
      );
      setDraft(null);
      setNotice(
        "Workspace record saved. User account changes revoke existing sessions.",
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">WORKSPACE SETTINGS</div>
          <h1>Administration</h1>
          <p>Keep people, areas and equipment aligned with the plant.</p>
        </div>
        <button
          className="button primary"
          onClick={() => {
            setError("");
            setDraft({
              ...empty,
              plantId: data.plants[0]?.id ?? "",
              areaId: data.areas[0]?.id ?? "",
            });
          }}
        >
          <Plus size={18} />
          Add {noun}
        </button>
      </div>
      {error && !draft && <ErrorBanner message={error} />}{" "}
      {notice && (
        <div className="success-banner" role="status">
          {notice}
        </div>
      )}
      <section className="register-panel">
        <div
          className="register-tabs"
          role="tablist"
          aria-label="Administration sections"
        >
          {(["users", "areas", "equipment"] as const).map((key) => (
            <button
              role="tab"
              aria-selected={section === key}
              className={section === key ? "active" : ""}
              key={key}
              onClick={() => {
                setSection(key);
                setError("");
              }}
            >
              {key === "users"
                ? "People & roles"
                : key === "areas"
                  ? "Plant areas"
                  : "Equipment"}
              <span>{data[key].length}</span>
            </button>
          ))}
        </div>
        <div className="admin-table-wrap">
          <table className="permit-table admin-table">
            <thead>
              <tr>
                {(section === "users"
                  ? ["Person", "Role", "Area assignments", "Status", ""]
                  : section === "areas"
                    ? ["Area", "Plant", "Status", ""]
                    : ["Equipment", "Tag", "Location", "Status", ""]
                ).map((label, i) => (
                  <th key={i}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section === "users"
                ? data.users.map((person) => (
                    <tr key={person.id}>
                      <td>
                        <strong>{person.name}</strong>
                        <span className="cell-secondary">{person.email}</span>
                      </td>
                      <td>{roleLabel[person.role]}</td>
                      <td>
                        {person.areaIds
                          .map((id) => {
                            const a = data.areas.find((a) => a.id === id);
                            return a ? `${a.plantName} · ${a.name}` : "";
                          })
                          .join(", ") || "—"}
                      </td>
                      <td>
                        <Active active={person.active} />
                      </td>
                      <td>
                        <button
                          className="icon-button"
                          aria-label={`Edit ${person.name}`}
                          onClick={() => {
                            setError("");
                            setDraft({ ...empty, ...person });
                          }}
                        >
                          <SquarePen size={18} />
                        </button>
                      </td>
                    </tr>
                  ))
                : section === "areas"
                  ? data.areas.map((area) => (
                      <tr key={area.id}>
                        <td>
                          <strong>{area.name}</strong>
                        </td>
                        <td>{area.plantName}</td>
                        <td>
                          <Active active={area.active} />
                        </td>
                        <td>
                          <button
                            className="icon-button"
                            aria-label={`Edit ${area.name}`}
                            onClick={() => {
                              setError("");
                              setDraft({ ...empty, ...area });
                            }}
                          >
                            <SquarePen size={18} />
                          </button>
                        </td>
                      </tr>
                    ))
                  : data.equipment.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.name}</strong>
                        </td>
                        <td>
                          <span className="mono">{item.tag}</span>
                        </td>
                        <td>
                          {item.plantName} · {item.areaName}
                        </td>
                        <td>
                          <Active active={item.active} />
                        </td>
                        <td>
                          <button
                            className="icon-button"
                            aria-label={`Edit ${item.tag}`}
                            onClick={() => {
                              setError("");
                              setDraft({ ...empty, ...item });
                            }}
                          >
                            <SquarePen size={18} />
                          </button>
                        </td>
                      </tr>
                    ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className="register-bottom">
        <Settings2 size={17} />
        <span>
          Retire areas and equipment to preserve their permit history. Existing
          records cannot be deleted.
        </span>
      </div>
      {draft && (
        <Modal title={`${draft.id ? "Edit" : "Add"} ${noun}`} onClose={close}>
          <div className="action-form">
            {error && <ErrorBanner message={error} />}
            <label>
              Name
              <input
                value={draft.name}
                maxLength={120}
                onChange={(e) => update("name", e.target.value)}
              />
            </label>
            {section === "users" ? (
              <>
                <label>
                  Email
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => update("email", e.target.value)}
                  />
                </label>
                <label>
                  Role
                  <select
                    value={draft.role}
                    onChange={(e) => update("role", e.target.value)}
                  >
                    {roles.map((role) => (
                      <option key={role} value={role}>
                        {roleLabel[role]}
                      </option>
                    ))}
                  </select>
                </label>
                {draft.role === "AREA_OWNER" && (
                  <fieldset>
                    <legend>Assigned areas</legend>
                    {data.areas.map((area) => (
                      <label key={area.id} className="check-option">
                        <input
                          type="checkbox"
                          checked={draft.areaIds.includes(area.id)}
                          onChange={() =>
                            update(
                              "areaIds",
                              draft.areaIds.includes(area.id)
                                ? draft.areaIds.filter((id) => id !== area.id)
                                : [...draft.areaIds, area.id],
                            )
                          }
                        />
                        <span>
                          {area.plantName} · {area.name}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}
                <label>
                  {draft.id ? "New password (optional)" : "Password"}
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    value={draft.password}
                    onChange={(e) => update("password", e.target.value)}
                  />
                  <small>
                    At least 12 characters. An account edit signs the user out.
                  </small>
                </label>
              </>
            ) : section === "areas" ? (
              <label>
                Plant
                <select
                  value={draft.plantId}
                  disabled={!!draft.id}
                  onChange={(e) => update("plantId", e.target.value)}
                >
                  {data.plants.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <label>
                  Equipment tag
                  <input
                    value={draft.tag}
                    maxLength={80}
                    onChange={(e) => update("tag", e.target.value)}
                  />
                </label>
                <label>
                  Area
                  <select
                    value={draft.areaId}
                    onChange={(e) => update("areaId", e.target.value)}
                  >
                    {data.areas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.plantName} · {a.name}
                      </option>
                    ))}
                  </select>
                  <small>
                    Equipment with permit history cannot move between areas.
                  </small>
                </label>
              </>
            )}
            <label className="check-option">
              <input
                type="checkbox"
                checked={draft.active}
                onChange={(e) => update("active", e.target.checked)}
              />
              <span>Active</span>
            </label>
            <div className="modal-actions">
              <button
                className="button secondary"
                disabled={busy}
                onClick={close}
              >
                Back
              </button>
              <button
                className="button primary"
                disabled={busy || !draft.name.trim()}
                onClick={() => void save()}
              >
                {busy ? "Saving…" : "Save record"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
function Active({ active }: { active: boolean }) {
  return (
    <span className={`small-tag ${active ? "approved" : "inactive"}`}>
      {active ? "Active" : "Inactive"}
    </span>
  );
}
