// Leilão Certo Oficial — API do servidor (Vercel Serverless Function).
//
// Todas as ações do site passam por POST /api/actions com { action, args }.
// Os dados ficam num banco Postgres (Neon, gratuito): a Vercel injeta a
// variável DATABASE_URL quando você conecta o Neon em Storage no painel do
// projeto. O login da área ADM vem das variáveis ADMIN_USERNAME e
// ADMIN_PASSWORD (Settings > Environment Variables) — nunca escreva a
// senha neste arquivo nem em nenhum arquivo do GitHub.
//
// Regras do leilão:
// - Cadastro único por usuário, telefone e e-mail.
// - Todo produto começa em R$ 1,00; cada lance soma +R$ 1,00, vira o líder
//   e o relógio volta para 10 minutos (tempo real para todos, via polling).
// - Zerou o relógio: o último lance arremata e tem 20 minutos para pagar
//   via Pix e enviar o comprovante. Não pagou: o produto volta sozinho ao
//   leilão começando de novo em R$ 1,00.
// - Usuários cadastrados podem cadastrar produtos (aprovação do ADM),
//   aceitando a comissão de 9% do site sobre cada arremate (vendedor
//   recebe 91%) e a responsabilidade pelo produto e pelo envio. O site é
//   apenas a plataforma do leilão (ver Termos de Uso na tela).

import { neon } from "@neondatabase/serverless";
import crypto from "node:crypto";

const BID_MS = 10 * 60 * 1000;
const PAY_MS = 20 * 60 * 1000;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
// Comissão do site sobre cada arremate confirmado: 9% para o dono do
// site, 91% líquidos para o vendedor.
const COMMISSION_RATE = 0.09;
function splitCommission(grossCents) {
  const commissionCents = Math.round(grossCents * COMMISSION_RATE);
  return { commissionCents, sellerNetCents: grossCents - commissionCents };
}

const CATEGORIES = [
  "Celulares",
  "TVs e Vídeo",
  "Informática",
  "Áudio",
  "Games",
  "Casa Inteligente",
];

class HttpError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

let sqlClient = null;
let schemaReady = null;

/** URL do banco: a integração Neon da Vercel cria DATABASE_URL. */
function databaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    ""
  );
}

function adminConfigured() {
  return Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD);
}

function db() {
  const url = databaseUrl();
  if (!url) {
    throw new HttpError(
      "Banco de dados não conectado. Na Vercel, abra o projeto, vá em Storage, conecte o Neon (grátis) ao projeto e depois faça um novo deploy em Deployments > Redeploy.",
      503,
    );
  }
  if (!sqlClient) sqlClient = neon(url);
  return sqlClient;
}

async function ensureSchema() {
  const sql = db();
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone_digits TEXT NOT NULL UNIQUE,
        phone_display TEXT NOT NULL,
        username TEXT NOT NULL,
        username_lower TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        created_at BIGINT NOT NULL
      )`;
      await sql`CREATE TABLE IF NOT EXISTS sessions (
        id SERIAL PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        user_id INTEGER,
        is_admin INTEGER NOT NULL DEFAULT 0,
        expires_at BIGINT NOT NULL,
        created_at BIGINT NOT NULL
      )`;
      await sql`CREATE TABLE IF NOT EXISTS products (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        icon TEXT NOT NULL DEFAULT 'smartphone',
        image_data TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        current_price_cents INTEGER NOT NULL DEFAULT 100,
        leader_user_id INTEGER,
        leader_username TEXT,
        bid_count INTEGER NOT NULL DEFAULT 0,
        round INTEGER NOT NULL DEFAULT 1,
        ends_at BIGINT,
        payment_ends_at BIGINT,
        winner_user_id INTEGER,
        winner_username TEXT,
        final_price_cents INTEGER,
        seller_user_id INTEGER,
        seller_username TEXT,
        condition TEXT NOT NULL DEFAULT '',
        shipping TEXT NOT NULL DEFAULT '',
        created_at BIGINT NOT NULL,
        updated_at BIGINT NOT NULL
      )`;
      await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS seller_user_id INTEGER`;
      await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS seller_username TEXT`;
      await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS condition TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE products ADD COLUMN IF NOT EXISTS shipping TEXT NOT NULL DEFAULT ''`;
      await sql`CREATE TABLE IF NOT EXISTS commissions (
        id SERIAL PRIMARY KEY,
        product_id INTEGER NOT NULL,
        product_title TEXT NOT NULL DEFAULT '',
        round INTEGER NOT NULL DEFAULT 1,
        seller_user_id INTEGER,
        seller_username TEXT,
        winner_username TEXT,
        gross_cents INTEGER NOT NULL,
        commission_cents INTEGER NOT NULL,
        seller_net_cents INTEGER NOT NULL,
        created_at BIGINT NOT NULL
      )`;
      await sql`CREATE TABLE IF NOT EXISTS bids (
        id SERIAL PRIMARY KEY,
        product_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        username TEXT NOT NULL,
        product_title TEXT NOT NULL DEFAULT '',
        amount_cents INTEGER NOT NULL,
        round INTEGER NOT NULL DEFAULT 1,
        created_at BIGINT NOT NULL
      )`;
      await sql`CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`;
    })();
    // Se a criação das tabelas falhar (banco fora do ar, por exemplo),
    // limpa a promessa para a próxima chamada tentar de novo em vez de
    // repetir o mesmo erro até a função reiniciar.
    schemaReady.catch(() => {
      schemaReady = null;
    });
  }
  return schemaReady;
}

// ---------- utilidades ----------
const num = (value) => (value == null ? null : Number(value));

function text(value, { min = 0, max = 500, message } = {}) {
  const clean = typeof value === "string" ? value.trim() : "";
  if (clean.length < min || clean.length > max) {
    throw new HttpError(message || "Confira os dados informados e tente novamente.");
  }
  return clean;
}

function phoneDigitsOf(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("55") && digits.length > 11) digits = digits.slice(2);
  return digits;
}

const sha256Hex = (value) =>
  crypto.createHash("sha256").update(String(value)).digest("hex");

function hashPassword(password, saltHex) {
  return crypto
    .pbkdf2Sync(String(password), Buffer.from(saltHex, "hex"), 100_000, 32, "sha256")
    .toString("hex");
}

function safeEqualHex(a, b) {
  const left = Buffer.from(String(a), "hex");
  const right = Buffer.from(String(b), "hex");
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

async function createSession(sql, userId, isAdmin) {
  const token = crypto.randomBytes(32).toString("hex");
  const now = Date.now();
  await sql`INSERT INTO sessions (token_hash, user_id, is_admin, expires_at, created_at)
    VALUES (${sha256Hex(token)}, ${userId}, ${isAdmin ? 1 : 0}, ${now + SESSION_MS}, ${now})`;
  return token;
}

async function sessionUser(sql, token) {
  if (!token || typeof token !== "string") return null;
  const rows = await sql`SELECT u.* FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${sha256Hex(token)} AND s.expires_at > ${Date.now()}`;
  return rows[0] ?? null;
}

async function requireAdmin(sql, token) {
  if (!token || typeof token !== "string") {
    throw new HttpError("Sessão de administrador expirada. Entre novamente.", 401);
  }
  const rows = await sql`SELECT id FROM sessions
    WHERE token_hash = ${sha256Hex(token)} AND is_admin = 1 AND expires_at > ${Date.now()}`;
  if (!rows[0]) {
    throw new HttpError("Sessão de administrador expirada. Entre novamente.", 401);
  }
}

// ---------- motor do leilão ----------
/**
 * Aplica as viradas de tempo: relógio zerou -> aguardando pagamento (20 min);
 * pagamento venceu -> volta ao leilão em R$ 1,00 numa nova rodada.
 * As atualizações são condicionais para vários visitantes ao mesmo tempo
 * não virarem o mesmo produto duas vezes.
 */
async function settle(sql) {
  const now = Date.now();
  let rows = await sql`SELECT * FROM products ORDER BY id ASC`;
  const out = [];
  for (const row of rows) {
    let p = row;
    if (p.status === "active" && p.ends_at != null && now >= Number(p.ends_at) && p.leader_user_id != null) {
      const updated = await sql`UPDATE products SET
          status = 'awaiting_payment',
          winner_user_id = leader_user_id,
          winner_username = leader_username,
          final_price_cents = current_price_cents,
          payment_ends_at = ends_at + ${PAY_MS},
          updated_at = ${now}
        WHERE id = ${p.id} AND status = 'active' AND ends_at <= ${now}
        RETURNING *`;
      if (updated[0]) p = updated[0];
      else {
        const fresh = await sql`SELECT * FROM products WHERE id = ${p.id}`;
        if (fresh[0]) p = fresh[0];
      }
    }
    if (p.status === "awaiting_payment" && p.payment_ends_at != null && now >= Number(p.payment_ends_at)) {
      const updated = await sql`UPDATE products SET
          status = 'active',
          current_price_cents = 100,
          leader_user_id = NULL,
          leader_username = NULL,
          bid_count = 0,
          round = round + 1,
          ends_at = NULL,
          payment_ends_at = NULL,
          winner_user_id = NULL,
          winner_username = NULL,
          final_price_cents = NULL,
          updated_at = ${now}
        WHERE id = ${p.id} AND status = 'awaiting_payment' AND payment_ends_at <= ${now}
        RETURNING *`;
      if (updated[0]) p = updated[0];
      else {
        const fresh = await sql`SELECT * FROM products WHERE id = ${p.id}`;
        if (fresh[0]) p = fresh[0];
      }
    }
    out.push(p);
  }
  rows = out;
  return rows;
}

function toProduct(p) {
  return {
    id: p.id,
    title: p.title,
    category: p.category,
    description: p.description,
    icon: p.icon,
    imageUrl: p.image_data ?? null,
    status: p.status,
    currentPriceCents: p.current_price_cents,
    leaderUsername: p.leader_username,
    leaderUserId: p.leader_user_id,
    bidCount: p.bid_count,
    round: p.round,
    endsAt: num(p.ends_at),
    paymentEndsAt: num(p.payment_ends_at),
    winnerUsername: p.winner_username,
    winnerUserId: p.winner_user_id,
    finalPriceCents: p.final_price_cents,
    sellerUserId: p.seller_user_id,
    sellerUsername: p.seller_username,
    condition: p.condition ?? "",
    shipping: p.shipping ?? "",
  };
}

const toMe = (u) => ({
  id: u.id,
  fullName: u.full_name,
  email: u.email,
  phoneDisplay: u.phone_display,
  username: u.username,
});

const toBid = (b) => ({
  id: b.id,
  username: b.username,
  productTitle: b.product_title,
  amountCents: b.amount_cents,
  createdAt: Number(b.created_at),
});

// ---------- ações ----------
const actions = {
  async getState(sql, args) {
    const products = await settle(sql);
    const recent = await sql`SELECT * FROM bids ORDER BY id DESC LIMIT 20`;
    const me = await sessionUser(sql, args.token);
    const order = { active: 0, awaiting_payment: 1, sold: 2, paused: 3, pending: 4 };
    const visible = products
      .filter((p) => p.status !== "paused" && p.status !== "pending")
      .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.id - b.id);
    return {
      serverNow: Date.now(),
      me: me ? toMe(me) : null,
      categories: [...CATEGORIES],
      products: visible.map(toProduct),
      myProducts: me
        ? products.filter((p) => p.seller_user_id === me.id).map(toProduct)
        : [],
      recentBids: recent.map(toBid),
    };
  },

  async register(sql, args) {
    const fullName = text(args.fullName, {
      min: 3,
      max: 120,
      message: "Informe seu nome completo.",
    });
    const email = text(args.email, {
      min: 3,
      max: 160,
      message: "Informe um e-mail válido.",
    }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError("Informe um e-mail válido.");
    }
    const phone = text(args.phone, {
      min: 10,
      max: 20,
      message: "Informe o telefone com DDD.",
    });
    const phoneDigits = phoneDigitsOf(phone);
    if (phoneDigits.length < 10 || phoneDigits.length > 11) {
      throw new HttpError("Informe um telefone válido com DDD, ex.: (18) 99999-9999.");
    }
    const username = text(args.username, {
      min: 3,
      max: 30,
      message: "O usuário precisa ter pelo menos 3 letras.",
    });
    if (!/^[A-Za-z0-9_.]+$/.test(username)) {
      throw new HttpError("Usuário só pode ter letras, números, ponto e underline.");
    }
    const password = typeof args.password === "string" ? args.password : "";
    if (password.length < 6 || password.length > 72) {
      throw new HttpError("A senha precisa ter pelo menos 6 caracteres.");
    }
    const usernameLower = username.toLowerCase();

    const byUsername = await sql`SELECT id FROM users WHERE username_lower = ${usernameLower}`;
    if (byUsername[0]) {
      throw new HttpError("Este usuário já está cadastrado. Escolha outro nome de usuário.");
    }
    const byPhone = await sql`SELECT id FROM users WHERE phone_digits = ${phoneDigits}`;
    if (byPhone[0]) {
      throw new HttpError(
        "Este número de telefone já está cadastrado. Faça login ou use outro número.",
      );
    }
    const byEmail = await sql`SELECT id FROM users WHERE email = ${email}`;
    if (byEmail[0]) {
      throw new HttpError("Este e-mail já está cadastrado. Faça login ou use outro e-mail.");
    }

    const salt = crypto.randomBytes(16).toString("hex");
    let user;
    try {
      const inserted = await sql`INSERT INTO users
        (full_name, email, phone_digits, phone_display, username, username_lower, password_hash, salt, created_at)
        VALUES (${fullName}, ${email}, ${phoneDigits}, ${phone}, ${username}, ${usernameLower},
                ${hashPassword(password, salt)}, ${salt}, ${Date.now()})
        RETURNING *`;
      user = inserted[0];
    } catch (error) {
      // Corrida entre dois cadastros iguais ao mesmo tempo: a unicidade do
      // banco barra o segundo; traduz para a mensagem certa.
      if (error && error.code === "23505") {
        throw new HttpError(
          "Usuário, telefone ou e-mail já cadastrado. Faça login ou use outros dados.",
        );
      }
      throw error;
    }
    if (!user) throw new HttpError("Não foi possível concluir o cadastro. Tente novamente.");
    const token = await createSession(sql, user.id, false);
    return { token, me: toMe(user) };
  },

  async login(sql, args) {
    const username = text(args.username, { min: 1, max: 30, message: "Informe seu usuário." });
    const password = typeof args.password === "string" ? args.password : "";
    if (!password || password.length > 72) throw new HttpError("Informe sua senha.");
    const rows = await sql`SELECT * FROM users WHERE username_lower = ${username.toLowerCase()}`;
    const user = rows[0];
    if (!user || !safeEqualHex(hashPassword(password, user.salt), user.password_hash)) {
      throw new HttpError("Usuário ou senha incorretos.", 401);
    }
    const token = await createSession(sql, user.id, false);
    return { token, me: toMe(user) };
  },

  async logout(sql, args) {
    const token = text(args.token, { min: 1, max: 200, message: "Sessão inválida." });
    await sql`DELETE FROM sessions WHERE token_hash = ${sha256Hex(token)}`;
    return { ok: true };
  },

  async placeBid(sql, args) {
    const user = await sessionUser(sql, args.token);
    if (!user) throw new HttpError("Faça login ou cadastre-se para dar lance.", 401);
    const productId = Number(args.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new HttpError("Produto não encontrado.");
    }
    await settle(sql);
    const rows = await sql`SELECT * FROM products WHERE id = ${productId}`;
    const product = rows[0];
    if (!product) throw new HttpError("Produto não encontrado.");
    if (product.status === "awaiting_payment") {
      throw new HttpError(
        "Este leilão já encerrou e está aguardando o pagamento do arrematante.",
      );
    }
    if (product.status !== "active") {
      throw new HttpError("Este produto não está em leilão no momento.");
    }
    if (product.seller_user_id === user.id) {
      throw new HttpError("Você não pode dar lance no seu próprio produto.");
    }
    if (product.leader_user_id === user.id) {
      throw new HttpError("Você já está vencendo este leilão! Aguarde outro lance.");
    }
    const now = Date.now();
    // Atualização condicional: se outro lance entrou no mesmo instante, o
    // preço esperado não bate e ninguém paga lance duplicado.
    const updated = await sql`UPDATE products SET
        current_price_cents = current_price_cents + 100,
        leader_user_id = ${user.id},
        leader_username = ${user.username},
        bid_count = bid_count + 1,
        ends_at = ${now + BID_MS},
        updated_at = ${now}
      WHERE id = ${product.id} AND status = 'active'
        AND current_price_cents = ${product.current_price_cents}
        AND (ends_at IS NULL OR ends_at > ${now})
      RETURNING *`;
    const fresh = updated[0];
    if (!fresh) throw new HttpError("Outro lance entrou na sua frente. Toque novamente!");
    await sql`INSERT INTO bids (product_id, user_id, username, product_title, amount_cents, round, created_at)
      VALUES (${product.id}, ${user.id}, ${user.username}, ${product.title},
              ${fresh.current_price_cents}, ${product.round}, ${now})`;
    return { product: toProduct(fresh), serverNow: Date.now() };
  },

  async submitProduct(sql, args) {
    const user = await sessionUser(sql, args.token);
    if (!user) {
      throw new HttpError("Faça login ou cadastre-se para cadastrar seu produto.", 401);
    }
    if (args.acceptedTerms !== true) {
      throw new HttpError(
        "Você precisa aceitar as condições: comissão de 9% do site e sua responsabilidade pelo produto e pelo envio.",
      );
    }
    const title = text(args.title, { min: 2, max: 120, message: "Informe o nome do produto." });
    const category = text(args.category, { min: 1, max: 60, message: "Escolha a categoria." });
    if (!CATEGORIES.includes(category)) throw new HttpError("Escolha uma categoria válida.");
    const description =
      typeof args.description === "string" ? args.description.trim().slice(0, 600) : "";
    const icon = text(args.icon || "smartphone", { min: 1, max: 30, message: "Escolha o ícone." });
    const condition = text(args.condition, {
      min: 3,
      max: 400,
      message: "Descreva o estado/condições do produto (novo, usado, defeitos…).",
    });
    const shipping = text(args.shipping, {
      min: 3,
      max: 400,
      message: "Descreva as condições de envio (prazo, frete, retirada…).",
    });
    let imageData = null;
    if (args.image) {
      const mimeType = args.image.mimeType;
      const dataBase64 = args.image.dataBase64;
      if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
        throw new HttpError("Envie uma foto JPG, PNG ou WEBP.");
      }
      if (typeof dataBase64 !== "string" || dataBase64.length > 3_500_000) {
        throw new HttpError("A foto é muito grande. Envie uma foto menor.");
      }
      imageData = `data:${mimeType};base64,${dataBase64}`;
    }
    const now = Date.now();
    const inserted = await sql`INSERT INTO products
      (title, category, description, icon, image_data, status, seller_user_id,
       seller_username, condition, shipping, created_at, updated_at)
      VALUES (${title}, ${category}, ${description}, ${icon}, ${imageData}, 'pending',
              ${user.id}, ${user.username}, ${condition}, ${shipping}, ${now}, ${now})
      RETURNING *`;
    if (!inserted[0]) {
      throw new HttpError("Não foi possível cadastrar o produto. Tente novamente.");
    }
    return { product: toProduct(inserted[0]) };
  },

  async adminLogin(sql, args) {
    if (!adminConfigured()) {
      throw new HttpError(
        "Área ADM não configurada. Na Vercel, crie as variáveis ADMIN_USERNAME e ADMIN_PASSWORD em Settings > Environment Variables e faça um novo deploy.",
        503,
      );
    }
    const username = text(args.username, { min: 1, max: 60, message: "Informe o usuário ADM." });
    const password = typeof args.password === "string" ? args.password : "";
    if (!password || password.length > 72) throw new HttpError("Informe a senha ADM.");
    // Trava contra força bruta: 5 erros seguidos bloqueiam por 15 minutos.
    const guardRows = await sql`SELECT value FROM settings WHERE key = 'admin_login_guard'`;
    let guard = { failures: 0, lockedUntil: 0 };
    try {
      if (guardRows[0]) guard = { ...guard, ...JSON.parse(guardRows[0].value) };
    } catch {
      guard = { failures: 0, lockedUntil: 0 };
    }
    const now = Date.now();
    if (guard.lockedUntil > now) {
      throw new HttpError(
        "Muitas tentativas erradas. Aguarde 15 minutos e tente novamente.",
        429,
      );
    }
    const saveGuard = async (value) => {
      await sql`INSERT INTO settings (key, value)
        VALUES ('admin_login_guard', ${JSON.stringify(value)})
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
    };
    const given = sha256Hex(`${username}:${password}`);
    const expected = sha256Hex(
      `${process.env.ADMIN_USERNAME}:${process.env.ADMIN_PASSWORD}`,
    );
    if (!safeEqualHex(given, expected)) {
      const failures = guard.failures + 1;
      await saveGuard({
        failures: failures >= 5 ? 0 : failures,
        lockedUntil: failures >= 5 ? now + 15 * 60 * 1000 : 0,
      });
      throw new HttpError("Usuário ou senha de administrador incorretos.", 401);
    }
    await saveGuard({ failures: 0, lockedUntil: 0 });
    const token = await createSession(sql, null, true);
    return { token };
  },

  async adminState(sql, args) {
    await requireAdmin(sql, args.token);
    const products = await settle(sql);
    const allUsers = await sql`SELECT * FROM users ORDER BY id DESC`;
    const allBids = await sql`SELECT * FROM bids ORDER BY id DESC`;
    const allCommissions = await sql`SELECT * FROM commissions ORDER BY id DESC`;
    const byId = new Map(allUsers.map((u) => [u.id, u]));
    const bidCountByUser = new Map();
    for (const b of allBids) {
      bidCountByUser.set(b.user_id, (bidCountByUser.get(b.user_id) ?? 0) + 1);
    }
    return {
      serverNow: Date.now(),
      stats: {
        users: allUsers.length,
        bids: allBids.length,
        active: products.filter((p) => p.status === "active").length,
        awaitingPayment: products.filter((p) => p.status === "awaiting_payment").length,
        sold: products.filter((p) => p.status === "sold").length,
        soldValueCents: products
          .filter((p) => p.status === "sold")
          .reduce((sum, p) => sum + (p.final_price_cents ?? 0), 0),
        pending: products.filter((p) => p.status === "pending").length,
        commissionTotalCents: allCommissions.reduce((sum, c) => sum + c.commission_cents, 0),
        sellerPayoutTotalCents: allCommissions.reduce((sum, c) => sum + c.seller_net_cents, 0),
      },
      commissions: allCommissions.slice(0, 50).map((c) => ({
        id: c.id,
        productTitle: c.product_title,
        sellerUsername: c.seller_username,
        winnerUsername: c.winner_username,
        grossCents: c.gross_cents,
        commissionCents: c.commission_cents,
        sellerNetCents: c.seller_net_cents,
        createdAt: Number(c.created_at),
      })),
      products: products.map((p) => {
        const winner = p.winner_user_id != null ? byId.get(p.winner_user_id) : undefined;
        const leader = p.leader_user_id != null ? byId.get(p.leader_user_id) : undefined;
        const seller = p.seller_user_id != null ? byId.get(p.seller_user_id) : undefined;
        return {
          ...toProduct(p),
          winnerFullName: winner?.full_name ?? null,
          winnerEmail: winner?.email ?? null,
          winnerPhoneDigits: winner?.phone_digits ?? null,
          leaderFullName: leader?.full_name ?? null,
          sellerFullName: seller?.full_name ?? null,
          sellerEmail: seller?.email ?? null,
          sellerPhoneDigits: seller?.phone_digits ?? null,
        };
      }),
      users: allUsers.map((u) => ({
        id: u.id,
        fullName: u.full_name,
        email: u.email,
        phoneDisplay: u.phone_display,
        phoneDigits: u.phone_digits,
        username: u.username,
        createdAt: Number(u.created_at),
        bidCount: bidCountByUser.get(u.id) ?? 0,
      })),
      recentBids: allBids.slice(0, 30).map(toBid),
    };
  },

  async adminSaveProduct(sql, args) {
    await requireAdmin(sql, args.token);
    const title = text(args.title, {
      min: 2,
      max: 120,
      message: "Informe o nome do produto.",
    });
    const category = text(args.category, { min: 1, max: 60, message: "Escolha a categoria." });
    if (!CATEGORIES.includes(category)) throw new HttpError("Escolha uma categoria válida.");
    const description =
      typeof args.description === "string" ? args.description.trim().slice(0, 600) : "";
    const icon = text(args.icon || "smartphone", { min: 1, max: 30, message: "Escolha o ícone." });
    const condition =
      typeof args.condition === "string" ? args.condition.trim().slice(0, 400) : "";
    const shipping =
      typeof args.shipping === "string" ? args.shipping.trim().slice(0, 400) : "";

    let imageData;
    if (args.image) {
      const mimeType = args.image.mimeType;
      const dataBase64 = args.image.dataBase64;
      if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
        throw new HttpError("Envie uma foto JPG, PNG ou WEBP.");
      }
      if (typeof dataBase64 !== "string" || dataBase64.length > 3_500_000) {
        throw new HttpError("A foto é muito grande. Envie uma foto menor.");
      }
      imageData = `data:${mimeType};base64,${dataBase64}`;
    }

    const now = Date.now();
    const id = args.id == null ? null : Number(args.id);
    if (id != null) {
      if (!Number.isInteger(id) || id <= 0) throw new HttpError("Produto não encontrado.");
      const updated =
        imageData !== undefined
          ? await sql`UPDATE products SET title = ${title}, category = ${category},
              description = ${description}, icon = ${icon}, condition = ${condition},
              shipping = ${shipping}, image_data = ${imageData},
              updated_at = ${now} WHERE id = ${id} RETURNING id`
          : await sql`UPDATE products SET title = ${title}, category = ${category},
              description = ${description}, icon = ${icon}, condition = ${condition},
              shipping = ${shipping}, updated_at = ${now}
              WHERE id = ${id} RETURNING id`;
      if (!updated[0]) throw new HttpError("Produto não encontrado.");
      return { id };
    }
    const inserted = await sql`INSERT INTO products
      (title, category, description, icon, image_data, condition, shipping, created_at, updated_at)
      VALUES (${title}, ${category}, ${description}, ${icon}, ${imageData ?? null},
              ${condition}, ${shipping}, ${now}, ${now})
      RETURNING id`;
    if (!inserted[0]) throw new HttpError("Não foi possível cadastrar o produto.");
    return { id: inserted[0].id };
  },

  async adminProductAction(sql, args) {
    await requireAdmin(sql, args.token);
    await settle(sql);
    const productId = Number(args.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new HttpError("Produto não encontrado.");
    }
    const rows = await sql`SELECT * FROM products WHERE id = ${productId}`;
    const product = rows[0];
    if (!product) throw new HttpError("Produto não encontrado.");
    const now = Date.now();
    switch (args.action) {
      case "approve":
        await sql`UPDATE products SET status = 'active', current_price_cents = 100,
            leader_user_id = NULL, leader_username = NULL, bid_count = 0,
            ends_at = NULL, updated_at = ${now}
          WHERE id = ${product.id}`;
        break;
      case "delete":
        await sql`DELETE FROM products WHERE id = ${product.id}`;
        break;
      case "confirm_payment": {
        await sql`UPDATE products SET status = 'sold', payment_ends_at = NULL, updated_at = ${now}
          WHERE id = ${product.id}`;
        // Registra a comissão de 9% do site e o líquido (91%) do vendedor,
        // uma única vez por produto/rodada.
        const grossCents = product.final_price_cents ?? product.current_price_cents;
        const existing = await sql`SELECT id FROM commissions
          WHERE product_id = ${product.id} AND round = ${product.round}`;
        if (!existing[0] && grossCents > 0) {
          const { commissionCents, sellerNetCents } = splitCommission(grossCents);
          await sql`INSERT INTO commissions
            (product_id, product_title, round, seller_user_id, seller_username,
             winner_username, gross_cents, commission_cents, seller_net_cents, created_at)
            VALUES (${product.id}, ${product.title}, ${product.round},
                    ${product.seller_user_id}, ${product.seller_username},
                    ${product.winner_username}, ${grossCents}, ${commissionCents},
                    ${sellerNetCents}, ${now})`;
        }
        break;
      }
      case "relist":
        await sql`UPDATE products SET status = 'active', current_price_cents = 100,
            leader_user_id = NULL, leader_username = NULL, bid_count = 0,
            round = round + 1, ends_at = NULL, payment_ends_at = NULL,
            winner_user_id = NULL, winner_username = NULL, final_price_cents = NULL,
            updated_at = ${now}
          WHERE id = ${product.id}`;
        break;
      case "pause":
        await sql`UPDATE products SET status = 'paused', updated_at = ${now}
          WHERE id = ${product.id}`;
        break;
      case "resume":
        await sql`UPDATE products SET status = 'active',
            ends_at = ${product.leader_user_id ? now + BID_MS : null}, updated_at = ${now}
          WHERE id = ${product.id}`;
        break;
      default:
        throw new HttpError("Ação inválida.");
    }
    return { ok: true };
  },
};

function sendJson(res, statusCode, payload) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (typeof res.status === "function" && typeof res.json === "function") {
    res.status(statusCode).json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

export default async function handler(req, res) {
  // Diagnóstico seguro: abrir /api/actions no navegador informa SOMENTE se
  // o banco e o ADM estão configurados (true/false) — nenhum valor, nenhuma
  // senha, nenhuma URL de banco.
  if (req.method === "GET") {
    sendJson(res, 200, {
      ok: true,
      service: "Leilão Certo Oficial",
      databaseConfigured: Boolean(databaseUrl()),
      adminConfigured: adminConfigured(),
    });
    return;
  }
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Método não permitido." });
    return;
  }
  try {
    let body = req.body;
    if (typeof body === "string") body = JSON.parse(body || "{}");
    if (!body || typeof body !== "object") body = {};
    const action = body.action;
    const args = body.args && typeof body.args === "object" ? body.args : {};
    const fn = actions[action];
    if (!fn) throw new HttpError("Ação desconhecida.");
    const sql = db();
    await ensureSchema();
    const result = await fn(sql, args);
    sendJson(res, 200, { result });
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(res, error.statusCode, { error: error.message });
      return;
    }
    // Erros do banco (Neon fora do ar, URL inválida etc.) viram uma mensagem
    // clara na tela, sem vazar detalhes internos.
    const message = String(error?.message || "");
    if (/database|postgres|neon|connect|fetch failed|ENOTFOUND|ETIMEDOUT/i.test(message)) {
      sendJson(res, 503, {
        error:
          "Banco de dados não conectado ou indisponível. Na Vercel, confira em Storage se o Neon está conectado ao projeto, confira as variáveis em Settings > Environment Variables e faça um novo deploy em Deployments > Redeploy.",
      });
      return;
    }
    sendJson(res, 500, {
      error: "Algo deu errado no servidor. Tente novamente em instantes.",
    });
  }
}
