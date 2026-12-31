// Cliente da API do Leilão Certo Oficial (versão GitHub/Vercel).
// Cada chamada vira um POST para /api/actions, a função serverless em
// api/actions.js, que guarda os dados no banco Postgres (Neon).

export type ProductStatus = "active" | "awaiting_payment" | "sold" | "paused" | "pending";

export interface Product {
  id: number;
  title: string;
  category: string;
  description: string;
  icon: string;
  imageUrl: string | null;
  status: ProductStatus;
  currentPriceCents: number;
  leaderUsername: string | null;
  leaderUserId: number | null;
  bidCount: number;
  round: number;
  endsAt: number | null;
  paymentEndsAt: number | null;
  winnerUsername: string | null;
  winnerUserId: number | null;
  finalPriceCents: number | null;
  sellerUserId: number | null;
  sellerUsername: string | null;
  condition: string;
  shipping: string;
}

export interface Me {
  id: number;
  fullName: string;
  email: string;
  phoneDisplay: string;
  username: string;
}

export interface RecentBid {
  id: number;
  username: string;
  productTitle: string;
  amountCents: number;
  createdAt: number;
}

export interface State {
  serverNow: number;
  me: Me | null;
  categories: string[];
  products: Product[];
  myProducts: Product[];
  recentBids: RecentBid[];
}

export interface AdminProduct extends Product {
  winnerFullName: string | null;
  winnerEmail: string | null;
  winnerPhoneDigits: string | null;
  leaderFullName: string | null;
  sellerFullName: string | null;
  sellerEmail: string | null;
  sellerPhoneDigits: string | null;
}

export interface Commission {
  id: number;
  productTitle: string;
  sellerUsername: string | null;
  winnerUsername: string | null;
  grossCents: number;
  commissionCents: number;
  sellerNetCents: number;
  createdAt: number;
}

export interface AdminState {
  serverNow: number;
  stats: {
    users: number;
    bids: number;
    active: number;
    awaitingPayment: number;
    sold: number;
    soldValueCents: number;
    pending: number;
    commissionTotalCents: number;
    sellerPayoutTotalCents: number;
  };
  commissions: Commission[];
  products: AdminProduct[];
  users: {
    id: number;
    fullName: string;
    email: string;
    phoneDisplay: string;
    phoneDigits: string;
    username: string;
    createdAt: number;
    bidCount: number;
  }[];
  recentBids: RecentBid[];
}

export interface Api {
  getState(args: { token?: string }): Promise<State>;
  register(args: {
    fullName: string;
    email: string;
    phone: string;
    username: string;
    password: string;
  }): Promise<{ token: string; me: Me }>;
  login(args: { username: string; password: string }): Promise<{ token: string; me: Me }>;
  logout(args: { token: string }): Promise<{ ok: boolean }>;
  placeBid(args: {
    token: string;
    productId: number;
  }): Promise<{ product: Product; serverNow: number }>;
  submitProduct(args: {
    token: string;
    title: string;
    category: string;
    description: string;
    icon: string;
    condition: string;
    shipping: string;
    acceptedTerms: boolean;
    image?: { dataBase64: string; mimeType: string };
  }): Promise<{ product: Product }>;
  adminLogin(args: { username: string; password: string }): Promise<{ token: string }>;
  adminState(args: { token: string }): Promise<AdminState>;
  adminSaveProduct(args: {
    token: string;
    id?: number;
    title: string;
    category: string;
    description: string;
    icon: string;
    condition: string;
    shipping: string;
    image?: { dataBase64: string; mimeType: string };
  }): Promise<{ id: number }>;
  adminProductAction(args: {
    token: string;
    productId: number;
    action: "approve" | "confirm_payment" | "relist" | "pause" | "resume" | "delete";
  }): Promise<{ ok: boolean }>;
}

export type ApiResponse<_Api, Name extends keyof Api> = Awaited<ReturnType<Api[Name]>>;

async function callAction<Name extends keyof Api>(
  action: Name,
  args: Parameters<Api[Name]>[0],
): Promise<Awaited<ReturnType<Api[Name]>>> {
  let response: Response;
  // Limite de tempo: se o servidor não responder, a tela mostra o erro com
  // botão de tentar novamente em vez de ficar em "Carregando…" para sempre.
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20000);
  try {
    response = await fetch("/api/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, args }),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error(
        "O servidor demorou demais para responder. Confira sua conexão e toque em Tentar novamente.",
      );
    }
    throw new Error("Sem conexão com o servidor. Confira sua internet e tente novamente.");
  } finally {
    window.clearTimeout(timeout);
  }
  const data = (await response.json().catch(() => null)) as {
    result?: Awaited<ReturnType<Api[Name]>>;
    error?: string;
  } | null;
  if (!response.ok || !data || data.error) {
    throw new Error(
      data?.error ??
        `O servidor respondeu de forma inesperada (erro ${response.status}). Confira se a pasta api/ subiu no GitHub, se o banco Neon está conectado em Storage na Vercel e faça um novo deploy.`,
    );
  }
  return data.result as Awaited<ReturnType<Api[Name]>>;
}

export const api: Api = new Proxy({} as Api, {
  get(_target, prop) {
    return (args: unknown) => callAction(prop as keyof Api, args as never);
  },
});
