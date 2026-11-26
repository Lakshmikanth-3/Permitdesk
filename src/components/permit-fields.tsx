"use client";
import { Check, Minus } from "lucide-react";
import { PermitContent } from "@/domain/model";
import { typeDefinitions } from "@/domain/permit-types";
import { formatDate } from "./ui";
export function PermitFields({
  permit,
}: {
  permit: Pick<PermitContent, "type" | "typeData">;
}) {
  return (
    <dl className="field-grid">
      {typeDefinitions[permit.type].fields.map((field) => {
        const value = permit.typeData[field.key];
        return (
          <div
            key={field.key}
            className={field.kind === "textarea" ? "field-wide" : ""}
          >
            <dt>{field.label}</dt>
            <dd>
              {value === undefined || value === "" ? (
                <span className="muted">Not recorded</span>
              ) : field.kind === "checkbox" ? (
                <span className={value ? "confirmed" : "not-confirmed"}>
                  {value ? <Check size={17} /> : <Minus size={17} />}{" "}
                  {value ? "Confirmed" : "Not confirmed"}
                </span>
              ) : field.kind === "datetime-local" ? (
                formatDate(String(value))
              ) : (
                <>
                  {String(value)}
                  {field.unit && (
                    <span className="field-unit"> {field.unit}</span>
                  )}
                </>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
