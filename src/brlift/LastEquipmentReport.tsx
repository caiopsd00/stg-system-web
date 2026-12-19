import { useState } from "react";
import type { EquipmentReport } from "../contracts/domain";
import { preparePdf } from "./api";
import { downloadFile } from "./download-file";
import { PdfActionIcon } from "./PdfActionsDialog";

export function LastEquipmentReport({
  report,
  clientName,
  reload,
}: {
  report?: EquipmentReport;
  clientName?: string;
  reload: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  if (!report)
    return (
      <p className="muted">
        Esta máquina ainda não tem um atendimento anterior finalizado.
      </p>
    );
  async function download() {
    if (!report || busy) return;
    setBusy(true);
    setError("");
    try {
      downloadFile(
        await preparePdf({ ...report, kind: "reports", clientName }),
      );
    } catch (cause) {
      setError(
        cause instanceof TypeError
          ? "Sem conexão com o servidor. Tente novamente para baixar o PDF."
          : (cause as Error).message,
      );
      // A newer visit may have replaced this one since the catalog was loaded.
      void reload().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="br-last-report"
      aria-label="Último atendimento desta máquina"
    >
      <div className="br-last-report-header">
        <div>
          <h3>Último atendimento desta máquina</h3>
          <p>
            <strong>O.S. {report.number}</strong>
            <span>
              Finalizado em {report.date.split("-").reverse().join("/")}
            </span>
          </p>
        </div>
        <button type="button" disabled={busy} onClick={() => void download()}>
          <PdfActionIcon /> {busy ? "Preparando PDF…" : "Baixar PDF"}
        </button>
      </div>
      {error && (
        <small className="br-inline-error" role="alert">
          {error}
        </small>
      )}
      <div className="br-last-report-pendings">
        <h4>
          Últimas pendências
          {report.pendings.length > 0 && ` (${report.pendings.length})`}
        </h4>
        {report.pendings.length ? (
          <ul>
            {report.pendings.map((item, i) => (
              <li key={i}>
                <p>{item.text}</p>
                {item.reason && <small>Motivo: {item.reason}</small>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">
            Nenhuma pendência foi registrada nesse atendimento.
          </p>
        )}
      </div>
    </section>
  );
}
