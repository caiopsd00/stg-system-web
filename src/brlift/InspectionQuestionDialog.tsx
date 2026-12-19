import { useEffect, useRef } from "react";
import type { Media } from "../contracts/domain";
import type { InspectionItem, InspectionSection } from "../contracts/types";
import { documentImageSlots } from "../contracts/inspection-template";
import { Photos, TextField } from "./Fields";
import {
  situationLabels,
  situations,
  type ItemChange,
} from "./inspection-progress";

export function InspectionQuestionDialog({
  section,
  item,
  index,
  total,
  completed,
  hasPrevious,
  hasNext,
  pendingOnly,
  documentImages,
  onItemChange,
  onDocumentImagesChange,
  onPrevious,
  onNext,
  onClose,
}: {
  section: InspectionSection;
  item: InspectionItem;
  index: number;
  total: number;
  completed: number;
  hasPrevious: boolean;
  hasNext: boolean;
  pendingOnly: boolean;
  documentImages: Record<string, Media[]>;
  onItemChange: ItemChange;
  onDocumentImagesChange: (slot: string, images: Media[]) => void;
  onPrevious: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const focusAnswer = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    requestAnimationFrame(() => focusAnswer.current?.focus());
  }, [item.id]);

  return (
    <div className="br-modal br-inspection-modal">
      <section
        className="br-dialog br-inspection-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="br-inspection-question-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
      >
        <header className="br-guided-header">
          <div>
            <span className="br-guided-kicker">
              Checklist · pergunta a pergunta
            </span>
            <h2 id="br-inspection-question-title">
              {item.code} — {item.name}
            </h2>
            <p>{section.name}</p>
          </div>
          <button
            type="button"
            className="br-guided-close"
            aria-label="Voltar ao checklist em modo lista"
            onClick={onClose}
          >
            <span aria-hidden="true">×</span> Voltar à lista
          </button>
        </header>

        <div className="br-guided-progress">
          <div>
            <strong>
              Item {index + 1} de {total}
            </strong>
            <span>
              {completed} de {total} respondidos
            </span>
          </div>
          <progress
            value={completed}
            max={total}
            aria-label="Progresso do checklist"
          />
        </div>

        <div className="br-guided-body">
          <p className="br-guided-prompt">Qual é a situação deste item?</p>
          <div
            className="br-guided-answers"
            role="group"
            aria-label={`Situação ${item.code}`}
          >
            {situations.map((value, optionIndex) => (
              <button
                type="button"
                key={value}
                ref={optionIndex === 0 ? focusAnswer : undefined}
                className={item.situation === value ? "selected" : ""}
                aria-pressed={item.situation === value}
                onClick={() =>
                  onItemChange(section.id, item.id, {
                    situation: item.situation === value ? "" : value,
                  })
                }
              >
                <span className="br-guided-letter">{value}</span>
                <span>{situationLabels[value]}</span>
              </button>
            ))}
          </div>

          <div className="br-guided-notes">
            <TextField
              label="Observações deste item (opcional)"
              value={item.observation}
              onChange={(observation) =>
                onItemChange(section.id, item.id, { observation })
              }
            />
          </div>
          <div className="br-guided-photos">
            <h3>Fotos deste item</h3>
            <Photos
              value={item.images}
              onChange={(images) =>
                onItemChange(section.id, item.id, { images })
              }
            />
          </div>
          {(item.extraImageSlots || []).map((slot) => (
            <div key={slot} className="br-guided-photos">
              <h3>
                {documentImageSlots.find((candidate) => candidate.key === slot)
                  ?.label || `Registro complementar ${slot}`}
              </h3>
              <Photos
                value={documentImages[slot] || []}
                onChange={(images) => onDocumentImagesChange(slot, images)}
              />
            </div>
          ))}
        </div>

        <footer className="br-guided-footer">
          <button type="button" onClick={onPrevious} disabled={!hasPrevious}>
            ← Anterior
          </button>
          <span>
            {item.situation
              ? `Resposta ${item.situation} registrada`
              : "Você pode responder ou avançar"}
          </span>
          <button type="button" className="primary" onClick={onNext}>
            {!hasNext
              ? "Concluir e voltar à lista"
              : !pendingOnly
                ? "Próximo item →"
                : item.situation
                  ? "Próximo pendente →"
                  : "Pular por enquanto →"}
          </button>
        </footer>
      </section>
    </div>
  );
}
