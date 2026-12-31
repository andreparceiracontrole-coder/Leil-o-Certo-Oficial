import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Camera,
  CheckCircle2,
  Clock3,
  Copy,
  Download,
  Flame,
  Gamepad2,
  Gavel,
  Headphones,
  House,
  Laptop,
  LayoutGrid,
  LogOut,
  Mail,
  MessageCircle,
  Pause,
  Percent,
  FileText,
  Store,
  Pencil,
  Phone,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  Speaker,
  Tablet,
  Timer,
  Trash2,
  Trophy,
  Tv,
  UserRound,
  Users,
  Watch,
  X,
  type LucideIcon,
} from "lucide-react";
import { SafeAreaTopScrim, fileToBase64 } from "./platform";
import { api, type ApiResponse } from "./api";
import logoUrl from "./assets/logo.webp";

const SUPPORT_PHONE_DISPLAY = "(18) 99120-8216";
const SUPPORT_WHATS = "5518991208216";
const SUPPORT_EMAIL = "contatocerto.prestadores@gmail.com";
const PIX_KEY = "contatocerto.prestadores@gmail.com";

type State = ApiResponse<typeof api, "getState">;
type Product = State["products"][number];
type Me = NonNullable<State["me"]>;

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Todos: LayoutGrid,
  Celulares: Smartphone,
  "TVs e Vídeo": Tv,
  Informática: Laptop,
  Áudio: Headphones,
  Games: Gamepad2,
  "Casa Inteligente": House,
};

const PRODUCT_ICONS: Record<string, LucideIcon> = {
  smartphone: Smartphone,
  tv: Tv,
  laptop: Laptop,
  headphones: Headphones,
  watch: Watch,
  gamepad: Gamepad2,
  speaker: Speaker,
  tablet: Tablet,
  camera: Camera,
};

const TILE_GRADIENTS: Record<string, string> = {
  Celulares: "from-blue-500 to-indigo-600",
  "TVs e Vídeo": "from-violet-500 to-purple-700",
  Informática: "from-sky-500 to-blue-700",
  Áudio: "from-orange-400 to-rose-500",
  Games: "from-emerald-500 to-teal-700",
  "Casa Inteligente": "from-amber-400 to-orange-600",
};

const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const COMMISSION_RATE = 0.09;
function splitCommission(grossCents: number) {
  const commissionCents = Math.round(grossCents * COMMISSION_RATE);
  return { commissionCents, sellerNetCents: grossCents - commissionCents };
}

function countdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function ago(ts: number, now: number): string {
  const diff = Math.max(0, Math.floor((now - ts) / 1000));
  if (diff < 5) return "agora mesmo";
  if (diff < 60) return `há ${diff}s`;
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  return new Date(ts).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

const whatsLink = (phoneDigits: string, text: string) =>
  `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`;

export function App() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string>(() => localStorage.getItem("lc_token") ?? "");
  const [adminToken, setAdminToken] = useState<string>(() => localStorage.getItem("lc_admin") ?? "");
  const [view, setView] = useState<"home" | "admin">("home");
  const [category, setCategory] = useState("Todos");
  const [search, setSearch] = useState("");
  const [authOpen, setAuthOpen] = useState<null | "login" | "register">(null);
  const [adminLoginOpen, setAdminLoginOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [sellOpen, setSellOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [tick, setTick] = useState(() => Date.now());
  const offsetRef = useRef(0);
  const logoTaps = useRef<number[]>([]);
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = (msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 4500);
  };

  useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const state = useQuery({
    queryKey: ["state", token],
    queryFn: () => api.getState(token ? { token } : {}),
    refetchInterval: 2000,
    retry: 1,
  });

  useEffect(() => {
    if (state.data) offsetRef.current = state.data.serverNow - Date.now();
  }, [state.data]);

  const serverNow = tick + offsetRef.current;
  const me: Me | null = state.data?.me ?? null;
  const products = state.data?.products ?? [];
  const myProducts = state.data?.myProducts ?? [];
  const categories = ["Todos", ...(state.data?.categories ?? [])];
  const filtered = products.filter(
    (p) =>
      (category === "Todos" || p.category === category) &&
      p.title.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const activeCount = products.filter((p) => p.status === "active").length;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["state"] });
    void queryClient.invalidateQueries({ queryKey: ["admin"] });
  };

  const bid = useMutation({
    mutationFn: (productId: number) => api.placeBid({ token, productId }),
    onSuccess: (res) => {
      showToast(`Lance registrado! Você está vencendo "${res.product.title}" por ${brl(res.product.currentPriceCents)}.`);
      invalidate();
    },
    onError: (e) => showToast(e instanceof Error ? e.message : "Não foi possível dar o lance."),
  });

  const logout = useMutation({
    mutationFn: () => api.logout({ token }),
    onSettled: () => {
      localStorage.removeItem("lc_token");
      setToken("");
      showToast("Você saiu da sua conta.");
      invalidate();
    },
  });

  const onLogoTap = () => {
    const now = Date.now();
    logoTaps.current = [...logoTaps.current.filter((t) => now - t < 3000), now];
    if (logoTaps.current.length >= 5) {
      logoTaps.current = [];
      if (adminToken) setView("admin");
      else setAdminLoginOpen(true);
    }
  };

  const onBid = (p: Product) => {
    if (me && p.sellerUserId === me.id) {
      showToast("Este produto é seu — você não pode dar lance nele.");
      return;
    }
    if (!me) {
      setAuthOpen("register");
      showToast("Cadastre-se ou entre para dar seu lance.");
      return;
    }
    bid.mutate(p.id);
  };

  if (view === "admin" && adminToken) {
    return (
      <AdminPanel
        token={adminToken}
        serverNow={serverNow}
        onExit={() => setView("home")}
        onLogout={() => {
          localStorage.removeItem("lc_admin");
          setAdminToken("");
          setView("home");
        }}
        showToast={showToast}
        toast={toast}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="#ffffff" />

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-white/95 pt-safe backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
          <button
            type="button"
            onClick={onLogoTap}
            aria-label="Leilão Certo Oficial"
            className="shrink-0 rounded-xl focus:outline-none"
          >
            <img src={logoUrl} alt="Leilão Certo Oficial" className="h-11 w-auto sm:h-14" />
          </button>
          <div className="ml-auto flex items-center gap-2">
            <a
              href={`tel:+${SUPPORT_WHATS}`}
              aria-label={`Ligar para o suporte ${SUPPORT_PHONE_DISPLAY}`}
              className="hidden items-center gap-1.5 rounded-full bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-800 md:flex"
            >
              <Phone className="h-4 w-4" /> {SUPPORT_PHONE_DISPLAY}
            </a>
            {me ? (
              <>
                <span className="flex max-w-[9rem] items-center gap-1.5 truncate rounded-full bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
                  <UserRound className="h-4 w-4 shrink-0" />
                  <span className="truncate">{me.username}</span>
                </span>
                <button
                  type="button"
                  onClick={() => logout.mutate()}
                  aria-label="Sair da conta"
                  className="flex items-center gap-1 rounded-full bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700"
                >
                  <LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Sair</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setAuthOpen("login")}
                  className="rounded-full bg-blue-50 px-4 py-2 text-sm font-bold text-blue-800"
                >
                  Entrar
                </button>
                <button
                  type="button"
                  onClick={() => setAuthOpen("register")}
                  className="rounded-full bg-[var(--bid)] px-4 py-2 text-sm font-bold text-white shadow-sm"
                >
                  Cadastrar
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 pb-28 sm:px-4">
        {/* Hero */}
        <section className="mt-3 overflow-hidden rounded-3xl bg-gradient-to-br from-blue-700 via-blue-600 to-indigo-700 px-5 py-6 text-white shadow-lg sm:px-8 sm:py-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wide">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-300" />
              </span>
              Leilão ao vivo
            </span>
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
              {activeCount} {activeCount === 1 ? "produto" : "produtos"} em disputa agora
            </span>
          </div>
          <h1 className="font-display mt-3 text-3xl font-extrabold leading-tight sm:text-4xl">
            Eletrônicos a partir de <span className="text-amber-300">R$ 1,00</span>
          </h1>
          <p className="mt-2 max-w-xl text-sm text-blue-100 sm:text-base">
            Cada lance sobe só R$ 1,00 e o relógio volta para 10 minutos. Quem der o último lance
            quando o tempo zerar, arremata!
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold sm:text-sm">
            <span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-blue-800">
              <Gavel className="h-4 w-4 text-[var(--bid)]" /> Lance de +R$ 1,00
            </span>
            <span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-blue-800">
              <Timer className="h-4 w-4 text-[var(--bid)]" /> Relógio volta a 10:00
            </span>
            <span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-blue-800">
              <QrCode className="h-4 w-4 text-[var(--pix)]" /> Pagamento via Pix em 20 min
            </span>
          </div>
        </section>

        {/* Sell banner */}
        <section className="mt-4 flex flex-col items-start gap-3 rounded-3xl bg-gradient-to-br from-emerald-600 to-teal-700 px-5 py-5 text-white shadow-lg sm:flex-row sm:flex-wrap sm:items-center">
          <Store className="h-10 w-10 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-extrabold leading-snug sm:text-xl">
              Tem um eletrônico parado? Leiloe aqui!
            </h2>
            <p className="mt-0.5 text-sm text-emerald-50">
              Cadastre seu produto e ele entra no leilão a partir de R$ 1,00. Você só paga{" "}
              <strong>9% de comissão</strong> quando ele for arrematado — e recebe{" "}
              <strong>91% do valor</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!me) {
                setAuthOpen("register");
                showToast("Cadastre-se ou entre para cadastrar seu produto.");
              } else {
                setSellOpen(true);
              }
            }}
            className="font-display w-full shrink-0 rounded-full bg-white px-5 py-3 font-extrabold text-emerald-800 shadow sm:w-auto"
          >
            Cadastrar meu produto
          </button>
        </section>

        {/* My products */}
        {me && myProducts.length > 0 && (
          <section className="mt-4 rounded-3xl bg-white p-5 shadow-sm" aria-label="Meus produtos">
            <h2 className="font-display flex items-center gap-2 text-lg font-extrabold">
              <Store className="h-5 w-5 text-emerald-600" /> Meus produtos ({myProducts.length})
            </h2>
            <ul className="mt-3 space-y-3">
              {myProducts.map((p) => {
                const gross =
                  p.status === "awaiting_payment" || p.status === "sold"
                    ? (p.finalPriceCents ?? p.currentPriceCents)
                    : null;
                const split = gross != null ? splitCommission(gross) : null;
                const label =
                  p.status === "pending"
                    ? "Aguardando aprovação do ADM"
                    : p.status === "active"
                      ? p.leaderUsername
                        ? `Em leilão · líder ${p.leaderUsername}`
                        : "Em leilão · aguardando 1º lance"
                      : p.status === "awaiting_payment"
                        ? `Arrematado por ${p.winnerUsername} · aguardando pagamento`
                        : p.status === "sold"
                          ? `Vendido para ${p.winnerUsername}`
                          : "Pausado";
                return (
                  <li key={p.id} className="rounded-2xl ring-1 ring-[var(--border)]">
                    <div className="flex flex-wrap items-center gap-3 p-3.5">
                      {p.imageUrl ? (
                        <img src={p.imageUrl} alt="" className="h-14 w-14 rounded-xl object-cover" />
                      ) : (
                        <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-emerald-50">
                          {(() => {
                            const Icon = PRODUCT_ICONS[p.icon] ?? Smartphone;
                            return <Icon className="h-7 w-7 text-emerald-700" />;
                          })()}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-display truncate font-extrabold">{p.title}</p>
                        <p className="text-sm text-[var(--dim)]">{label}</p>
                        <p className="text-sm">
                          Valor atual:{" "}
                          <strong className="text-blue-800">
                            {brl(gross ?? p.currentPriceCents)}
                          </strong>{" "}
                          · {p.bidCount} lances
                        </p>
                      </div>
                    </div>
                    {split && gross != null && (
                      <div className="px-3.5 pb-3.5">
                        <CommissionSplit grossCents={gross} />
                        <p className="mt-1.5 text-xs text-[var(--dim)]">
                          {p.status === "sold"
                            ? "Pagamento confirmado. Envie o produto ao arrematador conforme as condições que você cadastrou."
                            : "Assim que o pagamento for confirmado, prepare o envio ao arrematador."}
                        </p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Categories + search */}
        <nav aria-label="Categorias de produtos" className="mt-4 flex flex-wrap gap-2">
          {categories.map((c) => {
            const Icon = CATEGORY_ICONS[c] ?? LayoutGrid;
            const selected = category === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                aria-pressed={selected}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-bold shadow-sm transition ${
                  selected ? "bg-blue-700 text-white" : "bg-white text-slate-700"
                }`}
              >
                <Icon className="h-4 w-4" /> {c}
              </button>
            );
          })}
        </nav>
        <label className="mt-3 flex items-center gap-2 rounded-2xl bg-white px-4 py-1 shadow-sm">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar eletrônico… ex.: TV, celular, fone"
            aria-label="Buscar produto"
            className="w-full bg-transparent py-2.5 text-base outline-none placeholder:text-slate-400"
          />
          {search && (
            <button type="button" onClick={() => setSearch("")} aria-label="Limpar busca" className="p-1">
              <X className="h-5 w-5 text-slate-400" />
            </button>
          )}
        </label>

        {/* Products */}
        {state.isPending ? (
          <p className="py-16 text-center font-semibold text-[var(--dim)]">Carregando os leilões…</p>
        ) : state.isError ? (
          <div className="mx-auto mt-6 max-w-lg rounded-3xl bg-white px-6 py-10 text-center shadow-sm ring-1 ring-red-100" role="alert">
            <p className="font-display text-lg font-extrabold text-[var(--danger)]">
              Não foi possível carregar os leilões agora.
            </p>
            <p className="mt-2 text-sm text-[var(--dim)]">
              {state.error instanceof Error
                ? state.error.message
                : "Confira sua conexão e tente novamente em instantes."}
            </p>
            <button
              type="button"
              onClick={() => void state.refetch()}
              className="mt-4 rounded-full bg-blue-700 px-6 py-3 font-bold text-white"
            >
              Tentar novamente
            </button>
            <p className="mt-4 text-xs text-[var(--dim)]">
              Se continuar, fale com o suporte: {SUPPORT_PHONE_DISPLAY} · {SUPPORT_EMAIL}
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-6 rounded-3xl bg-white px-6 py-14 text-center shadow-sm">
            <Gavel className="mx-auto h-10 w-10 text-blue-300" />
            <p className="font-display mt-3 text-lg font-bold">Nenhum produto aqui no momento</p>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {search || category !== "Todos"
                ? "Tente outra categoria ou limpe a busca."
                : "Novos eletrônicos entram em leilão em breve. Fique de olho!"}
            </p>
          </div>
        ) : (
          <section aria-label="Produtos em leilão" className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                serverNow={serverNow}
                me={me}
                bidding={bid.isPending && bid.variables === p.id}
                onBid={() => onBid(p)}
                showToast={showToast}
              />
            ))}
          </section>
        )}

        {/* Recent bids + how it works */}
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <section className="rounded-3xl bg-white p-5 shadow-sm" aria-label="Lances recentes">
            <h2 className="font-display flex items-center gap-2 text-lg font-extrabold">
              <Flame className="h-5 w-5 text-[var(--bid)]" /> Lances recentes
            </h2>
            {(state.data?.recentBids.length ?? 0) === 0 ? (
              <p className="mt-3 text-sm text-[var(--dim)]">
                Ainda não houve lances. Seja o primeiro a arrematar por poucos reais!
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {state.data?.recentBids.slice(0, 8).map((b) => (
                  <li key={b.id} className="flex items-center gap-2 py-2 text-sm">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 font-bold text-blue-700">
                      {b.username.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      <strong>{b.username}</strong> deu lance em <strong>{b.productTitle}</strong>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="font-display block font-extrabold text-blue-800">{brl(b.amountCents)}</span>
                      <span className="text-xs text-[var(--dim)]">{ago(b.createdAt, serverNow)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-3xl bg-white p-5 shadow-sm" aria-label="Como funciona">
            <h2 className="font-display flex items-center gap-2 text-lg font-extrabold">
              <ShieldCheck className="h-5 w-5 text-[var(--pix)]" /> Como funciona
            </h2>
            <ol className="mt-3 space-y-3 text-sm">
              <li className="flex gap-3">
                <Step n={1} />
                <p><strong>Cadastre-se grátis</strong> com nome, e-mail, telefone, usuário e senha.</p>
              </li>
              <li className="flex gap-3">
                <Step n={2} />
                <p>
                  <strong>Toque em DAR LANCE:</strong> o preço sobe R$ 1,00, você vira o líder e o
                  relógio volta para 10:00 para todo mundo, em tempo real.
                </p>
              </li>
              <li className="flex gap-3">
                <Step n={3} />
                <p>
                  <strong>Zerou o relógio, você arrematou!</strong> Pague via Pix em até 20 minutos e
                  envie o comprovante no WhatsApp {SUPPORT_PHONE_DISPLAY}. Se não pagar, o produto
                  volta ao leilão por R$ 1,00.
                </p>
              </li>
              <li className="flex gap-3">
                <Step n={4} />
                <p>
                  <strong>Quer vender?</strong> Cadastre seu eletrônico, aceite as condições e,
                  quando ele for arrematado, o site fica com <strong>9% de comissão</strong> e
                  você recebe <strong>91%</strong>. O envio e as condições do produto são
                  responsabilidade do vendedor — veja os{" "}
                  <button
                    type="button"
                    onClick={() => setTermsOpen(true)}
                    className="font-bold text-blue-700 underline"
                  >
                    Termos de Uso
                  </button>
                  .
                </p>
              </li>
            </ol>
          </section>
        </div>

        {/* Support footer */}
        <footer className="mt-6 rounded-3xl bg-blue-900 px-5 py-6 text-white">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
            <img src={logoUrl} alt="Leilão Certo Oficial" className="h-12 w-auto rounded-xl bg-white p-1" />
            <div className="text-sm">
              <p className="font-display font-extrabold">Suporte</p>
              <a href={`tel:+${SUPPORT_WHATS}`} className="mt-1 flex items-center gap-1.5 text-blue-100">
                <Phone className="h-4 w-4" /> {SUPPORT_PHONE_DISPLAY}
              </a>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="mt-1 flex items-center gap-1.5 break-all text-blue-100">
                <Mail className="h-4 w-4 shrink-0" /> {SUPPORT_EMAIL}
              </a>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={whatsLink(SUPPORT_WHATS, "Olá! Preciso de ajuda com o Leilão Certo Oficial.")}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-full bg-[var(--pix)] px-4 py-2.5 text-sm font-bold text-white"
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp do suporte
              </a>
              <button
                type="button"
                onClick={() => setInstallOpen(true)}
                className="flex items-center gap-1.5 rounded-full bg-white px-4 py-2.5 text-sm font-bold text-blue-900"
              >
                <Download className="h-4 w-4" /> Baixar aplicativo
              </button>
              <button
                type="button"
                onClick={() => setTermsOpen(true)}
                className="flex items-center gap-1.5 rounded-full bg-blue-800 px-4 py-2.5 text-sm font-bold text-white ring-1 ring-blue-400"
              >
                <FileText className="h-4 w-4" /> Termos de Uso
              </button>
            </div>
          </div>
          <p className="mt-4 text-xs text-blue-200">
            Pagamento do arremate via Pix: {PIX_KEY} — envie o comprovante para o WhatsApp {SUPPORT_PHONE_DISPLAY} em até 20 minutos.
          </p>
          <p className="mt-2 text-xs text-blue-200">
            Comissão do site: 9% sobre cada produto arrematado (o vendedor recebe 91%). O
            vendedor é o único responsável pelo envio e pelas condições/defeitos do produto; o
            Leilão Certo Oficial é apenas a plataforma do leilão. Leia os Termos de Uso.
          </p>
        </footer>
      </main>

      {/* Floating install button */}
      <div className="fixed bottom-safe-offset-4 right-4 z-30">
        <button
          type="button"
          onClick={() => setInstallOpen(true)}
          aria-label="Baixar aplicativo no celular"
          className="flex items-center gap-2 rounded-full bg-blue-700 px-4 py-3 font-bold text-white shadow-xl"
        >
          <Download className="h-5 w-5" /> Baixar app
        </button>
      </div>

      {authOpen && (
        <AuthModal
          mode={authOpen}
          setMode={setAuthOpen}
          onClose={() => setAuthOpen(null)}
          onDone={(newToken, user) => {
            localStorage.setItem("lc_token", newToken);
            setToken(newToken);
            setAuthOpen(null);
            showToast(`Bem-vindo(a), ${user.username}! Agora é só dar seu lance.`);
            invalidate();
          }}
        />
      )}
      {adminLoginOpen && (
        <AdminLoginModal
          onClose={() => setAdminLoginOpen(false)}
          onDone={(newToken) => {
            localStorage.setItem("lc_admin", newToken);
            setAdminToken(newToken);
            setAdminLoginOpen(false);
            setView("admin");
          }}
        />
      )}
      {installOpen && <InstallModal onClose={() => setInstallOpen(false)} />}
      {termsOpen && <TermsModal onClose={() => setTermsOpen(false)} />}
      {sellOpen && me && (
        <SellModal
          token={token}
          onClose={() => setSellOpen(false)}
          onOpenTerms={() => setTermsOpen(true)}
          onDone={() => {
            setSellOpen(false);
            showToast("Produto enviado! Assim que o ADM aprovar, ele entra no leilão por R$ 1,00.");
            invalidate();
          }}
        />
      )}
      {toast && <Toast message={toast} />}
    </div>
  );
}

function Step({ n }: { n: number }) {
  return (
    <span className="font-display flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--bid)] font-extrabold text-white">
      {n}
    </span>
  );
}

function Toast({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-safe-offset-20 z-50 mx-auto max-w-md rounded-2xl bg-slate-900 px-4 py-3 text-center text-sm font-semibold text-white shadow-2xl"
    >
      {message}
    </div>
  );
}

function ProductCard({
  product: p,
  serverNow,
  me,
  bidding,
  onBid,
  showToast,
}: {
  product: Product;
  serverNow: number;
  me: Me | null;
  bidding: boolean;
  onBid: () => void;
  showToast: (msg: string) => void;
}) {
  const Icon = PRODUCT_ICONS[p.icon] ?? Smartphone;
  const gradient = TILE_GRADIENTS[p.category] ?? "from-blue-500 to-indigo-600";
  const isLeader = me != null && p.leaderUserId === me.id;
  const isSeller = me != null && p.sellerUserId === me.id;
  const isWinner = me != null && p.winnerUserId === me.id;
  const bidLeft = p.endsAt != null ? p.endsAt - serverNow : null;
  const payLeft = p.paymentEndsAt != null ? p.paymentEndsAt - serverNow : null;
  const urgent = p.status === "active" && bidLeft != null && bidLeft < 60_000;

  const copyPix = async () => {
    try {
      await navigator.clipboard.writeText(PIX_KEY);
      showToast("Chave Pix copiada! Pague e envie o comprovante no WhatsApp.");
    } catch {
      showToast(`Chave Pix: ${PIX_KEY}`);
    }
  };

  return (
    <article className="flex flex-col overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-[var(--border)]">
      <div className="relative">
        {p.imageUrl ? (
          <img src={p.imageUrl} alt={p.title} className="h-44 w-full object-cover" />
        ) : (
          <div className={`flex h-44 items-center justify-center bg-gradient-to-br ${gradient}`}>
            <Icon className="h-24 w-24 text-white/90" strokeWidth={1.2} aria-hidden />
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-blue-800">
          {p.category}
        </span>
        {p.status === "active" && (
          <span
            className={`absolute right-3 top-3 flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-extrabold text-white ${
              urgent ? "urgent bg-[var(--danger)]" : "bg-slate-900/85"
            }`}
            aria-label={bidLeft != null ? `Tempo restante ${countdown(bidLeft)}` : "Aguardando primeiro lance"}
          >
            <Clock3 className="h-4 w-4" />
            {bidLeft != null ? countdown(bidLeft) : "10:00"}
          </span>
        )}
        {p.status === "awaiting_payment" && (
          <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-[var(--pix)] px-2.5 py-1 text-xs font-extrabold text-white">
            <Trophy className="h-4 w-4" /> ARREMATADO
          </span>
        )}
        {p.status === "sold" && (
          <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-slate-700 px-2.5 py-1 text-xs font-extrabold text-white">
            <CheckCircle2 className="h-4 w-4" /> VENDIDO
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col px-4 pb-4 pt-3">
        <h3 className="font-display text-lg font-extrabold leading-snug">{p.title}</h3>
        {p.description && <p className="mt-1 text-sm text-[var(--dim)]">{p.description}</p>}
        <p className="mt-1.5 text-xs font-semibold text-[var(--dim)]">
          {p.sellerUsername ? (
            <>
              Vendido por <strong className="text-slate-700">@{p.sellerUsername}</strong> · envio e
              condições por conta do vendedor
            </>
          ) : (
            "Produto do Leilão Certo Oficial"
          )}
        </p>
        {p.condition && (
          <p className="mt-1 text-xs text-[var(--dim)]">
            <strong className="text-slate-600">Estado/condições:</strong> {p.condition}
          </p>
        )}
        {p.shipping && (
          <p className="mt-0.5 text-xs text-[var(--dim)]">
            <strong className="text-slate-600">Envio:</strong> {p.shipping}
          </p>
        )}

        <div className="mt-3 flex items-end justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
              {p.status === "active" ? "Valor atual" : "Valor arrematado"}
            </p>
            <p className="font-display text-3xl font-extrabold leading-none text-blue-800">
              {brl(p.status === "active" ? p.currentPriceCents : (p.finalPriceCents ?? p.currentPriceCents))}
            </p>
          </div>
          <p className="text-right text-xs font-semibold text-[var(--dim)]">
            {p.bidCount} {p.bidCount === 1 ? "lance" : "lances"}
            {p.round > 1 && <span className="block">rodada {p.round}</span>}
          </p>
        </div>

        {p.status === "active" && (
          <>
            <p className="mt-2 min-h-5 text-sm">
              {p.leaderUsername ? (
                isLeader ? (
                  <span className="font-bold text-[var(--pix)]">Você está vencendo! 🏆</span>
                ) : (
                  <>
                    Líder: <strong>{p.leaderUsername}</strong>
                  </>
                )
              ) : (
                <span className="font-semibold text-[var(--dim)]">Aguardando o primeiro lance…</span>
              )}
            </p>
            <button
              type="button"
              onClick={onBid}
              disabled={bidding || isLeader || isSeller}
              aria-label={`Dar lance em ${p.title}, mais um real`}
              className="font-display mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-orange-400 to-[var(--bid-dark)] py-3.5 text-lg font-extrabold text-white shadow-md transition active:scale-[0.98] disabled:opacity-60"
            >
              <Gavel className="h-6 w-6" />
              {bidding ? "Registrando…" : isSeller ? "SEU PRODUTO" : isLeader ? "VOCÊ ESTÁ VENCENDO" : "DAR LANCE +R$ 1,00"}
            </button>
            <p className="mt-2 text-center text-xs text-[var(--dim)]">
              Cada lance sobe R$ 1,00 e o relógio volta para 10:00.
            </p>
          </>
        )}

        {p.status === "awaiting_payment" && (
          <>
            <button
              type="button"
              disabled
              aria-label={`Leilão de ${p.title} encerrado, aguardando pagamento`}
              className="font-display mt-3 w-full rounded-2xl bg-slate-200 py-3.5 text-base font-extrabold text-slate-500"
            >
              AGUARDANDO PAGAMENTO
            </button>
            <p className="mt-2 text-center text-sm">
              Arrematado por <strong>{p.winnerUsername}</strong>
              {payLeft != null && (
                <>
                  {" "}· pagar em{" "}
                  <strong className={payLeft < 5 * 60_000 ? "text-[var(--danger)]" : "text-[var(--pix)]"}>
                    {countdown(payLeft)}
                  </strong>
                </>
              )}
            </p>
            <div className="mt-3">
              <CommissionSplit grossCents={p.finalPriceCents ?? p.currentPriceCents} />
            </div>
            {isWinner ? (
              <div className="mt-3 rounded-2xl bg-emerald-50 p-3 ring-1 ring-emerald-200">
                <p className="font-display flex items-center gap-1.5 font-extrabold text-emerald-800">
                  <Trophy className="h-5 w-5" /> Parabéns, você arrematou!
                </p>
                <p className="mt-1 text-sm text-emerald-900">
                  Pague <strong>{brl(p.finalPriceCents ?? p.currentPriceCents)}</strong> via Pix em até{" "}
                  {payLeft != null ? countdown(payLeft) : "20:00"} e envie o comprovante no WhatsApp.
                </p>
                <div className="mt-2 flex items-center gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-emerald-200">
                  <QrCode className="h-5 w-5 shrink-0 text-[var(--pix)]" />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{PIX_KEY}</span>
                  <button
                    type="button"
                    onClick={() => void copyPix()}
                    aria-label="Copiar chave Pix"
                    className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--pix)] px-3 py-1.5 text-xs font-bold text-white"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copiar
                  </button>
                </div>
                <a
                  href={whatsLink(
                    SUPPORT_WHATS,
                    `Olá! Sou ${me?.username} e arrematei "${p.title}" por ${brl(p.finalPriceCents ?? p.currentPriceCents)} no Leilão Certo Oficial. Segue meu comprovante do Pix.`,
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--pix)] py-3 font-bold text-white"
                >
                  <MessageCircle className="h-5 w-5" /> Enviar comprovante no WhatsApp
                </a>
              </div>
            ) : (
              <p className="mt-1 text-center text-xs text-[var(--dim)]">
                Se o pagamento não for feito em 20 minutos, o produto volta ao leilão por R$ 1,00.
              </p>
            )}
          </>
        )}

        {p.status === "sold" && (
          <>
            <p className="mt-3 rounded-2xl bg-slate-100 px-3 py-3 text-center text-sm font-semibold text-slate-600">
              Arrematado e pago por <strong>{p.winnerUsername}</strong>. Obrigado por participar!
            </p>
            <div className="mt-2">
              <CommissionSplit grossCents={p.finalPriceCents ?? p.currentPriceCents} />
            </div>
          </>
        )}
      </div>
    </article>
  );
}

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-safe shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-xl font-extrabold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-full bg-slate-100 p-1.5">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-white px-3.5 py-2.5 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const labelCls = "mt-3 block text-sm font-bold";

function AuthModal({
  mode,
  setMode,
  onClose,
  onDone,
}: {
  mode: "login" | "register";
  setMode: (m: "login" | "register") => void;
  onClose: () => void;
  onDone: (token: string, me: Me) => void;
}) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const submit = useMutation({
    mutationFn: async () =>
      mode === "register"
        ? await api.register({ fullName, email, phone, username, password })
        : await api.login({ username, password }),
    onSuccess: (res) => onDone(res.token, res.me),
    onError: (e) => setError(e instanceof Error ? e.message : "Algo deu errado. Tente novamente."),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    submit.mutate();
  };

  return (
    <ModalShell title={mode === "register" ? "Criar minha conta grátis" : "Entrar na minha conta"} onClose={onClose}>
      <img src={logoUrl} alt="" className="mx-auto mt-1 h-14 w-auto" />
      <div className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-slate-100 p-1" role="tablist" aria-label="Entrar ou cadastrar">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "login"}
          onClick={() => setMode("login")}
          className={`rounded-full py-2 text-sm font-bold ${mode === "login" ? "bg-white text-blue-800 shadow" : "text-slate-500"}`}
        >
          Entrar
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "register"}
          onClick={() => setMode("register")}
          className={`rounded-full py-2 text-sm font-bold ${mode === "register" ? "bg-white text-blue-800 shadow" : "text-slate-500"}`}
        >
          Cadastrar
        </button>
      </div>

      <form onSubmit={onSubmit}>
        {mode === "register" && (
          <>
            <label className={labelCls} htmlFor="auth-name">Nome completo</label>
            <input maxLength={120} minLength={3} id="auth-name" className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Seu nome completo" autoComplete="name" required />
            <label className={labelCls} htmlFor="auth-email">E-mail</label>
            <input maxLength={160} id="auth-email" type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" autoComplete="email" required />
            <label className={labelCls} htmlFor="auth-phone">Telefone / WhatsApp com DDD</label>
            <input maxLength={20} minLength={10} id="auth-phone" type="tel" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(18) 99999-9999" autoComplete="tel" required />
          </>
        )}
        <label className={labelCls} htmlFor="auth-user">Usuário</label>
        <input maxLength={30} minLength={3} pattern="[A-Za-z0-9_.]+" title="Letras, números, ponto e underline" id="auth-user" className={inputCls} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Escolha um usuário" autoComplete="username" required />
        <label className={labelCls} htmlFor="auth-pass">Senha</label>
        <input maxLength={72} minLength={6} id="auth-pass" type="password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Sua senha" autoComplete={mode === "register" ? "new-password" : "current-password"} required />
        {mode === "register" && (
          <p className="mt-2 text-xs text-[var(--dim)]">
            Usuário, telefone e e-mail são únicos: não é possível cadastrar duas contas com os mesmos dados.
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700 ring-1 ring-red-200">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={submit.isPending}
          className="font-display mt-4 w-full rounded-2xl bg-gradient-to-b from-orange-400 to-[var(--bid-dark)] py-3.5 text-lg font-extrabold text-white shadow-md disabled:opacity-60"
        >
          {submit.isPending ? "Aguarde…" : mode === "register" ? "CADASTRAR E DAR LANCE" : "ENTRAR"}
        </button>
      </form>
      <p className="mt-3 text-center text-xs text-[var(--dim)]">
        Suporte: {SUPPORT_PHONE_DISPLAY} · {SUPPORT_EMAIL}
      </p>
    </ModalShell>
  );
}

function AdminLoginModal({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (token: string) => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const submit = useMutation({
    mutationFn: () => api.adminLogin({ username, password }),
    onSuccess: (res) => onDone(res.token),
    onError: (e) => setError(e instanceof Error ? e.message : "Não foi possível entrar."),
  });
  return (
    <ModalShell title="Área do administrador" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          submit.mutate();
        }}
      >
        <label className={labelCls} htmlFor="adm-user">Usuário ADM</label>
        <input maxLength={60} id="adm-user" className={inputCls} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        <label className={labelCls} htmlFor="adm-pass">Senha ADM</label>
        <input maxLength={72} id="adm-pass" type="password" className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700 ring-1 ring-red-200">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={submit.isPending}
          className="font-display mt-4 w-full rounded-2xl bg-blue-700 py-3.5 text-lg font-extrabold text-white disabled:opacity-60"
        >
          {submit.isPending ? "Aguarde…" : "ENTRAR NO ADM"}
        </button>
      </form>
    </ModalShell>
  );
}

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

function InstallModal({ onClose }: { onClose: () => void }) {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(
    () =>
      (window as unknown as { __lcInstallPrompt?: InstallPromptEvent }).__lcInstallPrompt ?? null,
  );
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const install = async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") setInstalled(true);
  };

  return (
    <ModalShell title="Baixar o aplicativo" onClose={onClose}>
      <img src={logoUrl} alt="Leilão Certo Oficial" className="mx-auto mt-2 h-16 w-auto" />
      {installed ? (
        <p className="mt-4 rounded-2xl bg-emerald-50 px-4 py-3 text-center font-semibold text-emerald-800">
          Aplicativo instalado! Procure o ícone do Leilão Certo Oficial na tela do seu celular.
        </p>
      ) : (
        <>
          {promptEvent && (
            <button
              type="button"
              onClick={() => void install()}
              className="font-display mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-700 py-3.5 text-lg font-extrabold text-white"
            >
              <Download className="h-6 w-6" /> INSTALAR AGORA
            </button>
          )}
          <div className="mt-4 space-y-3 text-sm">
            <div className="rounded-2xl bg-blue-50 p-3.5">
              <p className="font-bold text-blue-900">📱 Android (Chrome)</p>
              <p className="mt-1 text-blue-900/80">
                Toque no menu <strong>⋮</strong> do navegador e escolha{" "}
                <strong>“Instalar aplicativo”</strong> ou <strong>“Adicionar à tela inicial”</strong>.
              </p>
            </div>
            <div className="rounded-2xl bg-blue-50 p-3.5">
              <p className="font-bold text-blue-900">🍎 iPhone (Safari)</p>
              <p className="mt-1 text-blue-900/80">
                Toque no botão <strong>Compartilhar</strong> e escolha{" "}
                <strong>“Adicionar à Tela de Início”</strong>.
              </p>
            </div>
            <p className="text-center text-xs text-[var(--dim)]">
              Depois é só abrir pelo ícone, igual a um aplicativo da loja.
            </p>
          </div>
        </>
      )}
    </ModalShell>
  );
}

const ICON_OPTIONS = [
  { value: "smartphone", label: "Celular" },
  { value: "tv", label: "TV" },
  { value: "laptop", label: "Notebook" },
  { value: "tablet", label: "Tablet" },
  { value: "headphones", label: "Fone" },
  { value: "speaker", label: "Caixa de som" },
  { value: "watch", label: "Smartwatch" },
  { value: "gamepad", label: "Console / Games" },
  { value: "camera", label: "Câmera" },
];

function AdminPanel({
  token,
  serverNow,
  onExit,
  onLogout,
  showToast,
  toast,
}: {
  token: string;
  serverNow: number;
  onExit: () => void;
  onLogout: () => void;
  showToast: (msg: string) => void;
  toast: string;
}) {
  const queryClient = useQueryClient();
  const admin = useQuery({
    queryKey: ["admin", token],
    queryFn: () => api.adminState({ token }),
    refetchInterval: 3000,
    retry: 1,
  });
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin"] });
    void queryClient.invalidateQueries({ queryKey: ["state"] });
  };

  const [editingId, setEditingId] = useState<number | undefined>(undefined);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<
    "Celulares" | "TVs e Vídeo" | "Informática" | "Áudio" | "Games" | "Casa Inteligente"
  >("Celulares");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("smartphone");
  const [condition, setCondition] = useState("");
  const [shipping, setShipping] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [titleError, setTitleError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const resetForm = () => {
    setEditingId(undefined);
    setTitle("");
    setCategory("Celulares");
    setDescription("");
    setIcon("smartphone");
    setCondition("");
    setShipping("");
    setPhoto(null);
    setPhotoPreview("");
  };

  const save = useMutation({
    mutationFn: async () => {
      const image = photo ? await fileToBase64(photo) : undefined;
      return api.adminSaveProduct({
        token,
        ...(editingId ? { id: editingId } : {}),
        title,
        category,
        description,
        icon,
        condition,
        shipping,
        ...(image ? { image } : {}),
      });
    },
    onSuccess: () => {
      showToast(editingId ? "Produto atualizado!" : "Produto cadastrado e já está em leilão por R$ 1,00!");
      resetForm();
      invalidate();
    },
    onError: (e) => showToast(e instanceof Error ? e.message : "Não foi possível salvar o produto."),
  });

  const productAction = useMutation({
    mutationFn: (args: { productId: number; action: "approve" | "confirm_payment" | "relist" | "pause" | "resume" | "delete" }) =>
      api.adminProductAction({ token, ...args }),
    onSuccess: (_res, args) => {
      const msgs = {
        approve: "Produto aprovado e já está em leilão por R$ 1,00!",
        confirm_payment: "Pagamento confirmado! Comissão de 9% registrada e produto marcado como vendido.",
        relist: "Produto voltou ao leilão por R$ 1,00.",
        pause: "Produto pausado (saiu da vitrine).",
        resume: "Produto de volta ao leilão.",
        delete: "Produto excluído.",
      } as const;
      showToast(msgs[args.action]);
      setConfirmDeleteId(null);
      invalidate();
    },
    onError: (e) => showToast(e instanceof Error ? e.message : "Não foi possível concluir."),
  });

  const data = admin.data;
  const statusLabel: Record<string, string> = {
    active: "Em leilão",
    awaiting_payment: "Aguardando pagamento",
    sold: "Vendido / pago",
    paused: "Pausado",
    pending: "Aguardando aprovação",
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="#ffffff" />
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-white/95 pt-safe backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2 sm:px-4">
          <img src={logoUrl} alt="Leilão Certo Oficial" className="h-11 w-auto sm:h-12" />
          <span className="rounded-full bg-blue-700 px-3 py-1 text-xs font-extrabold uppercase tracking-wide text-white">
            ADM
          </span>
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={onExit} className="rounded-full bg-blue-50 px-4 py-2 text-sm font-bold text-blue-800">
              Ver site
            </button>
            <button type="button" onClick={onLogout} className="flex items-center gap-1 rounded-full bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700">
              <LogOut className="h-4 w-4" /> Sair
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 pb-16 sm:px-4">
        {admin.isPending ? (
          <p className="py-16 text-center font-semibold text-[var(--dim)]">Carregando o painel…</p>
        ) : admin.isError || !data ? (
          <div className="py-16 text-center">
            <p className="font-semibold text-[var(--danger)]">
              {admin.error instanceof Error ? admin.error.message : "Não foi possível carregar o painel."}
            </p>
            <button type="button" onClick={onLogout} className="mt-3 rounded-full bg-blue-700 px-5 py-2.5 font-bold text-white">
              Entrar novamente
            </button>
          </div>
        ) : (
          <>
            {/* Stats */}
            <section aria-label="Resumo" className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                { label: "Usuários", value: String(data.stats.users), Icon: Users },
                { label: "Lances dados", value: String(data.stats.bids), Icon: Gavel },
                { label: "Em leilão", value: String(data.stats.active), Icon: Flame },
                { label: "Aguard. pagamento", value: String(data.stats.awaitingPayment), Icon: Clock3 },
                { label: "Vendidos", value: String(data.stats.sold), Icon: Trophy },
                { label: "Total vendido", value: brl(data.stats.soldValueCents), Icon: QrCode },
                { label: "Aguardando aprovação", value: String(data.stats.pending), Icon: Store },
                { label: "Comissão do site (9%)", value: brl(data.stats.commissionTotalCents), Icon: Percent },
                { label: "A repassar aos vendedores (91%)", value: brl(data.stats.sellerPayoutTotalCents), Icon: Trophy },
              ].map(({ label, value, Icon }) => (
                <div key={label} className="rounded-2xl bg-white p-3.5 shadow-sm">
                  <Icon className="h-5 w-5 text-blue-600" />
                  <p className="font-display mt-1.5 truncate text-xl font-extrabold">{value}</p>
                  <p className="text-xs font-semibold text-[var(--dim)]">{label}</p>
                </div>
              ))}
            </section>

            {/* Product form */}
            <section className="mt-4 rounded-3xl bg-white p-5 shadow-sm" aria-label="Cadastrar produto">
              <h2 className="font-display flex items-center gap-2 text-lg font-extrabold">
                {editingId ? <Pencil className="h-5 w-5 text-blue-700" /> : <Plus className="h-5 w-5 text-blue-700" />}
                {editingId ? "Editar produto" : "Cadastrar novo eletrônico"}
              </h2>
              <p className="mt-1 text-sm text-[var(--dim)]">
                Todo produto novo entra em leilão começando por R$ 1,00, com lance de +R$ 1,00 e relógio de 10 minutos.
              </p>
              <form
                ref={formRef}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!title.trim()) {
                    setTitleError("Informe o nome do produto para colocar em leilão.");
                    return;
                  }
                  setTitleError("");
                  save.mutate();
                }}
                className="mt-2 grid gap-1 sm:grid-cols-2 sm:gap-x-4"
              >
                <div>
                  <label className={labelCls} htmlFor="prod-title">Nome do produto</label>
                  <input maxLength={120} minLength={2} id="prod-title" className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Smart TV 50 polegadas 4K" required />
                  {titleError && <p role="alert" className="mt-1 text-sm font-semibold text-red-700">{titleError}</p>}
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-category">Categoria</label>
                  <select id="prod-category" className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
                    {["Celulares", "TVs e Vídeo", "Informática", "Áudio", "Games", "Casa Inteligente"].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-icon">Ícone (se não enviar foto)</label>
                  <select id="prod-icon" className={inputCls} value={icon} onChange={(e) => setIcon(e.target.value)}>
                    {ICON_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-photo">Foto do produto (opcional)</label>
                  <input
                    id="prod-photo"
                    aria-label="Foto do produto"
                    className={inputCls}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      setPhoto(file);
                      setPhotoPreview(file ? URL.createObjectURL(file) : "");
                    }}
                  />
                  {photoPreview && <img src={photoPreview} alt="Prévia da foto do produto" className="mt-2 h-28 rounded-xl object-cover" />}
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls} htmlFor="prod-desc">Descrição</label>
                  <textarea
                    maxLength={600}
                    id="prod-desc"
                    className={inputCls}
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Detalhes que chamam atenção: tamanho, memória, garantia…"
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-condition">Estado/condições do produto</label>
                  <input maxLength={400} id="prod-condition" className={inputCls} value={condition} onChange={(e) => setCondition(e.target.value)} placeholder="Ex.: Novo, lacrado / usado, sem defeitos" />
                </div>
                <div>
                  <label className={labelCls} htmlFor="prod-shipping">Condições de envio</label>
                  <input maxLength={400} id="prod-shipping" className={inputCls} value={shipping} onChange={(e) => setShipping(e.target.value)} placeholder="Ex.: Envio em 2 dias úteis, frete por conta do comprador" />
                </div>
                <div className="mt-3 flex gap-2 sm:col-span-2">
                  <button
                    type="submit"
                    disabled={save.isPending}
                    className="font-display flex-1 rounded-2xl bg-gradient-to-b from-orange-400 to-[var(--bid-dark)] py-3 font-extrabold text-white disabled:opacity-60"
                  >
                    {save.isPending ? "Salvando…" : editingId ? "SALVAR ALTERAÇÕES" : "COLOCAR EM LEILÃO"}
                  </button>
                  {editingId && (
                    <button type="button" onClick={resetForm} className="rounded-2xl bg-slate-100 px-4 font-bold text-slate-700">
                      Cancelar
                    </button>
                  )}
                </div>
              </form>
            </section>

            {/* Products admin list */}
            <section className="mt-4 rounded-3xl bg-white p-5 shadow-sm" aria-label="Produtos cadastrados">
              <h2 className="font-display text-lg font-extrabold">Produtos ({data.products.length})</h2>
              {data.products.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--dim)]">Nenhum produto cadastrado ainda. Cadastre o primeiro acima.</p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {data.products.map((p) => {
                    const payLeft = p.paymentEndsAt != null ? p.paymentEndsAt - serverNow : null;
                    const bidLeft = p.endsAt != null ? p.endsAt - serverNow : null;
                    return (
                      <li key={p.id} className="rounded-2xl ring-1 ring-[var(--border)]">
                        <div className="flex flex-wrap items-center gap-3 p-3.5">
                          {p.imageUrl ? (
                            <img src={p.imageUrl} alt="" className="h-14 w-14 rounded-xl object-cover" />
                          ) : (
                            <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-blue-50">
                              {(() => {
                                const Icon = PRODUCT_ICONS[p.icon] ?? Smartphone;
                                return <Icon className="h-7 w-7 text-blue-700" />;
                              })()}
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="font-display truncate font-extrabold">{p.title}</p>
                            <p className="text-xs font-semibold text-[var(--dim)]">
                              {p.category} · {statusLabel[p.status]} · {p.bidCount} lances · rodada {p.round}
                            </p>
                            {p.sellerUsername ? (
                              <p className="text-xs text-[var(--dim)]">
                                Vendedor: <strong>@{p.sellerUsername}</strong>
                                {p.sellerFullName ? ` (${p.sellerFullName})` : ""}
                                {p.sellerEmail ? ` · ${p.sellerEmail}` : ""}
                                {p.sellerPhoneDigits
                                  ? ` · (${p.sellerPhoneDigits.slice(0, 2)}) ${p.sellerPhoneDigits.slice(2)}`
                                  : ""}
                              </p>
                            ) : (
                              <p className="text-xs text-[var(--dim)]">Produto do próprio site</p>
                            )}
                            {p.condition && (
                              <p className="text-xs text-[var(--dim)]">
                                <strong>Estado/condições:</strong> {p.condition}
                              </p>
                            )}
                            {p.shipping && (
                              <p className="text-xs text-[var(--dim)]">
                                <strong>Envio:</strong> {p.shipping}
                              </p>
                            )}
                            <p className="text-sm">
                              <strong className="text-blue-800">
                                {brl(p.status === "active" ? p.currentPriceCents : (p.finalPriceCents ?? p.currentPriceCents))}
                              </strong>
                              {p.status === "active" && p.leaderUsername && (
                                <> · líder <strong>{p.leaderUsername}</strong>{bidLeft != null && <> · termina em {countdown(bidLeft)}</>}</>
                              )}
                              {p.status === "active" && !p.leaderUsername && <> · aguardando 1º lance</>}
                            </p>
                          </div>
                        </div>

                        {p.status === "awaiting_payment" && (
                          <div className="mx-3.5 mb-3 rounded-2xl bg-emerald-50 p-3.5 ring-1 ring-emerald-200">
                            <p className="font-display flex items-center gap-1.5 font-extrabold text-emerald-800">
                              <Trophy className="h-5 w-5" /> Arrematado por {p.winnerUsername}
                              {payLeft != null && <span className="text-sm">· pagar em {countdown(payLeft)}</span>}
                            </p>
                            <div className="mt-2">
                              <CommissionSplit grossCents={p.finalPriceCents ?? p.currentPriceCents} />
                            </div>
                            <p className="mt-2 text-sm text-emerald-900">
                              {p.sellerUsername
                                ? `Repasse ao vendedor @${p.sellerUsername}: 91% do arremate (comissão de 9% do site registrada ao confirmar o pagamento).`
                                : "Produto do próprio site: comissão de 9% e líquido de 91% registrados ao confirmar o pagamento."}
                            </p>
                            <p className="mt-1 text-sm text-emerald-900">
                              {p.winnerFullName} · {p.winnerEmail} ·{" "}
                              {p.winnerPhoneDigits ? `(${p.winnerPhoneDigits.slice(0, 2)}) ${p.winnerPhoneDigits.slice(2)}` : ""}
                            </p>
                            <div className="mt-2.5 flex flex-wrap gap-2">
                              {p.winnerPhoneDigits && (
                                <a
                                  href={whatsLink(
                                    `55${p.winnerPhoneDigits}`,
                                    `Olá, ${p.winnerFullName ?? p.winnerUsername}! Você arrematou "${p.title}" por ${brl(p.finalPriceCents ?? p.currentPriceCents)} no Leilão Certo Oficial. Pague via Pix (${PIX_KEY}) em até 20 minutos e envie o comprovante aqui. Parabéns!`,
                                  )}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex items-center gap-1.5 rounded-full bg-[var(--pix)] px-3.5 py-2 text-sm font-bold text-white"
                                >
                                  <MessageCircle className="h-4 w-4" /> Avisar no WhatsApp
                                </a>
                              )}
                              {p.winnerEmail && (
                                <a
                                  href={`mailto:${p.winnerEmail}?subject=${encodeURIComponent(`Você arrematou: ${p.title}`)}&body=${encodeURIComponent(`Olá, ${p.winnerFullName ?? ""}! Você arrematou "${p.title}" por ${brl(p.finalPriceCents ?? p.currentPriceCents)} no Leilão Certo Oficial. Pague via Pix (${PIX_KEY}) em até 20 minutos e envie o comprovante para o WhatsApp ${SUPPORT_PHONE_DISPLAY}.`)}`}
                                  className="flex items-center gap-1.5 rounded-full bg-blue-700 px-3.5 py-2 text-sm font-bold text-white"
                                >
                                  <Mail className="h-4 w-4" /> Avisar por e-mail
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => productAction.mutate({ productId: p.id, action: "confirm_payment" })}
                                className="flex items-center gap-1.5 rounded-full bg-emerald-700 px-3.5 py-2 text-sm font-bold text-white"
                              >
                                <CheckCircle2 className="h-4 w-4" /> Confirmar pagamento
                              </button>
                            </div>
                          </div>
                        )}

                        {p.status === "pending" && (
                          <div className="mx-3.5 mb-3 rounded-2xl bg-amber-50 p-3.5 ring-1 ring-amber-200">
                            <p className="font-display font-extrabold text-amber-900">
                              Produto de usuário aguardando sua aprovação
                            </p>
                            <p className="mt-1 text-sm text-amber-900/80">
                              Confira nome, foto, condições e envio. Ao aprovar, ele entra no
                              leilão por R$ 1,00; quando for arrematado e pago, o site fica com
                              9% de comissão e o vendedor recebe 91%.
                            </p>
                            <div className="mt-2.5 flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => productAction.mutate({ productId: p.id, action: "approve" })}
                                className="flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-sm font-bold text-white"
                              >
                                <CheckCircle2 className="h-4 w-4" /> Aprovar e colocar em leilão
                              </button>
                              {p.sellerPhoneDigits && (
                                <a
                                  href={whatsLink(`55${p.sellerPhoneDigits}`, `Olá, ${p.sellerFullName ?? p.sellerUsername}! Aqui é do Leilão Certo Oficial, sobre o produto "${p.title}" que você cadastrou para leilão.`)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex items-center gap-1.5 rounded-full bg-[var(--pix)] px-3.5 py-2 text-sm font-bold text-white"
                                >
                                  <MessageCircle className="h-4 w-4" /> Falar com o vendedor
                                </a>
                              )}
                            </div>
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2 px-3.5 pb-3.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(p.id);
                              setTitle(p.title);
                              setCategory(p.category as typeof category);
                              setDescription(p.description);
                              setIcon(p.icon);
                              setCondition(p.condition);
                              setShipping(p.shipping);
                              setPhoto(null);
                              setPhotoPreview("");
                              formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                            }}
                            className="flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-800"
                          >
                            <Pencil className="h-4 w-4" /> Editar
                          </button>
                          {(p.status === "awaiting_payment" || p.status === "sold" || p.status === "active") && (
                            <button
                              type="button"
                              onClick={() => productAction.mutate({ productId: p.id, action: "relist" })}
                              className="flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-800"
                            >
                              <RotateCcw className="h-4 w-4" /> Reiniciar por R$ 1,00
                            </button>
                          )}
                          {p.status === "active" && (
                            <button
                              type="button"
                              onClick={() => productAction.mutate({ productId: p.id, action: "pause" })}
                              className="flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-700"
                            >
                              <Pause className="h-4 w-4" /> Pausar
                            </button>
                          )}
                          {p.status === "paused" && (
                            <button
                              type="button"
                              onClick={() => productAction.mutate({ productId: p.id, action: "resume" })}
                              className="flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-bold text-emerald-800"
                            >
                              <Play className="h-4 w-4" /> Voltar ao leilão
                            </button>
                          )}
                          {confirmDeleteId === p.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => productAction.mutate({ productId: p.id, action: "delete" })}
                                className="flex items-center gap-1 rounded-full bg-[var(--danger)] px-3 py-1.5 text-sm font-bold text-white"
                              >
                                <Trash2 className="h-4 w-4" /> Confirmar exclusão
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-700"
                              >
                                Manter
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              className="flex items-center gap-1 rounded-full bg-red-50 px-3 py-1.5 text-sm font-bold text-red-700"
                            >
                              <Trash2 className="h-4 w-4" /> {p.status === "pending" ? "Remover (não aprovar)" : "Excluir"}
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Commissions */}
            <section className="mt-4 rounded-3xl bg-white p-5 shadow-sm" aria-label="Histórico de comissões">
              <h2 className="font-display flex items-center gap-2 text-lg font-extrabold">
                <Percent className="h-5 w-5 text-emerald-600" /> Comissões do site (9%)
              </h2>
              <p className="mt-1 text-sm text-[var(--dim)]">
                Total de comissão: <strong className="text-emerald-700">{brl(data.stats.commissionTotalCents)}</strong>{" "}
                · Total a repassar aos vendedores (91%):{" "}
                <strong className="text-blue-800">{brl(data.stats.sellerPayoutTotalCents)}</strong>
              </p>
              {data.commissions.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--dim)]">
                  Nenhuma comissão registrada ainda. Ela é registrada quando você confirma o
                  pagamento de um arremate.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 text-sm">
                  {data.commissions.map((c) => (
                    <li key={c.id} className="py-2.5">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <strong className="min-w-0 flex-1 truncate">{c.productTitle}</strong>
                        <span className="text-xs text-[var(--dim)]">
                          {new Date(c.createdAt).toLocaleDateString("pt-BR")}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--dim)]">
                        Vendedor: {c.sellerUsername ? `@${c.sellerUsername}` : "o próprio site"} ·
                        Arrematante: {c.winnerUsername ?? "—"}
                      </p>
                      <p className="mt-0.5">
                        Arremate <strong>{brl(c.grossCents)}</strong> · Comissão 9%{" "}
                        <strong className="text-emerald-700">{brl(c.commissionCents)}</strong> ·
                        Vendedor recebe 91% <strong className="text-blue-800">{brl(c.sellerNetCents)}</strong>
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Users */}
            <section className="mt-4 rounded-3xl bg-white p-5 shadow-sm" aria-label="Usuários cadastrados">
              <h2 className="font-display flex items-center gap-2 text-lg font-extrabold">
                <Users className="h-5 w-5 text-blue-700" /> Usuários cadastrados ({data.users.length})
              </h2>
              {data.users.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--dim)]">Ninguém se cadastrou ainda. Compartilhe o link do leilão!</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {data.users.map((u) => (
                    <li key={u.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 font-bold text-blue-700">
                        {u.username.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate">{u.fullName} <span className="font-semibold text-[var(--dim)]">@{u.username}</span></strong>
                        <span className="block truncate text-xs text-[var(--dim)]">
                          {u.email} · {u.phoneDisplay} · {u.bidCount} lances
                        </span>
                      </span>
                      <a
                        href={whatsLink(`55${u.phoneDigits}`, `Olá, ${u.fullName}! Aqui é do Leilão Certo Oficial.`)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Chamar ${u.fullName} no WhatsApp`}
                        className="flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1.5 font-bold text-emerald-800"
                      >
                        <MessageCircle className="h-4 w-4" /> WhatsApp
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Recent bids */}
            <section className="mt-4 rounded-3xl bg-white p-5 shadow-sm" aria-label="Últimos lances">
              <h2 className="font-display flex items-center gap-2 text-lg font-extrabold">
                <Gavel className="h-5 w-5 text-[var(--bid)]" /> Últimos lances
              </h2>
              {data.recentBids.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--dim)]">Nenhum lance ainda.</p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100 text-sm">
                  {data.recentBids.slice(0, 15).map((b) => (
                    <li key={b.id} className="flex items-center gap-2 py-2">
                      <span className="min-w-0 flex-1 truncate">
                        <strong>{b.username}</strong> em <strong>{b.productTitle}</strong>
                      </span>
                      <strong className="text-blue-800">{brl(b.amountCents)}</strong>
                      <span className="text-xs text-[var(--dim)]">{ago(b.createdAt, serverNow)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
      {toast && <Toast message={toast} />}
    </div>
  );
}

function CommissionSplit({ grossCents }: { grossCents: number }) {
  const { commissionCents, sellerNetCents } = splitCommission(grossCents);
  return (
    <div
      className="rounded-2xl bg-blue-50 px-3.5 py-3 ring-1 ring-blue-100"
      aria-label={`Valor do arremate ${brl(grossCents)}, comissão do site de 15 por cento ${brl(commissionCents)}, vendedor recebe 85 por cento ${brl(sellerNetCents)}`}
    >
      <p className="flex items-center justify-between text-sm">
        <span>Valor do arremate</span>
        <strong>{brl(grossCents)}</strong>
      </p>
      <p className="mt-1 flex items-center justify-between text-sm">
        <span className="flex items-center gap-1">
          <Percent className="h-4 w-4 text-emerald-600" /> Comissão do site (9%)
        </span>
        <strong className="text-emerald-700">{brl(commissionCents)}</strong>
      </p>
      <p className="mt-1 flex items-center justify-between border-t border-blue-100 pt-1.5 text-sm">
        <span>Vendedor recebe (91%)</span>
        <strong className="text-blue-800">{brl(sellerNetCents)}</strong>
      </p>
    </div>
  );
}

function TermsModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalShell title="Termos de Uso" onClose={onClose}>
      <div className="mt-2 space-y-3 text-sm leading-relaxed text-slate-700">
        <p>
          <strong>1. O que é o Leilão Certo Oficial.</strong> O Leilão Certo Oficial é apenas a
          plataforma que realiza o leilão de produtos eletrônicos entre vendedores e arrematantes.
          Todo produto começa em R$ 1,00, cada lance soma R$ 1,00 e o relógio volta para 10
          minutos. Quem der o último lance quando o relógio zerar, arremata o produto pelo valor
          do último lance.
        </p>
        <p>
          <strong>2. Pagamento do arremate.</strong> O arrematante tem até 20 minutos para pagar o
          valor do arremate via Pix e enviar o comprovante para o WhatsApp {SUPPORT_PHONE_DISPLAY}.
          Se o pagamento não for feito nesse prazo, o produto volta ao leilão começando de novo em
          R$ 1,00.
        </p>
        <p>
          <strong>3. Comissão do site.</strong> Sobre cada produto arrematado e pago, o site
          Leilão Certo Oficial cobra uma comissão de <strong>9% (nove por cento)</strong> do
          valor do arremate. O vendedor recebe o valor líquido de{" "}
          <strong>91% (noventa e um por cento)</strong> do arremate. Esse cálculo é mostrado de
          forma transparente no arremate: valor do arremate, comissão de 9% e valor líquido do
          vendedor.
        </p>
        <p>
          <strong>4. Produtos cadastrados por usuários.</strong> Usuários cadastrados podem
          cadastrar seus próprios produtos para serem leiloados, informando nome, categoria, foto,
          descrição, estado/condições do produto e condições de envio. O produto passa pela
          aprovação da administração do site antes de entrar no leilão, e a administração pode
          aprovar ou remover qualquer produto cadastrado. Ao cadastrar um produto, o usuário
          vendedor aceita expressamente estes Termos, incluindo a comissão de 9%.
        </p>
        <p>
          <strong>5. Responsabilidade do vendedor.</strong> O usuário vendedor é o{" "}
          <strong>único responsável</strong> por enviar o produto ao arrematador e pelas condições,
          qualidade, funcionamento e eventuais defeitos do produto, bem como por todo o processo
          de envio (embalagem, prazo, frete e entrega), conforme as condições que ele mesmo
          informou no cadastro do produto.
        </p>
        <p>
          <strong>6. Isenção da plataforma.</strong> O site Leilão Certo Oficial é apenas a
          plataforma do leilão e fica <strong>isento de qualquer responsabilidade</strong> por
          problemas, defeitos, avarias, atrasos, extravios ou qualquer outra questão relacionada
          aos produtos cadastrados pelos usuários e ao envio desses produtos. Qualquer problema
          com o produto ou com o envio deve ser resolvido diretamente entre o arrematante e o
          vendedor.
        </p>
        <p>
          <strong>7. Cadastro e lances.</strong> Para dar lances e cadastrar produtos é preciso ter
          conta com nome completo, e-mail, telefone, usuário e senha. Usuário, telefone e e-mail
          são únicos. O vendedor não pode dar lance no próprio produto.
        </p>
        <p>
          <strong>8. Suporte.</strong> Telefone/WhatsApp {SUPPORT_PHONE_DISPLAY} · E-mail{" "}
          {SUPPORT_EMAIL}.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="font-display w-full rounded-2xl bg-blue-700 py-3 font-extrabold text-white"
        >
          Entendi
        </button>
      </div>
    </ModalShell>
  );
}

function SellModal({
  token,
  onClose,
  onOpenTerms,
  onDone,
}: {
  token: string;
  onClose: () => void;
  onOpenTerms: () => void;
  onDone: () => void;
}) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<
    "Celulares" | "TVs e Vídeo" | "Informática" | "Áudio" | "Games" | "Casa Inteligente"
  >("Celulares");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("smartphone");
  const [condition, setCondition] = useState("");
  const [shipping, setShipping] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");

  const submit = useMutation({
    mutationFn: async () => {
      const image = photo ? await fileToBase64(photo) : undefined;
      return api.submitProduct({
        token,
        title,
        category,
        description,
        icon,
        condition,
        shipping,
        acceptedTerms: accepted,
        ...(image ? { image } : {}),
      });
    },
    onSuccess: () => onDone(),
    onError: (e) =>
      setError(e instanceof Error ? e.message : "Não foi possível cadastrar o produto."),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!accepted) {
      setError(
        "Você precisa aceitar as condições: comissão de 9% do site e sua responsabilidade pelo produto e pelo envio.",
      );
      return;
    }
    submit.mutate();
  };

  return (
    <ModalShell title="Cadastrar meu produto" onClose={onClose}>
      <div className="mt-2 rounded-2xl bg-emerald-50 p-3.5 text-sm ring-1 ring-emerald-200">
        <p className="font-display flex items-center gap-1.5 font-extrabold text-emerald-900">
          <Percent className="h-5 w-5" /> Como funciona para você, vendedor
        </p>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-emerald-900/90">
          <li>Seu produto entra no leilão começando em <strong>R$ 1,00</strong>, depois da aprovação do ADM.</li>
          <li>Cada lance soma R$ 1,00 e o relógio volta para 10 minutos.</li>
          <li>
            Quando for arrematado e pago, o site fica com <strong>9% de comissão</strong> e você
            recebe <strong>91% do valor</strong> (ex.: arremate de R$ 100,00 → comissão de
            R$ 9,00 → você recebe R$ 91,00).
          </li>
          <li>
            <strong>Você é o único responsável</strong> por enviar o produto ao arrematador e
            pelas condições/defeitos do produto e do envio. O Leilão Certo Oficial é apenas a
            plataforma do leilão e fica isento de qualquer problema ou defeito dos produtos e do
            envio.
          </li>
        </ul>
      </div>

      <form onSubmit={onSubmit}>
        <label className={labelCls} htmlFor="sell-title">Nome do produto</label>
        <input maxLength={120} minLength={2} id="sell-title" className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: iPhone 12 128 GB" required />
        <label className={labelCls} htmlFor="sell-category">Categoria</label>
        <select id="sell-category" className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
          {["Celulares", "TVs e Vídeo", "Informática", "Áudio", "Games", "Casa Inteligente"].map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <label className={labelCls} htmlFor="sell-photo">Foto do produto</label>
        <input
          id="sell-photo"
          aria-label="Foto do produto"
          className={inputCls}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            setPhoto(file);
            setPhotoPreview(file ? URL.createObjectURL(file) : "");
          }}
        />
        {photoPreview && (
          <img src={photoPreview} alt="Prévia da foto do seu produto" className="mt-2 h-32 w-full rounded-xl object-cover" />
        )}
        <label className={labelCls} htmlFor="sell-icon">Ícone (se não enviar foto)</label>
        <select id="sell-icon" className={inputCls} value={icon} onChange={(e) => setIcon(e.target.value)}>
          {ICON_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <label className={labelCls} htmlFor="sell-desc">Descrição</label>
        <textarea maxLength={600} id="sell-desc" className={inputCls} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Detalhes do produto: modelo, memória, acessórios…" />
        <label className={labelCls} htmlFor="sell-condition">Estado/condições do produto</label>
        <textarea maxLength={400} minLength={3} id="sell-condition" className={inputCls} rows={2} value={condition} onChange={(e) => setCondition(e.target.value)} placeholder="Ex.: Usado, funcionando perfeitamente, sem trincos. Bateria em 85%." required />
        <label className={labelCls} htmlFor="sell-shipping">Condições de envio</label>
        <textarea maxLength={400} minLength={3} id="sell-shipping" className={inputCls} rows={2} value={shipping} onChange={(e) => setShipping(e.target.value)} placeholder="Ex.: Envio em até 2 dias úteis após o pagamento, frete por conta do comprador. Também aceito retirada." required />

        <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-2xl bg-amber-50 p-3.5 text-sm ring-1 ring-amber-200">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            aria-label="Aceito as condições de venda, a comissão de 9% e os Termos de Uso"
            className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-600"
          />
          <span>
            Li e <strong>aceito as condições</strong>: pago <strong>9% de comissão</strong> ao
            site sobre cada produto arrematado (recebo 91%), sou o{" "}
            <strong>único responsável</strong> pelo envio e pelas condições/defeitos do produto, e
            concordo com os{" "}
            <button
              type="button"
              onClick={onOpenTerms}
              className="font-bold text-blue-700 underline"
            >
              Termos de Uso
            </button>
            .
          </span>
        </label>

        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700 ring-1 ring-red-200">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={submit.isPending}
          className="font-display mt-4 w-full rounded-2xl bg-gradient-to-b from-emerald-500 to-emerald-700 py-3.5 text-lg font-extrabold text-white shadow-md disabled:opacity-60"
        >
          {submit.isPending ? "Enviando…" : "ENVIAR PARA APROVAÇÃO"}
        </button>
        <p className="mt-2 text-center text-xs text-[var(--dim)]">
          Depois da aprovação do ADM, seu produto entra no leilão por R$ 1,00 nas mesmas regras
          dos demais.
        </p>
      </form>
    </ModalShell>
  );
}
