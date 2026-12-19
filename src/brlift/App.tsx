import { useEffect, useRef, useState } from "react";
import type { Catalog, CatalogKind, Entry, Kind } from "../contracts/domain";
import {
  catalogKinds,
  canAdminister,
  isTechnician,
  validateReport,
  validateReportTeam,
} from "../contracts/domain";
import { catalogs, preparePdf, kickSavedVersions, onVersionSaved, pendingVersions, request, saveVersion, stageVersion } from "./api";
import { ConfirmationDialog, confirmAction } from "./ConfirmationDialog";
import { PdfActionsDialog } from "./PdfActionsDialog";
import { IdentificationFields } from "./IdentificationFields";
import { Field } from "./Fields";
import { emptyFilters } from "./RecordFilters";
import { RecordListView } from "./RecordListView";
import { useRecordList } from "./useRecordList";
import { editableRecord, newRecord } from "./record-drafts";
import { LoginScreen } from "./LoginScreen";
import { ReportEditor } from "./ReportEditor";
import { ReportTeamEditor } from "./ReportTeamEditor";
import { InspectionEditor } from "./InspectionEditor";
import { UserRegistration } from "./UserRegistration";
import { ProfileEditor } from "./ProfileEditor";
import { usePendingMedia } from "./media-activity";
import { finalizationIssues } from "../contracts/finalization-issues";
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
    [email, setEmail] = useState("");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [accountPage, setAccountPage] = useState<"users" | "profile" | null>(
    null,
  );
  const [kind, setKind] = useState<Kind>("reports"),
    [entry, setEntry] = useState<Entry | null>(null);
  const [catalog, setCatalog] = useState(emptyCatalog);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [filters, setFilters] = useState(emptyFilters),
    [dirty, setDirty] = useState(false);
  const [finalizeAttempted, setFinalizeAttempted] = useState(false);
  const formIssues =
    entry && finalizeAttempted ? finalizationIssues(entry) : [];
  const {
    list,
    loadingMore,
    reload,
    showMore,
    replace: replaceInList,
    clear: clearList,
  } = useRecordList(kind, filters, user, setError);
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
  function clearSessionData() {
    clearList();
    catalogRequestVersion.current++;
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
  // A tab left open for hours must not offer an outdated last report.
  const openReportId = entry?.kind === "reports" ? entry.id : undefined;
  useEffect(() => {
    if (openReportId) void reloadCatalog().catch(() => undefined);
  }, [openReportId]);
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
    setEntry(newRecord(kind, id, ownTechnician));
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
    const { entry: next, merged } = editableRecord(record);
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
        replaceInList(next.id, next);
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
      replaceInList(current.id, visible ? current : undefined);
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
      <LoginScreen
        email={email}
        setEmail={setEmail}
        onLogin={(loggedIn) => {
          clearSessionData();
          setUser(loggedIn);
        }}
      />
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
                      clientName={catalog.clients.find((item) => item.id === entry.clientId)?.name}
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
            <RecordListView
              user={user}
              kind={kind}
              list={list}
              loadingMore={loadingMore}
              filters={filters}
              clients={catalog.clients}
              technicians={catalog.technicians}
              busy={busy}
              onFiltersChange={setFilters}
              onCreate={create}
              onEdit={editRecord}
              onPdf={pdf}
              onShowMore={() => void showMore()}
            />
          )}
        </main>
      </div>
    </UserContext.Provider>
  );
}
