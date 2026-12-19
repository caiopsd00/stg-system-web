import { useEffect, useRef, useState } from "react";
import type { Media } from "../contracts/domain";
import type { FormIssue } from "../contracts/finalization-issues";
import type { InspectionItem, InspectionSection } from "../contracts/types";
import { Fold } from "./Accordion";
import { Field, Photos, TextField } from "./Fields";
import { InlineError } from "./FormErrors";
import { InspectionQuestionDialog } from "./InspectionQuestionDialog";
import {
  itemProgress,
  situations,
  type ItemChange,
} from "./inspection-progress";
import { filterInspectionSections } from "./inspection-search";
import { combineProgress, type Progress } from "./report-progress";

/** The checklist block: list with search, or one question at a time. */
export function InspectionChecklist({
  sections,
  documentImages,
  status,
  validationIssues,
  onItemChange,
  onDocumentImagesChange,
  onReveal,
}: {
  sections: InspectionSection[];
  documentImages: Record<string, Media[]>;
  status: Progress;
  validationIssues: FormIssue[];
  onItemChange: ItemChange;
  onDocumentImagesChange: (slot: string, images: Media[]) => void;
  onReveal: (path: string[]) => void;
}) {
  const [pending, setPending] = useState(false),
    [query, setQuery] = useState(""),
    [checklistMode, setChecklistMode] = useState<"choose" | "list" | "guided">(
      "choose",
    ),
    [guidedItemId, setGuidedItemId] = useState<string | null>(null);
  const listModeButton = useRef<HTMLButtonElement>(null),
    guidedModeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (
      checklistMode === "choose" &&
      validationIssues.some((issue) => issue.path[0] === "B")
    )
      setChecklistMode("list");
  }, [checklistMode, validationIssues]);
  const items = sections.flatMap((section) => section.items),
    completed = items.filter(
      (item) => itemProgress(item).state === "complete",
    ).length;
  const guidedTargets = sections.flatMap((section) =>
    section.items.map((item) => ({ section, item })),
  );
  const guidedIndex = guidedTargets.findIndex(
    (target) => target.item.id === guidedItemId,
  );
  const guidedTarget = guidedTargets[guidedIndex];
  const visibleSections = filterInspectionSections(sections, query, pending);
  function focusMatchingItem(search: string, pendingOnly: boolean) {
    if (!search.trim() && !pendingOnly) return;
    const first = filterInspectionSections(sections, search, pendingOnly)[0];
    onReveal(first ? ["B", first.section.id, first.items[0].id] : ["B"]);
  }
  const eligible = ({ item }: { item: InspectionItem }) =>
    !pending || itemProgress(item).state !== "complete";
  function startGuided() {
    const target = guidedTargets.find(eligible);
    setChecklistMode("guided");
    setGuidedItemId(target?.item.id || null);
  }
  function moveGuided(direction: -1 | 1) {
    const target =
      direction === 1
        ? guidedTargets.slice(guidedIndex + 1).find(eligible) ||
          (pending
            ? guidedTargets.slice(0, guidedIndex).find(eligible)
            : undefined)
        : guidedTargets.slice(0, guidedIndex).reverse().find(eligible);
    if (target) setGuidedItemId(target.item.id);
    else if (direction === 1) {
      setGuidedItemId(null);
      setChecklistMode("list");
      requestAnimationFrame(() => listModeButton.current?.focus());
    }
  }
  function closeGuided() {
    setChecklistMode("list");
    setGuidedItemId(null);
    requestAnimationFrame(() => guidedModeButton.current?.focus());
  }
  return (
    <Fold id="B" title="Checklist técnico" main status={status}>
      <p>
        {completed} de {items.length} itens preenchidos
      </p>
      <progress value={completed} max={items.length} />
      <label className="br-check br-inspection-pending-toggle">
        <input
          type="checkbox"
          checked={pending}
          onChange={(event) => {
            setPending(event.target.checked);
            focusMatchingItem(query, event.target.checked);
          }}
        />{" "}
        Somente pendentes
      </label>
      <fieldset className="br-inspection-mode">
        <legend>Como você prefere preencher o checklist?</legend>
        <div className="br-inspection-mode-options">
          <button
            ref={listModeButton}
            type="button"
            className={checklistMode === "list" ? "selected" : ""}
            aria-pressed={checklistMode === "list"}
            onClick={() => {
              setGuidedItemId(null);
              setChecklistMode("list");
            }}
          >
            <span className="br-mode-icon" aria-hidden="true">
              ▤
            </span>
            <span>
              <strong>Modo lista</strong>
              <small>
                Veja as seções e abra os itens que quiser preencher.
              </small>
            </span>
            <span className="br-mode-radio" aria-hidden="true" />
          </button>
          <button
            ref={guidedModeButton}
            type="button"
            className={checklistMode === "guided" ? "selected" : ""}
            aria-pressed={checklistMode === "guided"}
            onClick={startGuided}
          >
            <span className="br-mode-icon" aria-hidden="true">
              ➜
            </span>
            <span>
              <strong>Pergunta a pergunta</strong>
              <small>Um item por vez, com respostas e navegação guiada.</small>
            </span>
            <span className="br-mode-radio" aria-hidden="true" />
          </button>
        </div>
        {checklistMode === "choose" && (
          <p className="br-mode-hint">
            Escolha um modo. Você pode alternar entre eles a qualquer momento.
          </p>
        )}
      </fieldset>
      {checklistMode === "list" && (
        <>
          <div className="br-grid">
            <Field
              label="Buscar item"
              value={query}
              onChange={(value) => {
                setQuery(value);
                focusMatchingItem(value, pending);
              }}
            />
          </div>
          <p className="muted">
            A — Em conformidade · B — Programar manutenção · C — Falha crítica ·
            D — Não se aplica
          </p>
          {visibleSections.length === 0 && (
            <p className="muted">Nenhum item encontrado.</p>
          )}
          {visibleSections.map(({ section: s, items: visibleItems }) => (
            <Fold
              key={s.id}
              id={s.id}
              title={s.name}
              summary={`${s.items.filter((i) => i.situation).length}/${s.items.length}`}
              status={combineProgress(
                s.items.map(itemProgress),
                "Itens desta seção ainda não preenchidos",
              )}
            >
              {visibleItems.map((i) => (
                <Fold
                  key={i.id}
                  id={i.id}
                  title={`${i.code} — ${i.name}`}
                  summary={
                    i.situation
                      ? `Situação ${i.situation}`
                      : "Preenchimento pendente"
                  }
                  status={itemProgress(i)}
                >
                  <div
                    className="br-situations"
                    role="group"
                    aria-label={"Situação " + i.code}
                  >
                    {situations.map((v, index) => (
                      <button
                        type="button"
                        key={v}
                        data-pending-focus={
                          index === 0 && !i.situation ? "true" : undefined
                        }
                        aria-pressed={i.situation === v}
                        onClick={() =>
                          onItemChange(s.id, i.id, {
                            situation: i.situation === v ? "" : v,
                          })
                        }
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                  <InlineError field={`item.${i.id}`} />
                  <TextField
                    label="Observações do item"
                    value={i.observation}
                    onChange={(observation) =>
                      onItemChange(s.id, i.id, { observation })
                    }
                  />
                  <Photos
                    value={i.images}
                    onChange={(images) => onItemChange(s.id, i.id, { images })}
                  />
                  {(i.extraImageSlots || []).map((slot) => (
                    <div key={slot}>
                      <h4>Registro complementar {slot}</h4>
                      <Photos
                        value={documentImages[slot] || []}
                        onChange={(images) =>
                          onDocumentImagesChange(slot, images)
                        }
                      />
                    </div>
                  ))}
                </Fold>
              ))}
            </Fold>
          ))}
        </>
      )}
      {checklistMode === "guided" && guidedTarget && (
        <InspectionQuestionDialog
          section={guidedTarget.section}
          item={guidedTarget.item}
          index={guidedIndex}
          total={guidedTargets.length}
          completed={completed}
          hasPrevious={guidedTargets.slice(0, guidedIndex).some(eligible)}
          hasNext={
            guidedTargets.slice(guidedIndex + 1).some(eligible) ||
            (pending && guidedTargets.slice(0, guidedIndex).some(eligible))
          }
          pendingOnly={pending}
          documentImages={documentImages}
          onItemChange={onItemChange}
          onDocumentImagesChange={onDocumentImagesChange}
          onPrevious={() => moveGuided(-1)}
          onNext={() => moveGuided(1)}
          onClose={closeGuided}
        />
      )}
      {checklistMode === "guided" && !guidedTarget && (
        <p className="muted">
          Este checklist ainda não tem itens para responder.
        </p>
      )}
    </Fold>
  );
}
