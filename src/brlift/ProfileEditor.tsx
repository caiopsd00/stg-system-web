import { useEffect, useState, type FormEvent } from "react";
import { request } from "./api";
import { isTechnician, type UserRole } from "../contracts/domain";
import { changeFormattedInput, formatInput } from "./input-format";

type Profile = {
  id: string;
  name: string;
  email: string;
  cpf: string;
  role: UserRole;
};

export function ProfileEditor({
  onUpdated,
  onBack,
}: {
  onUpdated: (user: Profile) => void;
  onBack: () => void;
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [name, setName] = useState("");
  const [cpf, setCpf] = useState("");
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let mounted = true;
    request<{ user: Profile }>("/profile")
      .then(({ user }) => {
        if (!mounted) return;
        setProfile(user);
        setName(user.name);
        setCpf(formatInput(user.cpf, "cpf"));
        setEmail(user.email);
      })
      .catch((cause) => {
        if (mounted) setError((cause as Error).message);
      });
    return () => {
      mounted = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request<{ user: Omit<Profile, "cpf"> }>(
        "/profile",
        {
          name,
          cpf,
          email,
          currentPassword,
          ...(newPassword ? { password: newPassword } : {}),
        },
        "PUT",
      );
      const updated = { ...result.user, cpf: cpf.replace(/\D/g, "") };
      setProfile(updated);
      setName(updated.name);
      setCpf(formatInput(updated.cpf, "cpf"));
      setEmail(updated.email);
      setCurrentPassword("");
      setNewPassword("");
      setNotice("Perfil atualizado com sucesso.");
      onUpdated(updated);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="br-user-page">
      <div className="br-user-toolbar">
        <div>
          <p className="muted">MINHA CONTA</p>
          <h1>Editar meu perfil</h1>
          <p>Nome, e-mail, CPF e senha. A função de acesso não pode ser alterada aqui. Esta ação exige internet.</p>
        </div>
      </div>
      {error && (
        <p className="br-user-message br-user-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="br-user-message br-user-success" role="status">
          {notice}
        </p>
      )}
      {!profile ? (
        !error && <p className="muted">Carregando seu perfil…</p>
      ) : (
        <form className="br-section br-profile-card" onSubmit={submit}>
          <fieldset disabled={busy}>
            <div className="br-grid">
              <label>
                Nome
                <input
                  autoComplete="name"
                  maxLength={300}
                  required
                  value={name}
                  onChange={(event) =>
                    changeFormattedInput(
                      event.currentTarget,
                      (raw) => raw.toUpperCase(),
                      setName,
                    )
                  }
                />
              </label>
              {isTechnician(profile.role) && (
                <label>
                  CPF
                  <input
                    autoComplete="off"
                    inputMode="numeric"
                    maxLength={14}
                    required
                    value={cpf}
                    onChange={(event) =>
                      changeFormattedInput(
                        event.currentTarget,
                        (raw) => formatInput(raw, "cpf"),
                        setCpf,
                      )
                    }
                  />
                </label>
              )}
              <label>
                E-mail
                <input
                  autoComplete="email"
                  maxLength={254}
                  required
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label>
                Senha atual (obrigatória)
                <input
                  autoComplete="current-password"
                  maxLength={1024}
                  required
                  type="password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                />
              </label>
              <label>
                Nova senha (opcional)
                <input
                  autoComplete="new-password"
                  minLength={newPassword ? 10 : undefined}
                  maxLength={1024}
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
              </label>
            </div>
            <div className="br-user-form-actions">
              <button className="primary" type="submit">
                {busy ? "Salvando…" : "Salvar perfil"}
              </button>
            </div>
          </fieldset>
        </form>
      )}
      <div className="br-user-form-actions"><button type="button" disabled={busy} onClick={onBack}>Voltar</button></div>
    </section>
  );
}
