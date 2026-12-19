import type { Catalog, Entry, Kind } from "../contracts/domain";
import { newReport, singleService, type Report } from "../contracts/domain";
import {
  createTemplateSections,
  documentFields,
  normalizeInspectionResult,
} from "../contracts/inspection-template";

/** A blank record; the technician who creates it starts as the responsible. */
export function newRecord(
  kind: Kind,
  id: string,
  ownTechnician: Catalog | null | undefined,
): Entry {
  return {
    id,
    kind,
    number: "",
    clientId: null,
    technicianId: ownTechnician?.id || null,
    equipmentId: null,
    vehicleId: null,
    date: "",
    status: "draft",
    version: 0,
    createdAt: "",
    updatedAt: "",
    payload:
      kind === "reports"
        ? { ...newReport(), formRevision: 2 }
        : {
            formRevision: 2,
            days: [],
            id,
            name: "Inspeção BR LIFT",
            documentFields: Object.fromEntries(
              documentFields.map((f) => [
                f.key,
                ["009", "164"].includes(f.key)
                  ? ownTechnician?.name || ""
                  : f.defaultValue || "",
              ]),
            ),
            documentImages: {},
            sections: createTemplateSections(),
          },
  };
}

/** The copy opened for editing, moved to the current form revision. */
export function editableRecord(record: Entry): {
  entry: Entry;
  merged: boolean;
} {
  const next = structuredClone(record);
  next.payload.formRevision = 2;
  let merged = false;
  if (next.kind === "reports") {
    const report = next.payload as Report;
    merged = report.reasons.some((reason) => reason.services.length > 1);
    report.reasons = report.reasons.map((reason) => ({
      ...reason,
      services: [singleService(reason)],
    }));
  } else {
    next.payload.days ??= [];
    const result = normalizeInspectionResult(
      next.payload.documentFields?.["011"] || "",
    );
    if (result) next.payload.documentFields["011"] = result;
    if (next.payload.clientSignature === undefined)
      next.payload.clientSignature = next.payload.signature;
  }
  return { entry: next, merged };
}
