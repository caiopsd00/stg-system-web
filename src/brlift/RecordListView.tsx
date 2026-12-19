import type { Catalog, Entry, Kind } from "../contracts/domain";
import { canAdminister } from "../contracts/domain";
import type { RecordFilterValues, RecordPage } from "./record-list";
import { RecordFilters } from "./RecordFilters";

export function RecordListView({
  user,
  kind,
  list,
  loadingMore,
  filters,
  clients,
  technicians,
  busy,
  onFiltersChange,
  onCreate,
  onEdit,
  onPdf,
  onShowMore,
}: {
  user: { role: string };
  kind: Kind;
  list: RecordPage;
  loadingMore: boolean;
  filters: RecordFilterValues;
  clients: Catalog[];
  technicians: Catalog[];
  busy: boolean;
  onFiltersChange: (filters: RecordFilterValues) => void;
  onCreate: () => void;
  onEdit: (record: Entry) => void;
  onPdf: (record: Entry) => void;
  onShowMore: () => void;
}) {
  return (
    <>
      <div className="br-title">
        <div>
          <p className="muted">
            {canAdminister(user.role) ? "PAINEL DE GESTÃO" : "MEUS REGISTROS"}
          </p>
          <h1>
            {kind === "reports"
              ? "Relatório técnico"
              : canAdminister(user.role)
                ? "Inspeções"
                : "Minhas inspeções"}
          </h1>
        </div>
        <button className="primary" onClick={onCreate} disabled={busy}>
          + {kind === "reports" ? "Novo atendimento" : "Nova inspeção"}
        </button>
      </div>
      <div className="br-metrics">
        <div>
          <strong>{list.totals.draft + list.totals.finalized}</strong> registros
          encontrados
        </div>
        <div>
          <strong>{list.totals.draft}</strong> em preenchimento
        </div>
        <div>
          <strong>{list.totals.finalized}</strong> finalizados
        </div>
      </div>
      <RecordFilters
        key={kind}
        value={filters}
        onChange={onFiltersChange}
        clients={clients}
        technicians={technicians}
        showTechnician={canAdminister(user.role)}
      />
      <div className="br-table-wrap">
        <table>
          <thead>
            <tr>
              <th>O.S. OMIE</th>
              <th>Cliente</th>
              <th>Técnico</th>
              <th>Status / progresso</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((e) => {
              const items =
                e.payload.sections?.flatMap((s: any) => s.items) || [];
              return (
                <tr key={e.id}>
                  <td>
                    <strong>{e.number}</strong>
                    {e.updatedAt && (
                      <small>
                        {new Date(e.updatedAt).toLocaleDateString("pt-BR", {
                          timeZone: "America/Sao_Paulo",
                        })}
                      </small>
                    )}
                  </td>
                  <td>{e.clientName || "Não informado"}</td>
                  <td>{e.technicianName || "Não informado"}</td>
                  <td>
                    {e.status === "finalized"
                      ? "Finalizado"
                      : "Em preenchimento"}
                    {items.length > 0 && (
                      <small>
                        {items.filter((i: any) => i.situation).length}/
                        {items.length} itens
                      </small>
                    )}
                  </td>
                  <td>
                    <div className="br-actions">
                      <button onClick={() => onEdit(e)}>Editar</button>
                      <button disabled={busy} onClick={() => onPdf(e)}>
                        Gerar PDF
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!list.items.length && (
          <p className="br-empty">
            Nenhum registro encontrado. Crie o primeiro ou ajuste os filtros.
          </p>
        )}
      </div>
      {list.offline && (
        <p className="muted" role="status">
          Sem conexão: a lista mostra só os registros já abertos neste
          navegador.
        </p>
      )}
      {list.nextCursor && (
        <div className="br-load-more">
          <span className="muted" role="status">
            Mostrando {list.items.length} de{" "}
            {list.totals.draft + list.totals.finalized}
          </span>
          <button type="button" disabled={loadingMore} onClick={onShowMore}>
            {loadingMore ? "Carregando…" : "Mostrar mais"}
          </button>
        </div>
      )}
    </>
  );
}
