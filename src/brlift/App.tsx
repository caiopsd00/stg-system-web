import { useEffect, useRef, useState } from "react";
import type { Catalog, CatalogKind, Entry, Kind } from "../contracts/domain";
import {
  newReport,
  reportTeam,
  catalogKinds,
  canAdminister,
  isTechnician,
  singleService,
  type Report,
  validateReport,
  validateReportTeam,
} from "../contracts/domain";
import {
  createTemplateSections,
  documentFields,
  normalizeInspectionResult,
} from "../contracts/inspection-template";
import { catalogs, preparePdf, kickSavedVersions, onVersionSaved, pendingVersions, request, saveVersion, stageVersion } from "./api";
import { ConfirmationDialog, confirmAction } from "./ConfirmationDialog";
import { PdfActionsDialog } from "./PdfActionsDialog";
import { IdentificationFields } from "./IdentificationFields";
import { matchesRecordSearch, recordSearchText, recordUpdatedDay } from "../contracts/record-search";
import { Field } from "./Fields";
import { RecordFilters, emptyFilters } from "./RecordFilters";
import { ReportEditor } from "./ReportEditor";
import { ReportTeamEditor } from "./ReportTeamEditor";
import { InspectionEditor } from "./InspectionEditor";
import { UserRegistration } from "./UserRegistration";
import { ProfileEditor } from "./ProfileEditor";
import { usePendingMedia } from "./media-activity";
import { finalizationIssues } from "./form-validation";
import { FormErrors } from "./FormErrors";
import { openFold } from "./Accordion";
import { createId } from "./id";
import { Brand } from "./Brand";
import { UserContext } from "./UserContext";
import { recordVisibleToUser } from "./record-access";
import "./style.css";
const emptyCatalog = (): Record<CatalogKind, Catalog[]> => ({
  clients: [],
  technicians: [],
  equipment: [],
  parts: [],
  vehicles: [],
  rentalCompanies: [],
});
export default function App() {
  const pendingMedia = usePendingMedia();
  const [user, setUser] = useState<any>(null),
    [boot, setBoot] = useState(true),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [accountPage, setAccountPage] = useState<"users" | "profile" | null>(
    null,
  );
  const [kind, setKind] = useState<Kind>("reports"),
    [entries, setEntries] = useState<Entry[]>([]),
    [entry, setEntry] = useState<Entry | null>(null);
  const [catalog, setCatalog] = useState(emptyCatalog);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [filters, setFilters] = useState(emptyFilters),
    [dirty, setDirty] = useState(false);
  const [finalizeAttempted, setFinalizeAttempted] = useState(false);
  const formIssues =
    entry && finalizeAttempted ? finalizationIssues(entry) : [];
  const listRequestVersion = useRef(0);
  const listCache = useRef<Partial<Record<Kind, Entry[]>>>({});
  const catalogRequestVersion = useRef(0);
  useEffect(() => {
    request("/auth/me")
      .then((r) => setUser(r.user))
      .catch(() => {})
      .finally(() => setBoot(false));
  }, []);
  useEffect(() => onVersionSaved((saved) => {
    setEntry((current) => current?.id === saved.id && current.version < saved.version
      ? { ...current, version: saved.version }
      : current);
    setEntries((items) => items.map((item) => item.id === saved.id ? saved : item));
  }), []);
  useEffect(() => {
    window.addEventListener("online", kickSavedVersions);
    return () => window.removeEventListener("online", kickSavedVersions);
  }, []);
  async function reloadCatalog() {
    const version = ++catalogRequestVersion.current;
    const catalogsByKind = await Promise.all(
      catalogKinds.map(
        async (kind) => [kind, (await catalogs(kind)).items] as const,
      ),
    );
    if (version === catalogRequestVersion.current)
      setCatalog(
        Object.fromEntries(catalogsByKind) as Record<CatalogKind, Catalog[]>,
      );
  }
  async function reload() {
    const version = ++listRequestVersion.current;
    let items = listCache.current[kind];
    try {
      items = (await request<{ items: Entry[] }>("/" + kind)).items;
      if (version !== listRequestVersion.current) return;
      listCache.current[kind] = items;
    } catch (cause) {
      if ((!items && !pendingVersions().length) || (!(cause instanceof TypeError) && typeof navigator !== "undefined" && navigator.onLine)) throw cause;
    }
    if (version !== listRequestVersion.current) return;
    const local = pendingVersions().filter((item) => item.kind === kind);
    const byId = new Map((items || []).map((item) => [item.id, item]));
    for (const item of local) byId.set(item.id, item);
    setEntries([...byId.values()].filter((item) => {
      const day = recordUpdatedDay(item.updatedAt);
      return (!filters.from || day >= filters.from) && (!filters.to || day <= filters.to) &&
        (!filters.clientId || item.clientId === filters.clientId) &&
        (!filters.technicianId || !canAdminister(user?.role) || (item.kind === "reports"
          ? reportTeam(item).some((person) => person.technicianId === filters.technicianId)
          : item.technicianId === filters.technicianId)) &&
        (!filters.status || item.status === filters.status) &&
        matchesRecordSearch(recordSearchText([item.number, item.clientName, item.technicianName, item.payload]), filters.q);
    }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
  }
  function clearSessionData() {
    listRequestVersion.current++;
    listCache.current = {};
    catalogRequestVersion.current++;
    setEntries([]);
    setCatalog(emptyCatalog());
    setFilters(emptyFilters());
    setEntry(null);
    setPdfFile(null);
    setDirty(false);
    setFinalizeAttempted(false);
    setAccountPage(null);
    setError("");
    setNotice("");
  }
  useEffect(() => {
    if (user) void reloadCatalog().catch((e) => setError(e.message));
  }, [user]);
  useEffect(() => {
    if (user) void reload().catch((e) => setError(e.message));
  }, [user, kind, filters]);
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty]);
  function update(e: Entry) {
    setEntry((previous) => previous?.id === e.id && previous.version > e.version ? { ...e, version: previous.version } : e);
    setDirty(true);
  }
  function create() {
    if (busy) return;
    const id = createId();
    const ownTechnician = isTechnician(user?.role)
      ? catalog.technicians.find((item) => item.data.userId === user.id)
      : null;
    setEntry({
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
    });
    setDirty(false);
    setFinalizeAttempted(false);
    setError("");
    setNotice("");
    setBusy(true);
    void request("/" + kind + "/" + id + "/filling-start", {})
      .catch((cause) => setError((cause as Error).message))
      .finally(() => setBusy(false));
  }
  function editRecord(record: Entry) {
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
      const result = normalizeInspectionResult(next.payload.documentFields?.["011"] || "");
      if (result) next.payload.documentFields["011"] = result;
      if (next.payload.clientSignature === undefined)
        next.payload.clientSignature = next.payload.signature;
    }
    setEntry(next);
    setDirty(false);
    setFinalizeAttempted(false);
    setError("");
    setNotice(
      merged
        ? "Os serviços antigos de cada motivo foram reunidos, preservando descrições, observações e fotos."
        : "",
    );
  }
  async function leave() {
    if (busy) {
      setError("Aguarde a operação em andamento antes de sair.");
      return false;
    }
    if (pendingMedia) {
      setError("Aguarde o envio das fotos e assinaturas antes de sair.");
      return false;
    }
    if (entry && (dirty || entry.version === 0)) {
      try {
        const next = { ...entry, updatedAt: new Date().toISOString() };
        const delivery = stageVersion(next);
        setEntries((items) => [next, ...items.filter((item) => item.id !== next.id)]);
        void delivery.catch(() => undefined);
      } catch (error) {
        setError((error as Error).message);
        return false;
      }
    }
    setEntry(null);
    setDirty(false);
    setFinalizeAttempted(false);
    setError("");
    void reload().catch(() => undefined);
    return true;
  }
  async function navigate(target: Kind | "users" | "profile") {
    if (
      target === "users" || target === "profile"
        ? accountPage === target
        : !accountPage && kind === target
    )
      return;
    if (entry && !(await leave())) return;
    setError("");
    setNotice("");
    if (target === "users" || target === "profile") {
      setAccountPage(target);
    } else {
      setAccountPage(null);
      if (target !== kind) setFilters(emptyFilters());
      setKind(target);
    }
  }
  function validateCurrent(entry: Entry) {
    setFinalizeAttempted(true);
    setError("");
    const issues = finalizationIssues(entry);
    if (issues.length) {
      requestAnimationFrame(() => {
        if (issues[0].path.length) openFold(issues[0].path);
        requestAnimationFrame(() => {
          const first = Array.from(
            document.querySelectorAll<HTMLElement>(
              '.br-inline-error, [aria-invalid="true"]',
            ),
          ).find((element) => element.getClientRects().length > 0);
          first?.scrollIntoView({ block: "center", behavior: "smooth" });
        });
      });
      return false;
    }
    try {
      if (entry.kind === "reports") {
        validateReportTeam(entry);
        validateReport(entry.payload, true);
      }
      return true;
    } catch (error) {
      setError((error as Error).message);
      return false;
    }
  }
  async function act(action: "save" | "finish" | "pdf") {
    if (!entry || busy || pendingMedia) return;
    if (action === "finish" && !validateCurrent(entry)) return;
    if (action === "pdf" && !dirty && entry.version > 0) { await pdf(entry); return; }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const next = { ...entry, updatedAt: new Date().toISOString() };
      if (action === "finish") next.status = "finalized";
      if (action === "finish" && next.kind === "inspections")
        next.payload = {
          ...next.payload,
          documentFields: {
            ...next.payload.documentFields,
            "000": next.number,
          },
          finalizedAt: next.payload.finalizedAt || next.updatedAt,
        };
      const { item: saved, reason } = await saveVersion(next, action === "finish" ? "finalize" : undefined);
      const visible = !saved || recordVisibleToUser(saved, user, catalog.technicians);
      const current = saved || next;
      setEntry(visible ? current : null);
      setDirty(false);
      setFinalizeAttempted(false);
      setEntries((items) => visible ? [current, ...items.filter((item) => item.id !== current.id)] : items.filter((item) => item.id !== current.id));
      if (!visible) {
        setNotice("Salvo para a equipe selecionada.");
      } else if (action === "pdf" && !saved) {
        setNotice(reason || "Salvo neste navegador. Quando estiver conectado, toque em Gerar PDF novamente.");
      } else if (saved && action === "pdf") {
        setPdfFile(await preparePdf(saved));
      } else {
        setNotice(saved ? action === "finish" ? "Registro finalizado." : "Versão salva."
          : reason || (action === "finish" ? "Finalizado neste navegador. O envio é automático." : "Salvo neste navegador. O envio é automático."));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function pdf(e: Entry) {
    const pending = pendingVersions().find((local) => local.kind === e.kind && local.id === e.id);
    setBusy(true);
    try {
      if (pending) {
        const { item, reason } = await saveVersion(pending);
        if (!item) {
          setNotice(reason || "Salvo neste navegador. Quando estiver conectado, toque em Gerar PDF novamente.");
          return;
        }
        setPdfFile(await preparePdf(item));
      } else {
        setPdfFile(await preparePdf(e));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (boot)
    return (
      <main className="br-boot">
        <Brand large />
        <p role="status">Carregando sua operação…</p>
      </main>
    );
  if (!user)
    return (
      <main className="br-login">
        <section
          className="br-login-intro"
          aria-label="BR LIFT — Serviços técnicos"
        >
          <Brand large />
          <div>
            <span className="br-brand-eyebrow">SERVIÇOS TÉCNICOS</span>
            <h2>
              Precisão em campo.
              <br />
              Controle na gestão.
            </h2>
            <p>
              Guindastes &amp; movimentação.
              <br />A sua operação, conectada de ponta a ponta.
            </p>
          </div>
          <div className="br-brand-disciplines">
            <span>Atendimento técnico</span>
            <span>Inspeções</span>
            <span>Gestão</span>
          </div>
        </section>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              const r = await request("/auth/login", { email, password });
              setPassword("");
              clearSessionData();
              setUser(r.user);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <span className="br-brand-eyebrow">PLATAFORMA BR LIFT</span>
          <h1>Acesse sua operação</h1>
          <p>Entre com os dados da sua conta.</p>
          <Field
            label="E-mail"
            type="email"
            value={email}
            onChange={setEmail}
          />
          <Field
            label="Senha"
            type="password"
            value={password}
            onChange={setPassword}
          />
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            Entrar
          </button>
          <p className="br-login-note">Acesso exclusivo à equipe autorizada.</p>
        </form>
        <footer className="br-login-footer">
          BR LIFT <span>Serviços técnicos · Guindastes &amp; movimentação</span>
        </footer>
      </main>
    );
  return (
    <UserContext.Provider value={user}>
      <ConfirmationDialog />
      {pdfFile && <PdfActionsDialog file={pdfFile} onClose={() => setPdfFile(null)} />}
      <div className="br-app">
        <header className="br-header">
          <Brand />
          <nav aria-label="Navegação principal">
            <button
              aria-pressed={!accountPage && kind === "reports"}
              onClick={() => navigate("reports")}
            >
              Relatório técnico
            </button>
            <button
              aria-pressed={!accountPage && kind === "inspections"}
              onClick={() => navigate("inspections")}
            >
              Inspeções
            </button>
            {canAdminister(user.role) && (
              <button
                aria-pressed={accountPage === "users"}
                onClick={() => navigate("users")}
              >
                Cadastros
              </button>
            )}
            {
              <button
                aria-pressed={accountPage === "profile"}
                onClick={() => navigate("profile")}
              >
                Meu perfil
              </button>
            }
          </nav>
          <div className="br-header-actions">
            <button
              className="br-logout-button"
              disabled={busy || pendingMedia > 0}
              onClick={async () => {
                if (dirty && !(await confirmAction("Sair da conta?", "Há alterações que ainda não foram salvas.", "Sair sem salvar", true))) return;
                try {
                  await request("/auth/logout", {});
                  clearSessionData();
                  setUser(null);
                } catch {
                  setError("Não foi possível sair da conta. Tente novamente quando estiver conectado.");
                }
              }}
            >
              Sair
            </button>
          </div>
        </header>
        <main className="br-main">
          {error && (
            <div className="br-alert" role="alert">
              {error}
              <button onClick={() => setError("")}>Fechar</button>
            </div>
          )}
          {notice && (
            <div role="status" className="br-notice">
              {notice}
            </div>
          )}
          {accountPage === "users" ? (
            <UserRegistration
              currentUserId={user.id}
              onUserUpdated={(updated) => {
                if (updated.id !== user.id) {
                  void reloadCatalog().catch((cause) =>
                    setError((cause as Error).message),
                  );
                  return;
                }
                if (updated.role !== user.role) clearSessionData();
                setUser((current: any) =>
                  current?.id === updated.id
                    ? { ...current, ...updated }
                    : current,
                );
                if (!canAdminister(updated.role)) setAccountPage(null);
              }}
              onCreated={async () => {
                try {
                  await reloadCatalog();
                } catch (cause) {
                  setError((cause as Error).message);
                }
              }}
            />
          ) : accountPage === "profile" ? (
            <ProfileEditor
              onBack={() => void navigate(kind)}
              onUpdated={(updated) => {
                setUser((current: any) => ({ ...current, ...updated }));
                void reloadCatalog().catch((cause) =>
                  setError((cause as Error).message),
                );
              }}
            />
          ) : entry ? (
            <>
              <div className="br-title">
                <div>
                  <button onClick={leave}>← Voltar à gestão</button>
                  <h1>
                    {entry.kind === "reports"
                      ? "Atendimento técnico"
                      : "Inspeção técnica"}{" "}
                    {entry.number}
                  </h1>
                  <p>
                    {dirty
                      ? "Alterações não salvas"
                      : entry.version
                        ? "Versão " + entry.version + " salva"
                        : "Novo registro"}
                  </p>
                </div>
              </div>
              <FormErrors issues={formIssues}>
                <fieldset
                  className="br-form-content"
                  disabled={busy || pendingMedia > 0}
                >
                  {(entry.kind === "reports" ||
                    entry.kind === "inspections") && (
                    <div className="br-grid" style={{ marginBottom: 20 }}>
                      <Field
                        label="O.S. OMIE"
                        inputMode="numeric"
                        error={
                          formIssues.find((issue) => issue.key === "number")
                            ?.message
                        }
                        value={entry.number}
                        onChange={(number) => update({ ...entry, number })}
                        required
                      />
                    </div>
                  )}
                  {entry.kind === "reports" ? (
                    <ReportEditor
                      technicians={catalog.technicians}
                      key={entry.id}
                      identification={
                        <IdentificationFields
                          entry={entry}
                          onChange={update}
                          catalog={catalog}
                          reload={reloadCatalog}
                        />
                      }
                      team={
                        <ReportTeamEditor
                          entry={entry}
                          onChange={update}
                          technicians={catalog.technicians}
                          reload={reloadCatalog}
                        />
                      }
                      entry={entry}
                      onChange={update}
                      equipment={catalog.equipment}
                      parts={catalog.parts}
                      reloadCatalog={reloadCatalog}
                      validationIssues={formIssues}
                    />
                  ) : (
                    <InspectionEditor
                      key={entry.id}
                      entry={entry}
                      onChange={update}
                      technicians={catalog.technicians}
                      reloadCatalog={reloadCatalog}
                      validationIssues={formIssues}
                      identification={
                        <IdentificationFields
                          entry={entry}
                          onChange={update}
                          catalog={catalog}
                          reload={reloadCatalog}
                        />
                      }
                    />
                  )}
                </fieldset>
                <footer className="br-save">
                  {pendingMedia > 0 && <p role="status">Aguarde o envio das fotos e assinaturas…</p>}
                  <button type="button" disabled={busy || pendingMedia > 0} onClick={() => void act("save")}>
                    Salvar versão
                  </button>
                  <button type="button" className="primary" disabled={busy || pendingMedia > 0} onClick={() => void act("finish")}>
                    Finalizar {entry.kind === "reports" ? "atendimento" : "inspeção"}
                  </button>
                  <button type="button" disabled={busy || pendingMedia > 0} onClick={() => void act("pdf")}>
                    Gerar PDF
                  </button>
                </footer>
              </FormErrors>
            </>
          ) : (
            <>
              <div className="br-title">
                <div>
                  <p className="muted">
                    {canAdminister(user.role)
                      ? "PAINEL DE GESTÃO"
                      : "MEUS REGISTROS"}
                  </p>
                  <h1>
                    {kind === "reports"
                      ? "Relatório técnico"
                      : canAdminister(user.role)
                        ? "Inspeções"
                        : "Minhas inspeções"}
                  </h1>
                </div>
                <button className="primary" onClick={create} disabled={busy}>
                  + {kind === "reports" ? "Novo atendimento" : "Nova inspeção"}
                </button>
              </div>
              <div className="br-metrics">
                <div>
                  <strong>{entries.length}</strong> registros encontrados
                </div>
                <div>
                  <strong>
                    {entries.filter((e) => e.status === "draft").length}
                  </strong>{" "}
                  em preenchimento
                </div>
                <div>
                  <strong>
                    {entries.filter((e) => e.status === "finalized").length}
                  </strong>{" "}
                  finalizados
                </div>
              </div>
              <RecordFilters key={kind} value={filters} onChange={setFilters}
                clients={catalog.clients} technicians={catalog.technicians}
                showTechnician={canAdminister(user.role)} />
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
                    {entries.map((e) => {
                      const items =
                        e.payload.sections?.flatMap((s: any) => s.items) || [];
                      return (
                        <tr key={e.id}>
                          <td>
                            <strong>{e.number}</strong>
                            {e.updatedAt && <small>{new Date(e.updatedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</small>}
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
                              <button onClick={() => editRecord(e)}>
                                Editar
                              </button>
                              <button disabled={busy} onClick={() => pdf(e)}>
                                Gerar PDF
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {!entries.length && (
                  <p className="br-empty">
                    Nenhum registro encontrado. Crie o primeiro ou ajuste os
                    filtros.
                  </p>
                )}
              </div>
            </>
          )}
        </main>
      </div>
    </UserContext.Provider>
  );
}
