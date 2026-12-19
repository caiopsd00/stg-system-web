import { useState } from "react";
import { request } from "./api";
import { Brand } from "./Brand";
import { Field } from "./Fields";

/** The e-mail belongs to the app, so it is still filled in after leaving the account. */
export function LoginScreen({
  email,
  setEmail,
  onLogin,
}: {
  email: string;
  setEmail: (email: string) => void;
  onLogin: (user: any) => void;
}) {
  const [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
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
            onLogin(r.user);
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
        <Field label="E-mail" type="email" value={email} onChange={setEmail} />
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
}
