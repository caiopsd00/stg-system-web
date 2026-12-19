import { useState, type ReactNode } from "react";
import type { Catalog, Day, Entry, Media } from "../contracts/domain";
import {
  documentFields,
  documentImageSlots,
  normalizeInspectionResult,
} from "../contracts/inspection-template";
import { Field, Photos } from "./Fields";
import { Signature } from "./Signature";
import { AccordionRoot, Fold } from "./Accordion";
import { combineProgress, dayProgress, type Progress } from "./report-progress";
import {
  inspectionIdentityProgress,
  itemProgress,
  progress,
  type ItemChange,
} from "./inspection-progress";
import { InspectionChecklist } from "./InspectionChecklist";
import { ApplicableField } from "./EquipmentEditor";
import { ScheduleDays } from "./ScheduleDays";
import { dateISO, dateParts } from "../contracts/date-parts";
import { CatalogField } from "./CatalogField";
import type { FormIssue } from "../contracts/finalization-issues";
import { InlineError } from "./FormErrors";

const equipmentFieldKeys = [
  "001",
  "002",
  "003",
  "004",
  "005",
  "008",
  "equipmentBrand",
  "equipmentPlate",
  "equipmentFleet",
];
const readingFields = [
  ["007", "KM"],
  ["006", "Hor. Inferior"],
  ["hourmeterUpper", "Hor. Superior"],
] as const;

export function InspectionEditor({
  entry,
  onChange,
  identification,
  technicians,
  reloadCatalog,
  validationIssues,
}: {
  entry: Entry;
  onChange: (v: Entry) => void;
  identification: ReactNode;
  technicians: Catalog[];
  reloadCatalog: () => Promise<void>;
  validationIssues: FormIssue[];
}) {
  const p = entry.payload,
    [active, setActive] = useState<string[]>([]);
  const fieldError = (key: string) =>
    validationIssues.find((issue) => issue.key === key)?.message;
  const firstPending = p.sections
    .map((section: any) => ({
      section,
      item: section.items.find(
        (candidate: any) => itemProgress(candidate).state !== "complete",
      ),
    }))
    .find((candidate: any) => candidate.item);
  const days = (p.days || []) as Day[];
  const statuses: Record<string, Progress> = {
    schedule: combineProgress(
      days.map((day) => dayProgress(day, true)),
      "Cronograma não informado (opcional)",
    ),
    A: inspectionIdentityProgress(entry),
    B: combineProgress(
      p.sections.map((section: any) =>
        combineProgress(
          section.items.map(itemProgress),
          "Nenhum item nesta seção",
        ),
      ),
      "Checklist ainda não preenchido",
    ),
    C:
      normalizeInspectionResult(p.documentFields["011"] || "") &&
      p.technicianSignature?.uri &&
      (p.clientSignature?.uri || p.signature?.uri)
        ? progress("complete", "Resultado e assinaturas registrados")
        : progress("pending", "Preencha o resultado e as assinaturas"),
  };
  const pendingPaths: Record<string, string[]> = {
    A: ["A"],
    B: firstPending
      ? ["B", firstPending.section.id, firstPending.item.id]
      : ["B"],
  };
  for (const section of p.sections as any[]) {
    const incomplete = section.items.find(
      (candidate: any) => itemProgress(candidate).state !== "complete",
    );
    if (incomplete)
      pendingPaths[`B/${section.id}`] = ["B", section.id, incomplete.id];
  }
  const update = (patch: any) =>
    onChange({ ...entry, payload: { ...p, ...patch } });
  const updateItem: ItemChange = (sectionId, id, patch) =>
    update({
      sections: p.sections.map((s: any) =>
        s.id === sectionId
          ? {
              ...s,
              items: s.items.map((i: any) =>
                i.id === id
                  ? { ...i, ...patch, updatedAt: new Date().toISOString() }
                  : i,
              ),
            }
          : s,
      ),
    });
  function updateDocumentImages(slot: string, images: Media[]) {
    update({
      documentImages: { ...p.documentImages, [slot]: images },
    });
  }
  return (
    <AccordionRoot
      active={active}
      setActive={setActive}
      statuses={statuses}
      pendingPaths={pendingPaths}
      errorPaths={validationIssues.map((issue) => issue.path)}
    >
      <Fold
        id="A"
        title="Identificação e dados do equipamento"
        main
        status={statuses.A}
      >
        {identification}
        <h3>Dados do equipamento</h3>
        <div className="br-grid">
          {documentFields
            .filter((f) => equipmentFieldKeys.includes(f.key))
            .filter((f) => {
              const separate =
                "equipmentPlate" in p.documentFields ||
                "equipmentFleet" in p.documentFields;
              return f.key === "008"
                ? !separate
                : ["equipmentPlate", "equipmentFleet"].includes(f.key)
                  ? separate
                  : true;
            })
            .map((f) => (
              <Field
                key={f.key}
                label={f.label}
                value={p.documentFields[f.key]}
                readOnly
                onChange={() => {}}
              />
            ))}
        </div>
        <p className="muted">
          Dados do cadastro. Para criar ou alterar, use os botões do equipamento
          acima.
        </p>
        <h3>Horímetro e quilometragem</h3>
        <div className="br-grid">
          {readingFields.map(([key, label]) => (
            <ApplicableField
              key={key}
              label={label}
              numeric
              value={p.documentFields[key]}
              error={fieldError("document." + key)}
              onChange={(value) =>
                update({
                  documentFields: { ...p.documentFields, [key]: value },
                })
              }
            />
          ))}
        </div>
        <div className="br-grid">
          {documentFields
            .filter((f) => ["010", "012"].includes(f.key))
            .map((f) => (
              <Field
                key={f.key}
                label={f.label}
                error={fieldError(`document.${f.key}`)}
                type="date"
                value={dateISO(dateParts(p.documentFields[f.key] || ""))}
                onChange={(value) =>
                  update({
                    documentFields: {
                      ...p.documentFields,
                      [f.key]: value
                        ? value.split("-").reverse().join("/")
                        : "",
                    },
                  })
                }
              />
            ))}
        </div>
        <Fold
          id="A-imagens"
          title="Imagens do documento"
          summary={`${documentImageSlots.reduce((sum, slot) => sum + (p.documentImages[slot.key]?.length || 0), 0)} imagem(ns)`}
          status={progress(
            documentImageSlots.some(
              (slot) => p.documentImages[slot.key]?.length,
            )
              ? "complete"
              : "empty",
            "Imagens do equipamento e dos dados técnicos são opcionais",
          )}
        >
          {documentImageSlots.map((slot) => (
            <div key={slot.key}>
              <h4>{slot.label}</h4>
              <Photos
                title={slot.label}
                value={p.documentImages[slot.key] || []}
                onChange={(v) =>
                  update({
                    documentImages: { ...p.documentImages, [slot.key]: v },
                  })
                }
              />
            </div>
          ))}
        </Fold>
      </Fold>
      <Fold
        id="schedule"
        title="Cronograma de atendimento"
        main
        status={statuses.schedule}
      >
        <ScheduleDays
          days={days}
          entry={entry}
          technicians={technicians}
          showTravel
          onChange={(days) => update({ days })}
        />
      </Fold>
      <InspectionChecklist
        sections={p.sections}
        documentImages={p.documentImages}
        status={statuses.B}
        validationIssues={validationIssues}
        onItemChange={updateItem}
        onDocumentImagesChange={updateDocumentImages}
        onReveal={setActive}
      />
      <Fold id="C" title="Assinatura e finalização" main status={statuses.C}>
        <div className="br-grid">
          <label>
            RESULTADO DA VISTORIA
            <select
              aria-label="RESULTADO DA VISTORIA"
              value={normalizeInspectionResult(p.documentFields["011"] || "")}
              aria-invalid={!!fieldError("document.011")}
              onChange={(event) =>
                update({
                  documentFields: {
                    ...p.documentFields,
                    "011": event.target.value,
                  },
                })
              }
            >
              <option value="">Selecione</option>
              <option value="Aprovada">Aprovada</option>
              <option value="Rejeitada">Rejeitada</option>
            </select>
            <InlineError field="document.011" />
          </label>
        </div>
        <div className="br-inspection-approver">
          <CatalogField
            kind="technicians"
            label="Inspeção aprovada por"
            value={p.approvedByTechnicianId || null}
            unavailableLabel={p.documentFields["165"]}
            items={technicians}
            reload={reloadCatalog}
            onChange={(id, selected) =>
              update({
                approvedByTechnicianId: id,
                documentFields: {
                  ...p.documentFields,
                  "165": selected?.name || "",
                },
              })
            }
          />
          {!p.approvedByTechnicianId && p.documentFields["165"] && (
            <p className="muted">
              Aprovação anterior: {p.documentFields["165"]}. Selecione o
              cadastro correspondente para vincular.
            </p>
          )}
        </div>
        <Signature
          label="Assinatura do técnico"
          target={{
            kind: "inspections",
            recordId: entry.id,
            signerRole: "technician",
          }}
          defaultName={
            technicians.find((t) => t.id === entry.technicianId)?.name ||
            entry.technicianName ||
            p.documentFields["164"]
          }
          error={fieldError("technicianSignature")}
          value={p.technicianSignature}
          onChange={(technicianSignature: Media | undefined) =>
            update({ technicianSignature: technicianSignature || null })
          }
        />
        <Signature
          label="Assinatura do cliente"
          target={{
            kind: "inspections",
            recordId: entry.id,
            signerRole: "client",
          }}
          defaultName={entry.clientName || p.clientSnapshot?.name}
          error={fieldError("clientSignature")}
          value={p.clientSignature || p.signature}
          onChange={(clientSignature: Media | undefined) =>
            update({
              clientSignature: clientSignature || null,
              signature: undefined,
            })
          }
        />
        <p className="muted">
          A finalização exige todos os itens, resultado da vistoria e as duas
          assinaturas.
        </p>
      </Fold>
    </AccordionRoot>
  );
}
