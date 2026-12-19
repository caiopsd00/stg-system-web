import type { Entry, Media } from "../contracts/domain";
import { dateISO, dateParts } from "../contracts/date-parts";
import { documentFields } from "../contracts/inspection-template";
import type { Progress } from "./report-progress";

export const situations = ["A", "B", "C", "D"] as const;
/** What the operator fills in one checklist item. */
export type ItemAnswer = {
  situation?: (typeof situations)[number] | "";
  observation?: string;
  images?: Media[];
};
export type ItemChange = (
  sectionId: string,
  itemId: string,
  patch: ItemAnswer,
) => void;
export const situationLabels: Record<(typeof situations)[number], string> = {
  A: "Em conformidade",
  B: "Programar manutenção",
  C: "Falha crítica",
  D: "Não se aplica",
};
export const progress = (
  state: Progress["state"],
  detail: string,
): Progress => ({
  state,
  detail,
});

export function itemProgress(item: any): Progress {
  if (situations.includes(item.situation))
    return progress("complete", `Situação ${item.situation} registrada`);
  if (item.situation)
    return progress("invalid", "Selecione uma situação válida (A, B, C ou D)");
  return item.observation || item.images?.length
    ? progress("pending", "Selecione a situação deste item")
    : progress("empty", "Situação, observações e fotos ainda não informadas");
}

function documentProgress(fields: Record<string, string>): Progress {
  const values = documentFields
    .filter((field) => field.key !== "000")
    .map((field) => fields?.[field.key] || "");
  for (const key of ["010", "012"]) {
    const value = fields?.[key] || "";
    if (value && !dateISO(dateParts(value)))
      return progress(
        "invalid",
        `Confira o campo ${key === "010" ? "Data de vistoria" : "Próxima vistoria"}`,
      );
  }
  const filled = values.filter((value) => value.trim()).length;
  if (!filled)
    return progress("empty", "Dados do equipamento ainda não preenchidos");
  return progress(
    "complete",
    `${filled} campo(s) informado(s); os demais dados seguem editáveis`,
  );
}

export function inspectionIdentityProgress(entry: Entry): Progress {
  const document = documentProgress(entry.payload.documentFields);
  if (document.state === "invalid") return document;
  if (!entry.number.trim()) return progress("pending", "Informe a O.S. OMIE");
  if (!entry.clientId || !entry.technicianId || !entry.equipmentId)
    return progress("pending", "Selecione cliente, responsável e equipamento");
  return progress("complete", "O.S. OMIE e dados obrigatórios informados");
}
