"use client";
import { useCallback, useState } from "react";
import { Wind } from "lucide-react";
import { GasTest, Permit, PermitType } from "@/domain/model";
import { gasFieldsFor } from "@/domain/permit-types";
import { api, send } from "./api-client";
import { useAuth } from "./providers";
import { ErrorBanner, formatDate, Modal } from "./ui";

export function GasReadings({
  type,
  data,
}: {
  type: PermitType;
  data: Record<string, unknown>;
}) {
  return (
    <dl className="field-grid">
      {gasFieldsFor(type).map((field) => (
        <div key={field.key}>
          <dt>{field.label}</dt>
          <dd>
            {field.kind === "datetime-local"
              ? `${formatDate(String(data[field.key]))} IST`
              : `${String(data[field.key] ?? "Not recorded")}${field.unit ? ` ${field.unit}` : ""}`}
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function GasRetestHistory({
  type,
  tests,
}: {
  type: PermitType;
  tests: GasTest[];
}) {
  if (!tests.length) return null;
  return (
    <section className="panel">
      <h2>Gas retest history</h2>
      <p className="muted">
        Additional observations. The original approved site checks are preserved
        above.
      </p>
      {tests.map((test, index) => (
        <div className="gas-test-record" key={test.id}>
          <div className="section-heading">
            <h3>{index === 0 ? "Latest test" : "Previous test"}</h3>
            <span className="small-tag">Recorded by {test.actorName}</span>
          </div>
          <GasReadings type={type} data={test.data} />
          <p className="gas-test-comment">{test.comment}</p>
        </div>
      ))}
    </section>
  );
}
export function GasRetestButton({
  permit,
  onUpdated,
}: {
  permit: Permit;
  onUpdated: () => Promise<void>;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [comment, setComment] = useState("");
  const [values, setValues] = useState<Record<string, string | number>>({});
  const [revision, setRevision] = useState(permit.revision);
  const fields = gasFieldsFor(permit.type);
  const close = useCallback(() => {
    if (!busy) setOpen(false);
  }, [busy]);
  const complete = fields.every(
    (field) =>
      values[field.key] !== undefined &&
      String(values[field.key]).trim() !== "",
  );
  async function record() {
    setBusy(true);
    setError("");
    try {
      await send(`/api/permits/${permit.id}/actions`, {
        action: "record_gas_test",
        expectedRevision: revision,
        comment,
        gasTest: values,
      });
      setOpen(false);
      await onUpdated();
    } catch (failure) {
      setError((failure as Error).message);
      await onUpdated();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="button secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setValues({ testedBy: user?.name ?? "" });
          setComment("");
          setError("");
          setOpen(true);
          try {
            const fresh = await api<{ permit: Permit; serverTime: string }>(
              `/api/permits/${permit.id}`,
            );
            setRevision(fresh.permit.revision);
            setValues((previous) => ({ ...previous, testTime: fresh.serverTime }));
          } catch (failure) {
            setError((failure as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Wind size={18} />
        Record gas retest
      </button>
      {open && (
        <Modal title="Record gas retest" onClose={close}>
          <div className="action-form">
            {error && <ErrorBanner message={error} />}
            <div className="info-note">
              Record the actual readings, including unsafe results. Work remains
              suspended; a separate resume action checks the latest test.
            </div>
            <div className="form-grid">
              {fields.map((field) => (
                <label key={field.key}>
                  {field.label}
                  {field.unit ? ` (${field.unit})` : ""}
                  <input
                    disabled={busy}
                    type={
                      field.kind === "number"
                        ? "number"
                        : field.kind === "datetime-local"
                          ? "datetime-local"
                          : "text"
                    }
                    min={field.min}
                    max={field.max}
                    step={
                      field.kind === "number"
                        ? "any"
                        : field.kind === "datetime-local"
                          ? "1"
                          : undefined
                    }
                    value={
                      field.kind === "datetime-local"
                        ? values[field.key]
                          ? new Date(
                              Date.parse(String(values[field.key])) +
                                330 * 60000,
                            )
                              .toISOString()
                              .slice(0, 19)
                          : ""
                        : String(values[field.key] ?? "")
                    }
                    onChange={(event) =>
                      setValues((previous) => {
                        const result = { ...previous };
                        const value = event.target.value;
                        if (!value) delete result[field.key];
                        else
                          result[field.key] =
                            field.kind === "number"
                              ? Number(value)
                              : field.kind === "datetime-local"
                                ? new Date(`${value}+05:30`).toISOString()
                                : value;
                        return result;
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <p className="input-hint">
              Test time is IST. It must follow the latest suspension and any
              previous retest.
            </p>
            <label>
              Test conditions
              <textarea
                disabled={busy}
                rows={3}
                maxLength={4000}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder="Site conditions, ventilation and reason for retesting"
              />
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
                disabled={busy || !complete || !comment.trim()}
                onClick={() => void record()}
              >
                {busy ? "Recording…" : "Record test"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
