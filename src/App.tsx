import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FIELDS,
  SafeAreaTopScrim,
  fileToBase64,
  setFailureNoticeText,
} from "./platform";
import {
  BadgeCheck,
  Check,
  Copy,
  Crown,
  Download,
  Droplets,
  FileDown,
  FileText,
  HardHat,
  Home,
  Infinity as InfinityIcon,
  Layers,
  LogOut,
  MessageCircle,
  PaintRoller,
  Pencil,
  Plus,
  PlusCircle,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import {
  PROFESSIONS,
  UNITS,
  professionLabel,
  professionServices,
  type ProfessionId,
} from "./catalog";
import { buildQuotePdf, downloadBlob, formatBRL, formatPhone } from "./pdf";

setFailureNoticeText(
  () => "Algo não deu certo. Confira sua conexão e tente novamente.",
);

const PIX_KEY = "contatocerto.prestadores@gmail.com";
const SUPPORT_WHATSAPP = "5518991488302";
const TOKEN_KEY = "contato-certo-sp-token";
const ADMIN_TOKEN_KEY = "contato-certo-sp-admin-token";

type State = ApiResponse<typeof api, "getState">;
type PlanStatus = ApiResponse<typeof api, "getPlanStatus">;
type Provider = NonNullable<State["provider"]>;
type Quote = State["quotes"][number];
type QuoteStatus = Quote["status"];
type Tab = "inicio" | "orcamentos" | "novo" | "planos" | "perfil" | "adm";
type AdminRequest = State["adminRequests"][number];

const PROFESSION_ICONS: Record<ProfessionId, typeof Wrench> = {
  montador: Wrench,
  pintor: PaintRoller,
  pedreiro: HardHat,
  eletricista: Zap,
  gesseiro: Layers,
  encanador: Droplets,
};

const STATUS_LABELS: Record<QuoteStatus, string> = {
  rascunho: "Rascunho",
  enviado: "Enviado",
  aprovado: "Aprovado",
  recusado: "Recusado",
};

const PLAN_LABELS: Record<Provider["quota"]["plan"], string> = {
  free: "Grátis",
  essencial: "Essencial",
  ilimitado: "Ilimitado",
};

/** Logomarca: pin azul com check laranja sobre um mapa estilizado. */
export function Logo({ size = 44 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Logomarca do Contato Certo SP: pin azul com check laranja sobre um mapa"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="14" fill="#dcebfb" />
      <path d="M0 20 C14 14, 26 26, 40 20 S 58 12, 64 16 L64 0 L0 0 Z" fill="#bcd7f7" />
      <path d="M0 48 C16 42, 30 54, 46 47 S 60 40, 64 43 L64 64 L0 64 Z" fill="#c9e2c0" />
      <path
        d="M-2 34 C14 30, 30 40, 48 33 S 62 28, 66 30"
        fill="none"
        stroke="#ffffff"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M14 66 C18 48, 14 34, 22 18"
        fill="none"
        stroke="#ffffff"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M50 66 C46 50, 52 36, 44 22"
        fill="none"
        stroke="#ffffff"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M32 6c-8.3 0-15 6.6-15 14.8C17 32 32 48 32 48s15-16 15-27.2C47 12.6 40.3 6 32 6z"
        fill="#0b5ed7"
      />
      <path
        d="M24.5 21.5l5.2 5.2L40 16.4"
        fill="none"
        stroke="#ff7a00"
        strokeWidth="4.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function parseMoneyToCents(text: string): number {
  const cleaned = text.replace(/[^\d.,]/g, "");
  if (!cleaned) return 0;
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const value = Number.parseFloat(normalized);
  return Number.isFinite(value) ? Math.round(value * 100) : 0;
}

function centsToText(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function whatsappLink(phoneDigits: string, message: string): string {
  let digits = phoneDigits.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

const inputClass =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-base text-[var(--text)] outline-none focus:border-[var(--accent)]";
const labelClass = "block text-sm font-semibold text-[var(--text)] mb-1.5";
const primaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 font-display font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-50";
const secondaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-semibold text-[var(--text)] transition active:scale-[0.98] disabled:opacity-50";

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <div>
      <span className={labelClass}>{label}</span>
      {children}
      {hint ? <p className="mt-1 text-xs text-[var(--dim)]">{hint}</p> : null}
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string>(() => {
    try {
      return localStorage.getItem(TOKEN_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [adminToken, setAdminToken] = useState<string>(() => {
    try {
      return localStorage.getItem(ADMIN_TOKEN_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [tab, setTab] = useState<Tab>("inicio");
  const [editing, setEditing] = useState<Quote | "new" | null>(null);
  const [toast, setToast] = useState("");
  const [quotaBlocked, setQuotaBlocked] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = (message: string, durationMs = 4200) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), durationMs);
  };

  const state = useQuery({
    queryKey: ["state", token],
    queryFn: () => api.getState({ token }),
    refetchOnWindowFocus: true,
  });
  const data = state.data;
  const provider = data?.provider ?? null;

  useEffect(() => {
    if (data && !data.provider && token) {
      setToken("");
      try {
        localStorage.removeItem(TOKEN_KEY);
      } catch {
        /* ignore */
      }
    }
  }, [data, token]);

  const saveToken = (next: string) => {
    setToken(next);
    try {
      localStorage.setItem(TOKEN_KEY, next);
    } catch {
      /* ignore */
    }
  };

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });

  const saveAdminToken = (next: string) => {
    setAdminToken(next);
    try {
      if (next) localStorage.setItem(ADMIN_TOKEN_KEY, next);
      else localStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch {
      /* ignore */
    }
  };

  const invalidateAll = async () => {
    await invalidate();
    await queryClient.invalidateQueries({ queryKey: ["admin-requests"] });
    await queryClient.invalidateQueries({ queryKey: ["plan-status"] });
  };

  // Aba ADM em tempo real: com o administrador logado (ou sendo o dono do
  // Space), as solicitações de plano são conferidas a cada 3 segundos.
  const adminQuery = useQuery({
    queryKey: ["admin-requests", adminToken],
    queryFn: () => api.adminListRequests({ adminToken: adminToken || undefined }),
    enabled: Boolean(adminToken) || data?.isOwner === true,
    refetchInterval: 3000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (adminQuery.isError && adminToken) saveAdminToken("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminQuery.isError]);

  const prevPendingAdmin = useRef<number | null>(null);
  useEffect(() => {
    const count = adminQuery.data?.pendingCount;
    if (count === undefined) return;
    const prev = prevPendingAdmin.current;
    prevPendingAdmin.current = count;
    if (prev !== null && count > prev && adminToken && !data?.isOwner) {
      showToast(
        "Nova solicitação de plano aguardando liberação na aba ADM.",
        8000,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminQuery.data?.pendingCount]);

  const pendingAdminCount =
    adminQuery.data?.pendingCount ??
    data?.adminRequests.filter((r) => r.status === "pending").length ??
    0;

  // Tempo real: enquanto houver solicitação de plano pendente (do prestador
  // aguardando liberação ou do administrador aguardando para aprovar), o
  // aplicativo confere o servidor a cada 3 segundos; sem pendência, a cada
  // 12 segundos. Assim o plano comprado libera na hora, sem sair do app.
  const planStatus = useQuery({
    queryKey: ["plan-status", token],
    queryFn: () => api.getPlanStatus({ token }),
    refetchInterval: (query) => {
      const current = query.state.data;
      return current && (current.pendingPlan || current.pendingAdminCount > 0)
        ? 3000
        : 12000;
    },
    refetchOnWindowFocus: true,
  });

  const prevPlanStatus = useRef<{ token: string; status: PlanStatus } | null>(null);
  useEffect(() => {
    const current = planStatus.data;
    if (!current) return;
    const prev =
      prevPlanStatus.current?.token === token ? prevPlanStatus.current.status : null;
    prevPlanStatus.current = { token, status: current };
    if (!prev) return;

    const planLabel = (plan: "essencial" | "ilimitado") =>
      plan === "essencial" ? "Essencial" : "Ilimitado";

    // Plano liberado: solicitação pendente aprovada ou plano pago ativado.
    const released =
      (prev.pendingPlan &&
        !current.pendingPlan &&
        current.quota?.plan === prev.pendingPlan) ||
      (prev.quota?.plan === "free" &&
        current.quota &&
        current.quota.plan !== "free");
    if (released && current.quota && current.quota.plan !== "free") {
      setQuotaBlocked(false);
      showToast(
        `Plano ${planLabel(current.quota.plan)} ativado! Já pode gerar seus orçamentos em PDF.`,
        8000,
      );
    } else if (
      prev.latestRequest?.status === "pending" &&
      current.latestRequest?.id === prev.latestRequest.id &&
      current.latestRequest?.status === "rejected"
    ) {
      showToast(
        "Sua solicitação de plano foi recusada. Confira o comprovante do Pix e fale com o suporte no WhatsApp.",
        8000,
      );
    } else if (
      prev.quota &&
      prev.quota.plan !== "free" &&
      current.quota?.plan === "free" &&
      !current.pendingPlan
    ) {
      showToast("Seu plano venceu. Renove na aba Planos para continuar gerando PDFs.", 8000);
    }

    // Administrador: nova solicitação chegou para aprovar.
    if (current.pendingAdminCount > prev.pendingAdminCount) {
      showToast(
        "Nova solicitação de plano aguardando aprovação. Confira o Pix e aprove no seu Perfil.",
        8000,
      );
    }

    const changed =
      prev.quota?.plan !== current.quota?.plan ||
      prev.quota?.remaining !== current.quota?.remaining ||
      prev.pendingPlan !== current.pendingPlan ||
      prev.latestRequest?.id !== current.latestRequest?.id ||
      prev.latestRequest?.status !== current.latestRequest?.status ||
      prev.pendingAdminCount !== current.pendingAdminCount ||
      prev.latestAdminRequestId !== current.latestAdminRequestId;
    if (changed) void invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planStatus.data, token]);

  // Ao voltar para o aplicativo, confere na hora (sem esperar o próximo ciclo).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void planStatus.refetch();
        void state.refetch();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exportQuote = async (quote: Quote, mode: "download" | "whatsapp"): Promise<boolean> => {
    if (!provider) return false;
    const auth = await api.authorizePdf({ token, quoteId: quote.id });
    await invalidate();
    if (!auth.ok) {
      setQuotaBlocked(true);
      return false;
    }
    const { blob, filename } = await buildQuotePdf(provider, quote);
    const file = new File([blob], filename, { type: "application/pdf" });
    if (mode === "whatsapp") {
      const nav = navigator as Navigator & {
        canShare?: (data: { files: File[] }) => boolean;
      };
      if (nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `Orçamento ${quote.number}`,
            text: `Olá, ${quote.clientName}! Segue o orçamento dos serviços.`,
          });
          showToast("PDF pronto para enviar.");
          return true;
        } catch {
          /* user cancelled share; fall through to download + WhatsApp */
        }
      }
      downloadBlob(blob, filename);
      if (quote.clientPhone) {
        const message =
          `Olá, ${quote.clientName}! Aqui é ${provider.businessName || provider.name}. ` +
          `Preparei seu orçamento (nº ${quote.number}) no valor de ${formatBRL(quote.totalCents)}. ` +
          `Acabei de baixar o PDF e já te envio aqui na conversa.`;
        window.open(whatsappLink(quote.clientPhone, message), "_blank");
        showToast("PDF baixado. Anexe o arquivo na conversa do WhatsApp que abriu.");
      } else {
        showToast("PDF baixado. Cadastre o telefone do cliente para abrir o WhatsApp direto.");
      }
      return true;
    }
    downloadBlob(blob, filename);
    showToast(
      auth.alreadyExported
        ? "PDF baixado novamente, sem gastar sua cota."
        : "PDF gerado e baixado.",
    );
    return true;
  };

  const admPanel = (
    <AdmPanel
      adminToken={adminToken}
      isOwner={data?.isOwner ?? false}
      requests={adminQuery.data?.requests ?? data?.adminRequests ?? []}
      onAdminLogin={saveAdminToken}
      onAdminLogout={() => saveAdminToken("")}
      showToast={showToast}
      invalidate={invalidateAll}
    />
  );

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />

      {state.isPending ? (
        <main className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-6">
          <Logo size={72} />
          <p className="font-display text-lg font-bold">Contato Certo SP</p>
          <p className="text-sm text-[var(--dim)]">Carregando…</p>
        </main>
      ) : state.isError ? (
        <main className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-6 text-center">
          <Logo size={72} />
          <p className="font-display text-lg font-bold">Não conseguimos carregar</p>
          <p className="max-w-sm text-sm text-[var(--dim)]">
            Confira sua conexão e tente de novo.
          </p>
          <button type="button" className={primaryBtn} onClick={() => state.refetch()}>
            Tentar novamente
          </button>
        </main>
      ) : !provider ? (
        <Landing
          admPanel={admPanel}
          admPendingCount={pendingAdminCount}
          onAuthenticated={(nextToken) => {
            saveToken(nextToken);
            setTab("inicio");
          }}
          showToast={showToast}
        />
      ) : (
        <>
          <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 pt-safe backdrop-blur">
            <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
              {provider.logoUrl ? (
                <img
                  src={provider.logoUrl}
                  alt={`Logomarca de ${provider.businessName || provider.name}`}
                  className="h-11 w-11 rounded-xl object-cover"
                />
              ) : (
                <Logo size={44} />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-base font-extrabold leading-tight">
                  {provider.businessName || provider.name}
                </p>
                <p className="text-xs text-[var(--dim)]">
                  {professionLabel(provider.profession)} • Plano {PLAN_LABELS[provider.quota.plan]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab("planos")}
                className="rounded-full bg-[var(--orange-soft)] px-3 py-1.5 text-xs font-bold text-[var(--orange)]"
                aria-label="Ver minha cota de orçamentos e planos"
              >
                {provider.quota.remaining === null
                  ? "PDFs ilimitados"
                  : `${provider.quota.remaining} PDFs restantes`}
              </button>
            </div>
          </header>

          <main className="mx-auto max-w-3xl px-4 pb-32 pt-4">
            {editing ? (
              <QuoteEditor
                key={editing === "new" ? "new" : editing.id}
                token={token}
                provider={provider}
                quote={editing === "new" ? null : editing}
                onClose={() => setEditing(null)}
                onSaved={async () => {
                  await invalidate();
                }}
                exportQuote={exportQuote}
                showToast={showToast}
              />
            ) : tab === "inicio" ? (
              <HomeTab
                provider={provider}
                quotes={data?.quotes ?? []}
                goNew={() => setEditing("new")}
                goQuotes={() => setTab("orcamentos")}
                goPlans={() => setTab("planos")}
                onEdit={(quote) => setEditing(quote)}
              />
            ) : tab === "orcamentos" ? (
              <QuotesTab
                token={token}
                quotes={data?.quotes ?? []}
                onEdit={(quote) => setEditing(quote)}
                goNew={() => setEditing("new")}
                exportQuote={exportQuote}
                showToast={showToast}
                invalidate={invalidate}
              />
            ) : tab === "planos" ? (
              <PlansTab
                token={token}
                provider={provider}
                myRequests={data?.myRequests ?? []}
                showToast={showToast}
                invalidate={invalidate}
              />
            ) : tab === "adm" ? (
              admPanel
            ) : (
              <ProfileTab
                key={provider.id}
                token={token}
                provider={provider}
                showToast={showToast}
                invalidate={invalidate}
                onLogout={() => {
                  saveToken("");
                  setTab("inicio");
                }}
              />
            )}
          </main>

          {!editing && (
            <nav
              aria-label="Navegação principal"
              className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)] pb-safe"
            >
              <div className="mx-auto grid max-w-3xl grid-cols-6">
                {(
                  [
                    ["inicio", "Início", Home],
                    ["orcamentos", "Orçamentos", FileText],
                    ["novo", "Novo", PlusCircle],
                    ["planos", "Planos", Crown],
                    ["perfil", "Perfil", User],
                    ["adm", "ADM", ShieldCheck],
                  ] as [Tab, string, typeof Home][]
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    aria-label={label}
                    aria-current={tab === id ? "page" : undefined}
                    onClick={() => (id === "novo" ? setEditing("new") : setTab(id))}
                    className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${
                      tab === id && id !== "novo"
                        ? "text-[var(--accent)]"
                        : "text-[var(--dim)]"
                    }`}
                  >
                    <Icon size={22} strokeWidth={tab === id ? 2.6 : 2} />
                    {label}
                    {id === "adm" && pendingAdminCount > 0 && (
                      <span
                        className="absolute right-[calc(50%-20px)] top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--orange)] px-1 text-[11px] font-extrabold text-white"
                        aria-label="Solicitações de plano aguardando liberação"
                      >
                        {pendingAdminCount}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </nav>
          )}
        </>
      )}

      <InstallButton raised={Boolean(provider) && !editing} />

      {quotaBlocked && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Cota de PDFs esgotada"
        >
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] p-6">
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-xl font-extrabold">
                Sua cota de PDFs acabou
              </h2>
              <button
                type="button"
                aria-label="Fechar aviso de cota"
                onClick={() => setQuotaBlocked(false)}
                className="rounded-full p-1 text-[var(--dim)]"
              >
                <X size={22} />
              </button>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
              Você já usou os PDFs do seu plano atual. Escolha um plano para
              continuar gerando orçamentos em PDF para seus clientes: 30 por
              R$ 19,90/mês ou ilimitado por R$ 49,90/mês.
            </p>
            <button
              type="button"
              className={`${primaryBtn} mt-5 w-full`}
              onClick={() => {
                setQuotaBlocked(false);
                setEditing(null);
                setTab("planos");
              }}
            >
              <Crown size={20} /> Ver planos
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 z-50 mx-auto max-w-md rounded-2xl bg-[var(--navy)] px-4 py-3 text-center text-sm font-semibold text-white shadow-lg"
          style={{ bottom: "calc(96px + env(safe-area-inset-bottom, 0px))", color: "#fff" }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}

/* ---------------- Download / install button ---------------- */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

function InstallButton({ raised }: { raised: boolean }) {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const install = async () => {
    if (promptEvent) {
      await promptEvent.prompt();
      await promptEvent.userChoice.catch(() => undefined);
      setPromptEvent(null);
      setOpen(false);
    }
  };

  return (
    <>
      <button
        type="button"
        aria-label="Download do aplicativo Contato Certo SP"
        onClick={() => setOpen(true)}
        className="fixed right-4 z-40 inline-flex items-center gap-2 rounded-full bg-[var(--orange)] px-4 py-3 font-display text-sm font-extrabold text-white shadow-lg transition active:scale-95"
        style={{
          bottom: raised
            ? "calc(88px + env(safe-area-inset-bottom, 0px))"
            : "calc(20px + env(safe-area-inset-bottom, 0px))",
        }}
      >
        <Download size={19} strokeWidth={2.6} />
        Baixar app
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Baixar o aplicativo Contato Certo SP"
        >
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <Logo size={48} />
                <h2 className="font-display text-xl font-extrabold">
                  Baixar o Contato Certo SP
                </h2>
              </div>
              <button
                type="button"
                aria-label="Fechar download do aplicativo"
                onClick={() => setOpen(false)}
                className="rounded-full p-1 text-[var(--dim)]"
              >
                <X size={22} />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
              Deixe o Contato Certo SP na tela inicial do seu celular para
              montar orçamentos rapidinho, direto da casa do cliente.
            </p>
            {promptEvent ? (
              <button type="button" className={`${primaryBtn} mt-5 w-full`} onClick={install}>
                <Download size={20} /> Instalar agora
              </button>
            ) : (
              <div className="mt-4 space-y-3 text-sm leading-relaxed">
                <p>
                  <strong>Android (Chrome):</strong> toque no menu{" "}
                  <strong>⋮</strong> do navegador e escolha{" "}
                  <strong>“Adicionar à tela inicial”</strong> ou{" "}
                  <strong>“Instalar aplicativo”</strong>.
                </p>
                <p>
                  <strong>iPhone (Safari):</strong> toque no botão{" "}
                  <strong>Compartilhar</strong> e escolha{" "}
                  <strong>“Adicionar à Tela de Início”</strong>.
                </p>
              </div>
            )}
            <button
              type="button"
              className={`${secondaryBtn} mt-4 w-full`}
              onClick={() => setOpen(false)}
            >
              Agora não
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- ADM: liberação manual dos planos ---------------- */

function AdmPanel({
  adminToken,
  isOwner,
  requests,
  onAdminLogin,
  onAdminLogout,
  showToast,
  invalidate,
}: {
  adminToken: string;
  isOwner: boolean;
  requests: AdminRequest[];
  onAdminLogin: (token: string) => void;
  onAdminLogout: () => void;
  showToast: (message: string, durationMs?: number) => void;
  invalidate: () => Promise<unknown>;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [usernameError, setUsernameError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const authed = Boolean(adminToken) || isOwner;

  const login = useMutation({
    mutationFn: () => api.adminLogin({ username: username.trim(), password }),
    onSuccess: ({ adminToken: next }) => {
      setPassword("");
      onAdminLogin(next);
      showToast("Bem-vindo à aba ADM. Solicitações atualizando em tempo real.");
    },
    onError: (error) => showToast(error.message),
  });

  const logout = useMutation({
    mutationFn: () => api.adminLogout({ adminToken }),
    onSuccess: () => onAdminLogout(),
    onError: () => onAdminLogout(),
  });

  const decide = useMutation({
    mutationFn: (args: { requestId: number; approve: boolean }) =>
      api.adminDecidePlan({ ...args, adminToken: adminToken || undefined }),
    onSuccess: async (_data, args) => {
      await invalidate();
      showToast(
        args.approve
          ? "Plano liberado! O prestador já vê a liberação no aplicativo dele, em tempo real."
          : "Solicitação recusada.",
        6000,
      );
    },
    onError: (error) => showToast(error.message),
  });

  if (!authed) {
    return (
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent)] text-white">
            <ShieldCheck size={24} />
          </span>
          <div>
            <h2 className="font-display text-lg font-extrabold">Área do administrador</h2>
            <p className="text-sm text-[var(--dim)]">
              Entre para liberar os planos comprados pelos prestadores.
            </p>
          </div>
        </div>
        <form
          className="mt-5 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!username.trim()) {
              setUsernameError("Informe o usuário do administrador.");
              return;
            }
            if (!password) {
              setPasswordError("Informe a senha do administrador.");
              return;
            }
            login.mutate();
          }}
        >
          <Field label="Usuário do administrador">
            <input
              {...FIELDS.adminLogin.username}
              className={inputClass}
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                setUsernameError("");
              }}
              autoComplete="username"
              aria-label="Usuário do administrador"
              placeholder="Usuário ADM"
            />
            {usernameError && (
              <p className="mt-1 text-sm font-semibold text-[var(--red)]">{usernameError}</p>
            )}
          </Field>
          <Field label="Senha do administrador">
            <input
              {...FIELDS.adminLogin.password}
              className={inputClass}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setPasswordError("");
              }}
              autoComplete="current-password"
              aria-label="Senha do administrador"
              placeholder="Senha ADM"
            />
            {passwordError && (
              <p className="mt-1 text-sm font-semibold text-[var(--red)]">{passwordError}</p>
            )}
          </Field>
          <button type="submit" disabled={login.isPending} className={`${primaryBtn} w-full`}>
            <ShieldCheck size={20} />
            {login.isPending ? "Entrando…" : "Entrar na aba ADM"}
          </button>
        </form>
      </section>
    );
  }

  const pending = requests.filter((r) => r.status === "pending");
  const decided = requests.filter((r) => r.status !== "pending");

  const requestCard = (request: AdminRequest) => (
    <li key={request.id} className="rounded-2xl bg-[var(--surface-alt)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display font-bold">{request.providerName}</p>
          <p className="text-xs text-[var(--dim)]">
            {professionLabel(request.providerProfession)} •{" "}
            {formatPhone(request.providerPhone)}
          </p>
          <p className="mt-0.5 text-xs text-[var(--dim)]">
            Solicitado em{" "}
            {new Date(request.createdAt).toLocaleString("pt-BR", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </div>
        <span className="rounded-full bg-[var(--surface)] px-3 py-1 text-xs font-bold">
          Plano {request.plan === "essencial" ? "Essencial" : "Ilimitado"} •{" "}
          {formatBRL(request.priceCents)}/mês
        </span>
      </div>
      {request.status === "pending" ? (
        <>
          <a
            href={whatsappLink(
              request.providerPhone,
              `Olá, ${request.providerName}! Aqui é o Contato Certo SP. Recebi sua solicitação do plano ${request.plan === "essencial" ? "Essencial" : "Ilimitado"} (${formatBRL(request.priceCents)}/mês). Pode me enviar o comprovante do Pix por aqui?`,
            )}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-[var(--green)]"
            aria-label={`Falar com ${request.providerName} no WhatsApp sobre o comprovante`}
          >
            <MessageCircle size={17} /> Conferir comprovante no WhatsApp
          </a>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ requestId: request.id, approve: true })}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--green)] px-4 py-3 font-display font-bold text-white disabled:opacity-50"
              aria-label={`Liberar plano ${request.plan === "essencial" ? "Essencial" : "Ilimitado"} de ${request.providerName}`}
            >
              <Check size={18} /> Liberar plano
            </button>
            <button
              type="button"
              disabled={decide.isPending}
              onClick={() => decide.mutate({ requestId: request.id, approve: false })}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 font-semibold disabled:opacity-50"
              aria-label={`Recusar solicitação de ${request.providerName}`}
            >
              <X size={18} /> Recusar
            </button>
          </div>
        </>
      ) : (
        <p className="mt-2 text-xs font-semibold text-[var(--dim)]">
          {request.status === "approved" ? "Plano liberado" : "Recusada"}
          {request.decidedAt
            ? ` em ${new Date(request.decidedAt).toLocaleString("pt-BR", {
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              })}`
            : ""}
        </p>
      )}
    </li>
  );

  return (
    <>
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-lg font-extrabold">
          ADM — Liberação de planos{" "}
          {pending.length > 0 && (
            <span className="ml-1 rounded-full bg-[var(--orange)] px-2 py-0.5 text-xs font-bold text-white">
              {pending.length} aguardando
            </span>
          )}
        </h2>
        {adminToken && (
          <button
            type="button"
            onClick={() => logout.mutate()}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-bold"
            aria-label="Sair da aba ADM"
          >
            <LogOut size={14} /> Sair
          </button>
        )}
      </div>
      <p className="mt-1 flex items-start gap-2 text-sm text-[var(--dim)]">
        <span
          className="mt-1.5 h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[var(--green)]"
          aria-hidden="true"
        />
        <span>
          Tempo real: novas solicitações aparecem aqui automaticamente, sem
          recarregar. Confira o comprovante do Pix no WhatsApp e toque em
          “Liberar plano” — o prestador vê a liberação na hora, sem sair do
          aplicativo.
        </span>
      </p>

      {pending.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-[var(--green-soft)] p-4 text-sm font-semibold text-[var(--green)]">
          Nenhuma solicitação aguardando liberação agora.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">{pending.map(requestCard)}</ul>
      )}

      {decided.length > 0 && (
        <>
          <h3 className="mt-6 font-display text-base font-extrabold">Histórico</h3>
          <ul className="mt-3 space-y-3">{decided.slice(0, 20).map(requestCard)}</ul>
        </>
      )}
    </section>
    <GithubVercelPanel showToast={showToast} />
    </>
  );
}

/* Arquivos do projeto para publicar no GitHub + Vercel (URL pública própria,
   pronta para o PWABuilder). A lista segue a ordem de envio, um por um,
   mantendo as pastas src/, api/ e public/. */
const EXPORT_FILES: { path: string; label: string }[] = [
  { path: "README.md", label: "Passo a passo completo da publicação" },
  { path: "package.json", label: "Dependências do projeto" },
  { path: "vite.config.ts", label: "Configuração da compilação" },
  { path: "tsconfig.json", label: "Configuração do TypeScript" },
  { path: "index.html", label: "Página inicial do aplicativo" },
  { path: "vercel.json", label: "Configuração da Vercel" },
  { path: ".gitignore", label: "Arquivos que o GitHub deve ignorar" },
  { path: ".env.example", label: "Modelo das variáveis de ambiente" },
  { path: "api/actions.js", label: "Servidor: cadastro, cota, planos e aba ADM" },
  { path: "src/main.tsx", label: "Entrada do aplicativo e service worker" },
  { path: "src/App.tsx", label: "Telas do aplicativo" },
  { path: "src/api.ts", label: "Ligação das telas com o servidor" },
  { path: "src/platform.tsx", label: "Campos, arquivos e avisos" },
  { path: "src/catalog.ts", label: "Serviços de cada profissão" },
  { path: "src/pdf.ts", label: "Geração do orçamento em PDF" },
  { path: "src/theme.css", label: "Cores e estilo visual" },
  { path: "src/vite-env.d.ts", label: "Tipos do Vite" },
  { path: "public/manifest.webmanifest", label: "Manifesto do PWA (PWABuilder)" },
  { path: "public/sw.js", label: "Service worker do PWA (PWABuilder)" },
  { path: "public/icons/icon-192.png", label: "Ícone 192×192 da logomarca" },
  { path: "public/icons/icon-512.png", label: "Ícone 512×512 da logomarca" },
  { path: "public/icons/apple-touch-icon.png", label: "Ícone para iPhone/iPad" },
];

const EXPORT_CHECKLIST_KEY = "contato-certo-sp-github-vercel-checklist";

function GithubVercelPanel({
  showToast,
}: {
  showToast: (message: string, durationMs?: number) => void;
}) {
  const [done, setDone] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(EXPORT_CHECKLIST_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((p) => typeof p === "string") : [];
    } catch {
      return [];
    }
  });

  const toggle = (path: string) => {
    setDone((prev) => {
      const next = prev.includes(path)
        ? prev.filter((p) => p !== path)
        : [...prev, path];
      try {
        localStorage.setItem(EXPORT_CHECKLIST_KEY, JSON.stringify(next));
      } catch {
        // sem armazenamento local, a lista continua valendo nesta sessão
      }
      return next;
    });
  };

  const downloadFile = (path: string) => {
    showToast(
      `${path} já está publicado neste aplicativo. Para baixar os arquivos um por um, use a aba ADM da versão original.`,
      6000,
    );
  };

  const copyFile = async (path: string) => {
    downloadFile(path);
  };

  const copyList = async () => {
    const text = EXPORT_FILES.map((file, index) => `${index + 1}. ${file.path}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showToast("Lista de arquivos copiada, na ordem de envio.");
    } catch {
      showToast("Não foi possível copiar. Confira a lista aqui na tela.", 5000);
    }
  };

  return (
    <section className="mt-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <h2 className="font-display text-lg font-extrabold">Arquivos para GitHub e Vercel</h2>
      <p className="mt-1 text-sm text-[var(--dim)]">
        Baixe ou copie cada arquivo aqui, um por um, e envie para o repositório no GitHub,
        mantendo as pastas <strong>src/</strong>, <strong>api/</strong> e{" "}
        <strong>public/</strong> do jeito que estão. Marque cada um conforme for enviando:{" "}
        {done.length} de {EXPORT_FILES.length} prontos.
      </p>
      <ol className="mt-4 space-y-1.5">
        {EXPORT_FILES.map((file, index) => {
          const checked = done.includes(file.path);
          return (
            <li
              key={file.path}
              className="flex items-center gap-2 rounded-xl bg-[var(--surface-alt)] px-3 py-2"
            >
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(file.path)}
                  className="h-5 w-5 shrink-0 accent-[var(--accent)]"
                  aria-label={`Marcar ${file.path} como enviado`}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={`block break-all font-mono text-sm font-bold ${
                      checked ? "text-[var(--dim)] line-through" : ""
                    }`}
                  >
                    {index + 1}. {file.path}
                  </span>
                  <span className="block text-xs text-[var(--dim)]">{file.label}</span>
                </span>
                {checked && <Check size={18} className="shrink-0 text-[var(--green)]" />}
              </label>
              {!file.path.endsWith(".png") && (
                <button
                  type="button"
                  onClick={() => copyFile(file.path)}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)]"
                  aria-label={`Copiar o conteúdo de ${file.path}`}
                >
                  <Copy size={17} />
                </button>
              )}
              <button
                type="button"
                onClick={() => downloadFile(file.path)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white"
                aria-label={`Baixar o arquivo ${file.path}`}
              >
                <Download size={17} />
              </button>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        onClick={copyList}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] px-4 py-3 font-display font-bold"
        aria-label="Copiar a lista de arquivos na ordem de envio"
      >
        <Copy size={18} /> Copiar lista de arquivos
      </button>
      <div className="mt-4 space-y-2 text-sm text-[var(--dim)]">
        <p>
          <strong className="text-[var(--text)]">Na Vercel:</strong> importe o repositório do
          GitHub, depois em <strong>Storage</strong> conecte o banco <strong>Neon</strong>{" "}
          (grátis) — ele cria a variável DATABASE_URL sozinho.
        </p>
        <p>
          Em <strong>Settings → Environment Variables</strong>, crie{" "}
          <strong>ADMIN_USERNAME</strong> e <strong>ADMIN_PASSWORD</strong> com o usuário e a
          senha desta aba ADM. A senha fica só na Vercel, nunca no GitHub.
        </p>
        <p>
          Faça o deploy e o aplicativo ganha uma URL pública própria. É essa URL que você cola
          no <strong>PWABuilder</strong> para gerar o aplicativo Android — o manifesto e o
          service worker já vão nos arquivos.
        </p>
      </div>
    </section>
  );
}

/* ---------------- Landing + auth ---------------- */

function Landing({
  admPanel,
  admPendingCount,
  onAuthenticated,
  showToast,
}: {
  admPanel: ReactNode;
  admPendingCount: number;
  onAuthenticated: (token: string) => void;
  showToast: (message: string) => void;
}) {
  const [mode, setMode] = useState<"entrar" | "cadastrar">("cadastrar");
  const [showAdm, setShowAdm] = useState(false);
  const [form, setForm] = useState({
    name: "",
    businessName: "",
    profession: "montador" as ProfessionId,
    phone: "",
    password: "",
    cnpj: "",
    address: "",
    city: "",
  });
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const register = useMutation({
    mutationFn: () =>
      api.register({
        name: form.name.trim(),
        businessName: form.businessName.trim() || undefined,
        profession: form.profession,
        phone: form.phone.trim(),
        password: form.password,
        cnpj: form.cnpj.trim() || undefined,
        address: form.address.trim() || undefined,
        city: form.city.trim() || undefined,
      }),
    onSuccess: ({ token }) => {
      showToast("Cadastro feito! Você ganhou 8 orçamentos em PDF grátis.");
      onAuthenticated(token);
    },
    onError: (error) => showToast(error.message),
  });

  const login = useMutation({
    mutationFn: () => api.login({ phone: form.phone.trim(), password: form.password }),
    onSuccess: ({ token }) => onAuthenticated(token),
    onError: (error) => showToast(error.message),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (mode === "cadastrar") {
      if (form.name.trim().length < 2) {
        showToast("Informe seu nome para concluir o cadastro.");
        return;
      }
      if (form.password.length < 6) {
        showToast("Crie uma senha com pelo menos 6 caracteres.");
        return;
      }
      register.mutate();
    } else {
      login.mutate();
    }
  };

  const busy = register.isPending || login.isPending;

  return (
    <main className="mx-auto max-w-3xl px-4 pb-36 pt-6">
      <div className="flex items-center gap-3">
        <Logo size={56} />
        <div>
          <p className="font-display text-2xl font-extrabold leading-none">
            Contato Certo <span className="text-[var(--orange)]">SP</span>
          </p>
          <p className="mt-1 text-sm text-[var(--dim)]">
            Orçamentos profissionais em PDF para prestadores de serviços
          </p>
        </div>
      </div>

      <section className="mt-6 rounded-3xl bg-[var(--navy)] p-6 text-white" style={{ color: "#fff" }}>
        <h1 className="font-display text-2xl font-extrabold leading-tight sm:text-3xl">
          Monte o orçamento na casa do cliente e envie o PDF pelo WhatsApp
        </h1>
        <p className="mt-2 text-sm leading-relaxed opacity-85">
          Com sua logomarca, telefone, CNPJ e endereço, serviços detalhados e
          valores. Ao se cadastrar, você ganha{" "}
          <strong>8 orçamentos em PDF grátis</strong>.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {PROFESSIONS.map((profession) => {
            const Icon = PROFESSION_ICONS[profession.id];
            return (
              <span
                key={profession.id}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold"
              >
                <Icon size={14} /> {profession.label}
              </span>
            );
          })}
        </div>
      </section>

      <div className="mt-6">
        <button
          type="button"
          onClick={() => setShowAdm((prev) => !prev)}
          aria-expanded={showAdm}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 font-display font-bold"
        >
          <ShieldCheck size={20} className="text-[var(--accent)]" />
          Área do administrador (ADM)
          {admPendingCount > 0 && (
            <span className="rounded-full bg-[var(--orange)] px-2 py-0.5 text-xs font-extrabold text-white">
              {admPendingCount} aguardando
            </span>
          )}
        </button>
        {showAdm && <div className="mt-4">{admPanel}</div>}
      </div>

      <section className="mt-6 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
        <div
          className="grid grid-cols-2 rounded-2xl bg-[var(--surface-alt)] p-1"
          role="tablist"
          aria-label="Entrar ou cadastrar"
        >
          {(
            [
              ["cadastrar", "Criar cadastro grátis"],
              ["entrar", "Já tenho conta"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={`rounded-xl px-3 py-2.5 font-display text-sm font-bold ${
                mode === id
                  ? "bg-[var(--accent)] text-white"
                  : "text-[var(--dim)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="mt-5 space-y-4">
          {mode === "cadastrar" && (
            <>
              <Field label="Seu nome *">
                <input
                  {...FIELDS.register.name}
                  aria-label="Seu nome"
                  className={inputClass}
                  placeholder="Ex.: Carlos Sousa"
                  value={form.name}
                  onChange={(e) => set("name")(e.target.value)}
                  autoComplete="name"
                />
              </Field>
              <Field label="Nome da empresa (opcional)" hint="É o nome que aparece no topo do PDF.">
                <input
                  {...FIELDS.register.businessName}
                  aria-label="Nome da empresa"
                  className={inputClass}
                  placeholder="Ex.: Sousa Montagens & Pinturas"
                  value={form.businessName}
                  onChange={(e) => set("businessName")(e.target.value)}
                />
              </Field>
              <Field label="Sua profissão *">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {PROFESSIONS.map((profession) => {
                    const Icon = PROFESSION_ICONS[profession.id];
                    const active = form.profession === profession.id;
                    return (
                      <button
                        key={profession.id}
                        type="button"
                        aria-label={`Profissão: ${profession.label}`}
                        aria-pressed={active}
                        onClick={() => setForm((prev) => ({ ...prev, profession: profession.id }))}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                            : "border-[var(--border)] bg-[var(--surface)]"
                        }`}
                      >
                        <Icon size={18} className="shrink-0" />
                        {profession.label}
                      </button>
                    );
                  })}
                </div>
              </Field>
            </>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Telefone / WhatsApp *">
              <input
                {...FIELDS.register.phone}
                aria-label="Telefone ou WhatsApp com DDD"
                className={inputClass}
                placeholder="(18) 99148-8302"
                inputMode="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={(e) => set("phone")(e.target.value)}
              />
            </Field>
            <Field label="Senha *">
              <input
                {...FIELDS.register.password}
                type="password"
                aria-label="Senha"
                className={inputClass}
                placeholder={mode === "cadastrar" ? "Mínimo 6 caracteres" : "Sua senha"}
                autoComplete={mode === "cadastrar" ? "new-password" : "current-password"}
                value={form.password}
                onChange={(e) => set("password")(e.target.value)}
              />
            </Field>
          </div>

          {mode === "cadastrar" && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="CNPJ (opcional)">
                  <input
                    {...FIELDS.register.cnpj}
                    aria-label="CNPJ opcional"
                    className={inputClass}
                    placeholder="00.000.000/0001-00"
                    inputMode="numeric"
                    value={form.cnpj}
                    onChange={(e) => set("cnpj")(e.target.value)}
                  />
                </Field>
                <Field label="Cidade / UF">
                  <input
                    {...FIELDS.register.city}
                    aria-label="Cidade e UF"
                    className={inputClass}
                    placeholder="Ex.: Assis/SP"
                    value={form.city}
                    onChange={(e) => set("city")(e.target.value)}
                  />
                </Field>
              </div>
              <Field label="Endereço (opcional)">
                <input
                  {...FIELDS.register.address}
                  aria-label="Endereço"
                  className={inputClass}
                  placeholder="Rua, número, bairro"
                  value={form.address}
                  onChange={(e) => set("address")(e.target.value)}
                />
              </Field>
            </>
          )}

          <button type="submit" disabled={busy} className={`${primaryBtn} w-full py-3.5 text-base`}>
            {busy
              ? "Aguarde…"
              : mode === "cadastrar"
                ? "Cadastrar e ganhar 8 PDFs grátis"
                : "Entrar"}
          </button>
          <p className="text-center text-xs text-[var(--dim)]">
            Depois dos 8 grátis: 30 orçamentos por R$ 19,90/mês ou ilimitado
            por R$ 49,90/mês, pago via Pix.
          </p>
        </form>
      </section>

      <section className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          ["8 PDFs grátis", "Para conhecer e já fechar os primeiros serviços."],
          ["PDF com sua marca", "Logomarca, telefone, CNPJ e endereço no orçamento."],
          ["Serviços por profissão", "Listas prontas de montador, pintor, pedreiro e mais."],
        ].map(([title, body]) => (
          <div
            key={title}
            className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5"
          >
            <BadgeCheck size={22} className="text-[var(--orange)]" />
            <p className="mt-2 font-display font-extrabold">{title}</p>
            <p className="mt-1 text-sm text-[var(--dim)]">{body}</p>
          </div>
        ))}
      </section>
    </main>
  );
}

/* ---------------- Home tab ---------------- */

function QuotaRing({ provider }: { provider: Provider }) {
  const { quota } = provider;
  const unlimited = quota.remaining === null;
  const fraction = unlimited
    ? 1
    : quota.limit && quota.limit > 0
      ? (quota.remaining ?? 0) / quota.limit
      : 0;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="relative h-24 w-24 shrink-0" aria-hidden="true">
      <svg viewBox="0 0 84 84" className="h-24 w-24 -rotate-90">
        <circle cx="42" cy="42" r={radius} fill="none" stroke="var(--surface-alt)" strokeWidth="9" />
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke={fraction <= 0.15 && !unlimited ? "var(--orange)" : "var(--accent)"}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - Math.max(0, Math.min(1, fraction)))}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {unlimited ? (
          <InfinityIcon size={30} className="text-[var(--accent)]" />
        ) : (
          <span className="font-display text-2xl font-extrabold leading-none">
            {quota.remaining}
          </span>
        )}
        <span className="text-[10px] font-semibold text-[var(--dim)]">
          {unlimited ? "ilimitado" : "PDFs livres"}
        </span>
      </div>
    </div>
  );
}

function HomeTab({
  provider,
  quotes,
  goNew,
  goQuotes,
  goPlans,
  onEdit,
}: {
  provider: Provider;
  quotes: Quote[];
  goNew: () => void;
  goQuotes: () => void;
  goPlans: () => void;
  onEdit: (quote: Quote) => void;
}) {
  const approved = quotes.filter((q) => q.status === "aprovado");
  const approvedTotal = approved.reduce((sum, q) => sum + q.totalCents, 0);
  const { quota } = provider;

  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex items-center gap-4">
          <QuotaRing provider={provider} />
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg font-extrabold">
              Plano {PLAN_LABELS[quota.plan]}
            </p>
            <p className="text-sm leading-relaxed text-[var(--dim)]">
              {quota.plan === "free"
                ? `Você usou ${quota.used} dos ${quota.limit} orçamentos em PDF grátis.`
                : quota.plan === "essencial"
                  ? `Você usou ${quota.used} dos ${quota.limit} PDFs deste mês.`
                  : "Orçamentos em PDF sem limite neste mês."}
              {quota.planExpiresAt &&
                ` Válido até ${new Date(quota.planExpiresAt).toLocaleDateString("pt-BR")}.`}
            </p>
            {quota.remaining !== null && quota.remaining <= 2 && (
              <button
                type="button"
                onClick={goPlans}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--orange)] px-3.5 py-1.5 text-xs font-bold text-white"
              >
                <Crown size={14} /> Garantir mais PDFs
              </button>
            )}
          </div>
        </div>
        <button type="button" onClick={goNew} className={`${primaryBtn} mt-5 w-full py-4 text-base`}>
          <PlusCircle size={22} /> Novo orçamento
        </button>
      </section>

      <section className="grid grid-cols-3 gap-3">
        {[
          [String(quotes.length), "orçamentos"],
          [String(approved.length), "aprovados"],
          [formatBRL(approvedTotal), "em aprovados"],
        ].map(([value, label]) => (
          <div
            key={label}
            className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 text-center"
          >
            <p className="truncate font-display text-lg font-extrabold">{value}</p>
            <p className="text-xs text-[var(--dim)]">{label}</p>
          </div>
        ))}
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-extrabold">Orçamentos recentes</h2>
          {quotes.length > 0 && (
            <button type="button" onClick={goQuotes} className="text-sm font-bold text-[var(--accent)]">
              Ver todos
            </button>
          )}
        </div>
        {quotes.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-6 text-center">
            <FileText size={32} className="mx-auto text-[var(--dim)]" />
            <p className="mt-2 font-display font-bold">Nenhum orçamento ainda</p>
            <p className="mx-auto mt-1 max-w-xs text-sm text-[var(--dim)]">
              Toque em “Novo orçamento”, escolha os serviços da sua profissão e
              gere o PDF para o cliente.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {quotes.slice(0, 5).map((quote) => (
              <li key={quote.id}>
                <button
                  type="button"
                  onClick={() => onEdit(quote)}
                  className="flex w-full items-center gap-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left"
                  aria-label={`Abrir orçamento ${quote.number} de ${quote.clientName}`}
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--surface-alt)] font-display text-sm font-extrabold text-[var(--accent)]">
                    {quote.number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display font-bold">
                      {quote.clientName}
                    </span>
                    <span className="block text-xs text-[var(--dim)]">
                      {professionLabel(quote.profession)} • {STATUS_LABELS[quote.status]} •{" "}
                      {new Date(quote.createdAt).toLocaleDateString("pt-BR")}
                    </span>
                  </span>
                  <span className="font-display font-extrabold">
                    {formatBRL(quote.totalCents)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ---------------- Quotes list ---------------- */

function QuotesTab({
  token,
  quotes,
  onEdit,
  goNew,
  exportQuote,
  showToast,
  invalidate,
}: {
  token: string;
  quotes: Quote[];
  onEdit: (quote: Quote) => void;
  goNew: () => void;
  exportQuote: (quote: Quote, mode: "download" | "whatsapp") => Promise<boolean>;
  showToast: (message: string) => void;
  invalidate: () => Promise<unknown>;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<QuoteStatus | "todos">("todos");
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const remove = useMutation({
    mutationFn: (id: number) => api.deleteQuote({ token, id }),
    onSuccess: async () => {
      await invalidate();
      setConfirmDelete(null);
      showToast("Orçamento excluído.");
    },
    onError: (error) => showToast(error.message),
  });
  const duplicate = useMutation({
    mutationFn: (id: number) => api.duplicateQuote({ token, id }),
    onSuccess: async () => {
      await invalidate();
      showToast("Orçamento duplicado como novo rascunho.");
    },
    onError: (error) => showToast(error.message),
  });
  const setStatus = useMutation({
    mutationFn: (args: { id: number; status: QuoteStatus }) =>
      api.setQuoteStatus({ token, ...args }),
    onSuccess: async () => {
      await invalidate();
    },
    onError: (error) => showToast(error.message),
  });

  const visible = useMemo(
    () =>
      quotes.filter((quote) => {
        if (filter !== "todos" && quote.status !== filter) return false;
        const term = search.trim().toLowerCase();
        if (!term) return true;
        return (
          quote.clientName.toLowerCase().includes(term) ||
          String(quote.number).includes(term)
        );
      }),
    [quotes, filter, search],
  );

  const runExport = async (quote: Quote, mode: "download" | "whatsapp") => {
    setBusyId(quote.id);
    try {
      await exportQuote(quote, mode);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Não foi possível gerar o PDF.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-xl font-extrabold">Meus orçamentos</h2>
        <button type="button" onClick={goNew} className={primaryBtn}>
          <Plus size={18} /> Novo
        </button>
      </div>

      <div className="relative">
        <Search
          size={18}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]"
        />
        <input
          aria-label="Buscar orçamento por cliente ou número"
          className={`${inputClass} pl-10`}
          placeholder="Buscar por cliente ou número…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por situação">
        {(["todos", "rascunho", "enviado", "aprovado", "recusado"] as const).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${
              filter === id
                ? "bg-[var(--accent)] text-white"
                : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
            }`}
          >
            {id === "todos" ? "Todos" : STATUS_LABELS[id]}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-6 text-center">
          <FileText size={32} className="mx-auto text-[var(--dim)]" />
          <p className="mt-2 font-display font-bold">
            {quotes.length === 0 ? "Nenhum orçamento ainda" : "Nada encontrado"}
          </p>
          <p className="mx-auto mt-1 max-w-xs text-sm text-[var(--dim)]">
            {quotes.length === 0
              ? "Crie seu primeiro orçamento e gere o PDF grátis para o cliente."
              : "Tente outra busca ou outro filtro."}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {visible.map((quote) => (
            <li
              key={quote.id}
              className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--surface-alt)] font-display text-sm font-extrabold text-[var(--accent)]">
                  {quote.number}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display font-bold">{quote.clientName}</p>
                  <p className="text-xs text-[var(--dim)]">
                    {professionLabel(quote.profession)} •{" "}
                    {new Date(quote.createdAt).toLocaleDateString("pt-BR")} •{" "}
                    {quote.items.length} serviço{quote.items.length > 1 ? "s" : ""}
                    {quote.exportedAt ? " • PDF já gerado" : ""}
                  </p>
                </div>
                <p className="font-display text-lg font-extrabold">
                  {formatBRL(quote.totalCents)}
                </p>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`status-${quote.id}`}>
                  Situação do orçamento {quote.number}
                </label>
                <select
                  id={`status-${quote.id}`}
                  value={quote.status}
                  onChange={(e) =>
                    setStatus.mutate({ id: quote.id, status: e.target.value as QuoteStatus })
                  }
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] px-2.5 py-2 text-sm font-semibold"
                >
                  {(Object.keys(STATUS_LABELS) as QuoteStatus[]).map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onEdit(quote)}
                  className={secondaryBtn}
                  aria-label={`Editar orçamento ${quote.number}`}
                >
                  <Pencil size={16} /> Editar
                </button>
                <button
                  type="button"
                  disabled={busyId === quote.id}
                  onClick={() => runExport(quote, "download")}
                  className={secondaryBtn}
                  aria-label={`Baixar PDF do orçamento ${quote.number}`}
                >
                  <FileDown size={16} /> PDF
                </button>
                <button
                  type="button"
                  disabled={busyId === quote.id}
                  onClick={() => runExport(quote, "whatsapp")}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--green)] px-4 py-2.5 font-semibold text-white disabled:opacity-50"
                  aria-label={`Enviar orçamento ${quote.number} pelo WhatsApp`}
                >
                  <MessageCircle size={16} /> WhatsApp
                </button>
                <button
                  type="button"
                  disabled={duplicate.isPending}
                  onClick={() => duplicate.mutate(quote.id)}
                  className={secondaryBtn}
                  aria-label={`Duplicar orçamento ${quote.number}`}
                >
                  <Copy size={16} /> Duplicar
                </button>
                {confirmDelete === quote.id ? (
                  <>
                    <button
                      type="button"
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(quote.id)}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--red)] px-4 py-2.5 font-semibold text-white disabled:opacity-50"
                    >
                      Confirmar exclusão
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(null)}
                      className={secondaryBtn}
                    >
                      Cancelar
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(quote.id)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 font-semibold text-[var(--red)]"
                    aria-label={`Excluir orçamento ${quote.number}`}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- Quote editor ---------------- */

interface DraftItem {
  name: string;
  qty: string;
  unit: string;
  priceText: string;
}

function QuoteEditor({
  token,
  provider,
  quote,
  onClose,
  onSaved,
  exportQuote,
  showToast,
}: {
  token: string;
  provider: Provider;
  quote: Quote | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  exportQuote: (quote: Quote, mode: "download" | "whatsapp") => Promise<boolean>;
  showToast: (message: string) => void;
}) {
  const [clientName, setClientName] = useState(quote?.clientName ?? "");
  const [clientPhone, setClientPhone] = useState(quote?.clientPhone ?? "");
  const [clientAddress, setClientAddress] = useState(quote?.clientAddress ?? "");
  const [profession, setProfession] = useState<ProfessionId>(
    quote?.profession ?? provider.profession,
  );
  const [items, setItems] = useState<DraftItem[]>(
    quote?.items.map((item) => ({
      name: item.name,
      qty: String(item.qty).replace(".", ","),
      unit: item.unit,
      priceText: centsToText(item.unitPriceCents),
    })) ?? [],
  );
  const [discountText, setDiscountText] = useState(
    quote && quote.discountCents > 0 ? centsToText(quote.discountCents) : "",
  );
  const [notes, setNotes] = useState(quote?.notes ?? "");
  const [paymentTerms, setPaymentTerms] = useState(
    quote?.paymentTerms ?? "50% de entrada e 50% na conclusão do serviço",
  );
  const [validityDays, setValidityDays] = useState(String(quote?.validityDays ?? 15));
  const [savedQuote, setSavedQuote] = useState<Quote | null>(quote);
  const [exported, setExported] = useState(Boolean(quote?.exportedAt));
  const [busy, setBusy] = useState(false);

  const parsedItems = items.map((item) => ({
    name: item.name.trim(),
    qty: Number.parseFloat(item.qty.replace(",", ".")) || 0,
    unit: item.unit,
    unitPriceCents: parseMoneyToCents(item.priceText),
  }));
  const subtotal = parsedItems.reduce(
    (sum, item) => sum + Math.round(item.qty * item.unitPriceCents),
    0,
  );
  const discount = Math.min(parseMoneyToCents(discountText), subtotal);
  const total = subtotal - discount;

  const addService = (name: string, unit: string) => {
    setItems((prev) => {
      const index = prev.findIndex((item) => item.name === name);
      if (index >= 0) {
        return prev.map((item, i) =>
          i === index
            ? {
                ...item,
                qty: String((Number.parseFloat(item.qty.replace(",", ".")) || 0) + 1).replace(
                  ".",
                  ",",
                ),
              }
            : item,
        );
      }
      return [...prev, { name, qty: "1", unit, priceText: "" }];
    });
  };

  const updateItem = (index: number, patch: Partial<DraftItem>) =>
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  const save = useMutation({
    mutationFn: () =>
      api.saveQuote({
        token,
        id: savedQuote?.id,
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim() || undefined,
        clientAddress: clientAddress.trim() || undefined,
        profession,
        items: parsedItems,
        discountCents: discount,
        notes: notes.trim() || undefined,
        paymentTerms: paymentTerms.trim() || undefined,
        validityDays: Math.max(1, Number.parseInt(validityDays, 10) || 15),
      }),
    onError: (error) => showToast(error.message),
  });

  const validate = (): boolean => {
    if (clientName.trim().length < 2) {
      showToast("Informe o nome do cliente.");
      return false;
    }
    if (parsedItems.length === 0) {
      showToast("Adicione pelo menos um serviço ao orçamento.");
      return false;
    }
    if (parsedItems.some((item) => !item.name)) {
      showToast("Dê um nome a cada serviço do orçamento.");
      return false;
    }
    if (parsedItems.some((item) => item.qty <= 0)) {
      showToast("Confira as quantidades: cada serviço precisa ter quantidade maior que zero.");
      return false;
    }
    return true;
  };

  const handleSave = async (mode: "draft" | "download" | "whatsapp") => {
    if (!validate() || busy) return;
    setBusy(true);
    try {
      const { quote: saved } = await save.mutateAsync();
      setSavedQuote(saved);
      await onSaved();
      if (mode === "draft") {
        showToast(`Orçamento nº ${saved.number} salvo.`);
        onClose();
      } else {
        if (await exportQuote(saved, mode)) setExported(true);
      }
    } catch {
      /* onError already toasted */
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-xl font-extrabold">
          {quote ? `Orçamento nº ${quote.number}` : "Novo orçamento"}
        </h2>
        <button type="button" onClick={onClose} className={secondaryBtn} aria-label="Voltar sem salvar">
          <X size={18} /> Voltar
        </button>
      </div>

      <section className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h3 className="font-display font-extrabold">Dados do cliente</h3>
        <Field label="Nome do cliente *">
          <input
            {...FIELDS.saveQuote.clientName}
            aria-label="Nome do cliente"
            className={inputClass}
            placeholder="Ex.: Maria Silva"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Telefone / WhatsApp do cliente">
            <input
              {...FIELDS.saveQuote.clientPhone}
              aria-label="Telefone do cliente"
              className={inputClass}
              placeholder="(18) 99999-9999"
              inputMode="tel"
              value={clientPhone}
              onChange={(e) => setClientPhone(e.target.value)}
            />
          </Field>
          <Field label="Validade do orçamento (dias)">
            <input
              {...FIELDS.saveQuote.validityDays}
              aria-label="Validade do orçamento em dias"
              className={inputClass}
              inputMode="numeric"
              value={validityDays}
              onChange={(e) => setValidityDays(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Endereço do cliente">
          <input
            {...FIELDS.saveQuote.clientAddress}
            aria-label="Endereço do cliente"
            className={inputClass}
            placeholder="Rua, número, bairro, cidade"
            value={clientAddress}
            onChange={(e) => setClientAddress(e.target.value)}
          />
        </Field>
      </section>

      <section className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h3 className="font-display font-extrabold">Serviços e valores</h3>
        <Field label="Categoria / profissão">
          <div className="flex flex-wrap gap-2">
            {PROFESSIONS.map((entry) => {
              const Icon = PROFESSION_ICONS[entry.id];
              const active = profession === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  aria-label={`Categoria ${entry.label}`}
                  aria-pressed={active}
                  onClick={() => setProfession(entry.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold ${
                    active
                      ? "bg-[var(--accent)] text-white"
                      : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
                  }`}
                >
                  <Icon size={16} /> {entry.label}
                </button>
              );
            })}
          </div>
        </Field>

        <div>
          <p className="mb-2 text-sm font-semibold">
            Toque para adicionar serviços de {professionLabel(profession).toLowerCase()}:
          </p>
          <div className="flex flex-wrap gap-2">
            {professionServices(profession).map((service) => (
              <button
                key={service.name}
                type="button"
                onClick={() => addService(service.name, service.unit)}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm font-medium text-[var(--accent-strong)]"
                aria-label={`Adicionar serviço ${service.name}`}
              >
                <Plus size={14} /> {service.name}
              </button>
            ))}
          </div>
        </div>

        {items.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-[var(--border)] p-4 text-center text-sm text-[var(--dim)]">
            Nenhum serviço adicionado ainda. Toque em um serviço acima ou
            adicione um personalizado.
          </p>
        ) : (
          <ul className="space-y-3">
            {items.map((item, index) => {
              const lineTotal = Math.round(
                (Number.parseFloat(item.qty.replace(",", ".")) || 0) *
                  parseMoneyToCents(item.priceText),
              );
              return (
                <li
                  key={index}
                  className="rounded-2xl bg-[var(--surface-alt)] p-3.5"
                >
                  <div className="flex items-center gap-2">
                    <input
                      aria-label={`Nome do serviço ${index + 1}`}
                      className={`${inputClass} flex-1 font-semibold`}
                      placeholder="Nome do serviço"
                      value={item.name}
                      onChange={(e) => updateItem(index, { name: e.target.value })}
                    />
                    <button
                      type="button"
                      aria-label={`Remover serviço ${item.name || index + 1}`}
                      onClick={() =>
                        setItems((prev) => prev.filter((_, i) => i !== index))
                      }
                      className="shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-[var(--red)]"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                  <div className="mt-2.5 grid grid-cols-[1fr_auto_1.2fr] items-end gap-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">
                        Quantidade
                      </span>
                      <input
                        aria-label={`Quantidade do serviço ${index + 1}`}
                        className={inputClass}
                        inputMode="decimal"
                        value={item.qty}
                        onChange={(e) => updateItem(index, { qty: e.target.value })}
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">
                        Unidade
                      </span>
                      <select
                        aria-label={`Unidade do serviço ${index + 1}`}
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-2.5 text-base"
                        value={item.unit}
                        onChange={(e) => updateItem(index, { unit: e.target.value })}
                      >
                        {UNITS.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))}
                        {!UNITS.includes(item.unit as (typeof UNITS)[number]) && (
                          <option value={item.unit}>{item.unit}</option>
                        )}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold text-[var(--dim)]">
                        Valor unitário (R$)
                      </span>
                      <input
                        aria-label={`Valor unitário do serviço ${index + 1} em reais`}
                        className={inputClass}
                        inputMode="decimal"
                        placeholder="0,00"
                        value={item.priceText}
                        onChange={(e) => updateItem(index, { priceText: e.target.value })}
                      />
                    </label>
                  </div>
                  <p className="mt-2 text-right text-sm font-bold">
                    Total do item: {formatBRL(lineTotal)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}

        <button
          type="button"
          onClick={() =>
            setItems((prev) => [...prev, { name: "", qty: "1", unit: "un", priceText: "" }])
          }
          className={`${secondaryBtn} w-full`}
        >
          <Plus size={18} /> Adicionar serviço personalizado
        </button>

        <div className="space-y-1.5 border-t border-[var(--border)] pt-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-[var(--dim)]">Subtotal</span>
            <span className="font-semibold">{formatBRL(subtotal)}</span>
          </div>
          <div className="flex items-center justify-between gap-3 text-sm">
            <label htmlFor="discount" className="text-[var(--dim)]">
              Desconto (R$)
            </label>
            <input
              id="discount"
              aria-label="Desconto em reais"
              className="w-32 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-right text-base"
              inputMode="decimal"
              placeholder="0,00"
              value={discountText}
              onChange={(e) => setDiscountText(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="font-display text-lg font-extrabold">Total</span>
            <span className="font-display text-2xl font-extrabold text-[var(--accent)]">
              {formatBRL(total)}
            </span>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <Field label="Forma de pagamento">
          <input
            {...FIELDS.saveQuote.paymentTerms}
            aria-label="Forma de pagamento"
            className={inputClass}
            placeholder="Ex.: 50% de entrada e 50% na conclusão"
            value={paymentTerms}
            onChange={(e) => setPaymentTerms(e.target.value)}
          />
        </Field>
        <Field label="Observações">
          <textarea
            {...FIELDS.saveQuote.notes}
            aria-label="Observações do orçamento"
            className={`${inputClass} min-h-24`}
            placeholder="Ex.: material por conta do cliente; garantia de 90 dias…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
      </section>

      <div className="space-y-2.5 pb-4">
        <button
          type="button"
          disabled={busy}
          onClick={() => handleSave("whatsapp")}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--green)] px-5 py-4 font-display text-base font-extrabold text-white disabled:opacity-50"
        >
          <MessageCircle size={22} />
          {busy ? "Gerando PDF…" : "Gerar PDF e enviar no WhatsApp"}
        </button>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSave("download")}
            className={`${primaryBtn} py-3.5`}
          >
            <FileDown size={20} /> Baixar PDF
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSave("draft")}
            className={`${secondaryBtn} py-3.5`}
          >
            Salvar rascunho
          </button>
        </div>
        <p className="text-center text-xs text-[var(--dim)]">
          {exported
            ? "Este orçamento já teve o PDF gerado: baixar de novo não gasta sua cota."
            : provider.quota.remaining === null
              ? "Plano ilimitado: gere quantos PDFs precisar."
              : `Você tem ${provider.quota.remaining} PDF(s) na cota atual. Gerar o PDF deste orçamento usa 1.`}
        </p>
      </div>
    </div>
  );
}

/* ---------------- Plans tab ---------------- */

function PlansTab({
  token,
  provider,
  myRequests,
  showToast,
  invalidate,
}: {
  token: string;
  provider: Provider;
  myRequests: State["myRequests"];
  showToast: (message: string) => void;
  invalidate: () => Promise<unknown>;
}) {
  const [selected, setSelected] = useState<"essencial" | "ilimitado">("essencial");
  const { quota } = provider;

  const request = useMutation({
    mutationFn: (plan: "essencial" | "ilimitado") => api.requestPlan({ token, plan }),
    onSuccess: async () => {
      await invalidate();
      showToast(
        "Solicitação registrada! Envie o comprovante do Pix no WhatsApp para ativarmos seu plano.",
      );
    },
    onError: (error) => showToast(error.message),
  });

  const copyPix = async () => {
    try {
      await navigator.clipboard.writeText(PIX_KEY);
      showToast("Chave Pix copiada.");
    } catch {
      showToast(`Chave Pix: ${PIX_KEY}`);
    }
  };

  const planName = selected === "essencial" ? "Essencial (30 orçamentos)" : "Ilimitado";
  const planPrice = selected === "essencial" ? "R$ 19,90" : "R$ 49,90";
  const receiptMessage =
    `Olá! Sou ${provider.businessName || provider.name} (${professionLabel(provider.profession)}), ` +
    `telefone ${formatPhone(provider.phone)}. Acabei de pagar o plano ${planName} ` +
    `(${planPrice}/mês) do Contato Certo SP via Pix. Segue o comprovante para ativação.`;
  const pendingRequest = myRequests.find((r) => r.status === "pending");

  const plans = [
    {
      id: "free" as const,
      name: "Grátis",
      price: "R$ 0",
      detail: "8 orçamentos em PDF para conhecer o aplicativo",
      active: quota.plan === "free",
    },
    {
      id: "essencial" as const,
      name: "Essencial",
      price: "R$ 19,90/mês",
      detail: "30 orçamentos em PDF por mês",
      active: quota.plan === "essencial",
    },
    {
      id: "ilimitado" as const,
      name: "Ilimitado",
      price: "R$ 49,90/mês",
      detail: "Orçamentos em PDF sem limite",
      active: quota.plan === "ilimitado",
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-extrabold">Planos</h2>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Seu plano atual: <strong>{PLAN_LABELS[quota.plan]}</strong>
          {quota.remaining !== null
            ? ` — ${quota.remaining} PDF(s) restantes`
            : " — PDFs ilimitados"}
          {quota.planExpiresAt
            ? `, válido até ${new Date(quota.planExpiresAt).toLocaleDateString("pt-BR")}`
            : ""}
          .
        </p>
      </div>

      <div className="space-y-3">
        {plans.map((plan) => {
          const selectable = plan.id !== "free";
          const isSelected = selectable && selected === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              disabled={!selectable}
              aria-pressed={isSelected}
              aria-label={`Plano ${plan.name}: ${plan.detail}, ${plan.price}`}
              onClick={() => selectable && setSelected(plan.id)}
              className={`w-full rounded-3xl border-2 p-5 text-left transition ${
                isSelected
                  ? "border-[var(--orange)] bg-[var(--orange-soft)]"
                  : "border-[var(--border)] bg-[var(--surface)]"
              } ${!selectable ? "opacity-80" : ""}`}
            >
              <span className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 font-display text-lg font-extrabold">
                  {plan.id === "ilimitado" ? (
                    <InfinityIcon size={22} className="text-[var(--orange)]" />
                  ) : (
                    <Crown size={22} className="text-[var(--orange)]" />
                  )}
                  {plan.name}
                  {plan.active && (
                    <span className="rounded-full bg-[var(--green-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--green)]">
                      Plano atual
                    </span>
                  )}
                </span>
                <span className="font-display text-lg font-extrabold">{plan.price}</span>
              </span>
              <span className="mt-1 block text-sm text-[var(--dim)]">{plan.detail}</span>
              {isSelected && (
                <span className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-[var(--orange)]">
                  <Check size={16} /> Selecionado para pagamento
                </span>
              )}
            </button>
          );
        })}
      </div>

      <section className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h3 className="font-display text-lg font-extrabold">
          Pagar o plano {planName} — {planPrice}/mês
        </h3>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--dim)]">
          <li>Copie a chave Pix abaixo e pague {planPrice} no aplicativo do seu banco.</li>
          <li>Toque em “Enviar comprovante no WhatsApp” e anexe o comprovante.</li>
          <li>Toque em “Já paguei” para registrar a solicitação. Ativamos seu plano após conferir o pagamento.</li>
        </ol>

        <div className="flex items-center gap-2 rounded-2xl bg-[var(--surface-alt)] p-3.5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[var(--dim)]">Chave Pix (e-mail)</p>
            <p className="break-all font-display text-sm font-bold">{PIX_KEY}</p>
          </div>
          <button type="button" onClick={copyPix} className={primaryBtn} aria-label="Copiar chave Pix">
            <Copy size={18} /> Copiar
          </button>
        </div>

        <a
          href={whatsappLink(SUPPORT_WHATSAPP, receiptMessage)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--green)] px-5 py-4 font-display text-base font-extrabold text-white"
          aria-label="Enviar comprovante do Pix pelo WhatsApp"
        >
          <MessageCircle size={22} /> Enviar comprovante no WhatsApp
        </a>
        <button
          type="button"
          disabled={request.isPending}
          onClick={() => request.mutate(selected)}
          className={`${secondaryBtn} w-full py-3.5`}
        >
          {request.isPending ? "Registrando…" : `Já paguei — solicitar ativação do ${planName}`}
        </button>

        {pendingRequest && (
          <p className="flex items-start gap-2 rounded-2xl bg-[var(--orange-soft)] p-3.5 text-sm font-semibold text-[var(--orange)]">
            <span className="mt-1 h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[var(--orange)]" aria-hidden="true" />
            <span>
              Solicitação do plano {pendingRequest.plan === "essencial" ? "Essencial" : "Ilimitado"}{" "}
              aguardando confirmação do pagamento. A verificação é automática:
              assim que o comprovante for conferido, seu plano libera aqui na
              hora — pode deixar o aplicativo aberto, sem precisar sair e entrar.
            </span>
          </p>
        )}
      </section>
    </div>
  );
}

/* ---------------- Profile tab ---------------- */

function ProfileTab({
  token,
  provider,
  showToast,
  invalidate,
  onLogout,
}: {
  token: string;
  provider: Provider;
  showToast: (message: string) => void;
  invalidate: () => Promise<unknown>;
  onLogout: () => void;
}) {
  const [form, setForm] = useState({
    name: provider.name,
    businessName: provider.businessName ?? "",
    profession: provider.profession,
    phone: formatPhone(provider.phone),
    cnpj: provider.cnpj ?? "",
    address: provider.address ?? "",
    city: provider.city ?? "",
  });
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));
  const fileRef = useRef<HTMLInputElement>(null);

  const save = useMutation({
    mutationFn: () =>
      api.updateProfile({
        token,
        name: form.name.trim(),
        businessName: form.businessName.trim() || undefined,
        profession: form.profession,
        phone: form.phone.trim(),
        cnpj: form.cnpj.trim() || undefined,
        address: form.address.trim() || undefined,
        city: form.city.trim() || undefined,
      }),
    onSuccess: async () => {
      await invalidate();
      showToast("Perfil salvo. Os próximos PDFs já saem com os dados novos.");
    },
    onError: (error) => showToast(error.message),
  });

  const uploadLogo = useMutation({
    mutationFn: async (file: File) => {
      const { dataBase64, mimeType } = await fileToBase64(file);
      return api.uploadLogo({ token, dataBase64, mimeType });
    },
    onSuccess: async () => {
      await invalidate();
      showToast("Logomarca atualizada.");
    },
    onError: (error) => showToast(error.message),
  });

  const removeLogo = useMutation({
    mutationFn: () => api.removeLogo({ token }),
    onSuccess: async () => {
      await invalidate();
      showToast("Logomarca removida.");
    },
    onError: (error) => showToast(error.message),
  });

  const logout = useMutation({
    mutationFn: () => api.logout({ token }),
    onSuccess: () => onLogout(),
    onError: () => onLogout(),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (form.name.trim().length < 2) {
      showToast("Informe seu nome.");
      return;
    }
    save.mutate();
  };

  return (
    <div className="space-y-5">
      <h2 className="font-display text-xl font-extrabold">Meu perfil</h2>

      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h3 className="font-display font-extrabold">Logomarca</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Aparece no topo do PDF do orçamento. Sem logomarca, usamos o pin do
          Contato Certo SP.
        </p>
        <div className="mt-4 flex items-center gap-4">
          {provider.logoUrl ? (
            <img
              src={provider.logoUrl}
              alt="Sua logomarca atual"
              className="h-20 w-20 rounded-2xl border border-[var(--border)] object-cover"
            />
          ) : (
            <Logo size={80} />
          )}
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={uploadLogo.isPending}
              onClick={() => fileRef.current?.click()}
              className={primaryBtn}
            >
              <Upload size={18} />
              {uploadLogo.isPending ? "Enviando…" : "Enviar logomarca"}
            </button>
            {provider.logoUrl && (
              <button
                type="button"
                disabled={removeLogo.isPending}
                onClick={() => removeLogo.mutate()}
                className={secondaryBtn}
              >
                Remover
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="Arquivo da logomarca"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) uploadLogo.mutate(file);
              e.target.value = "";
            }}
          />
        </div>
      </section>

      <form
        onSubmit={submit}
        className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <h3 className="font-display font-extrabold">Dados do prestador</h3>
        <Field label="Seu nome *">
          <input
            {...FIELDS.updateProfile.name}
            aria-label="Seu nome"
            className={inputClass}
            value={form.name}
            onChange={(e) => set("name")(e.target.value)}
            autoComplete="name"
          />
        </Field>
        <Field label="Nome da empresa (opcional)">
          <input
            {...FIELDS.updateProfile.businessName}
            aria-label="Nome da empresa"
            className={inputClass}
            value={form.businessName}
            onChange={(e) => set("businessName")(e.target.value)}
          />
        </Field>
        <Field label="Profissão">
          <select
            aria-label="Sua profissão"
            className={inputClass}
            value={form.profession}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, profession: e.target.value as ProfessionId }))
            }
          >
            {PROFESSIONS.map((profession) => (
              <option key={profession.id} value={profession.id}>
                {profession.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Telefone / WhatsApp *">
            <input
              {...FIELDS.updateProfile.phone}
              aria-label="Telefone ou WhatsApp com DDD"
              className={inputClass}
              inputMode="tel"
              value={form.phone}
              onChange={(e) => set("phone")(e.target.value)}
            />
          </Field>
          <Field label="CNPJ (opcional)">
            <input
              {...FIELDS.updateProfile.cnpj}
              aria-label="CNPJ opcional"
              className={inputClass}
              inputMode="numeric"
              value={form.cnpj}
              onChange={(e) => set("cnpj")(e.target.value)}
            />
          </Field>
        </div>
        <Field label="Endereço">
          <input
            {...FIELDS.updateProfile.address}
            aria-label="Endereço"
            className={inputClass}
            placeholder="Rua, número, bairro"
            value={form.address}
            onChange={(e) => set("address")(e.target.value)}
          />
        </Field>
        <Field label="Cidade / UF">
          <input
            {...FIELDS.updateProfile.city}
            aria-label="Cidade e UF"
            className={inputClass}
            placeholder="Ex.: Assis/SP"
            value={form.city}
            onChange={(e) => set("city")(e.target.value)}
          />
        </Field>
        <button type="submit" disabled={save.isPending} className={`${primaryBtn} w-full py-3.5`}>
          {save.isPending ? "Salvando…" : "Salvar perfil"}
        </button>
      </form>

      <button
        type="button"
        disabled={logout.isPending}
        onClick={() => logout.mutate()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-3.5 font-display font-bold text-[var(--red)]"
      >
        <LogOut size={19} /> Sair da conta
      </button>
    </div>
  );
}
