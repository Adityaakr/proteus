/**
 * Deal notifications for sellers: email, Telegram and HMAC-signed webhooks. Events go into an outbox once (unique
 * dedupe key, so a re-scanned block never notifies twice) and the reconciler tick delivers them with retries.
 *
 * Messages are informational; the chain is the record. They never carry service API keys or buyer contact details,
 * and amounts link to the explorer. Webhooks are SSRF-guarded: https only, DNS resolved and private, loopback,
 * link-local and metadata addresses refused, no redirects, 5 s timeout, response body ignored.
 */
import { createHmac, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isPrivateAddress } from "../lib/net-guard";
import { isIP } from "node:net";
import { and, asc, desc, eq, lt, notInArray } from "drizzle-orm";
import { db, schema } from "../db";
import { env } from "../env";
import { decryptSecret, encryptSecret } from "../lib/crypto";
import { HttpError } from "../lib/http";
import { id } from "../lib/ids";

export type NotifyEvent = "deal_funded" | "usage_settled" | "refund_issued" | "dispute_opened" | "dispute_resolved" | "approval_required" | "order_details" | "whatsapp_human" | "custom_request" | "order_created" | "payment_reported" | "payment_confirmed" | "test";

const TITLES: Record<NotifyEvent, string> = {
  deal_funded: "A buyer funded a deal",
  usage_settled: "Delivered usage was settled to you",
  refund_issued: "Unused balance was refunded to a buyer",
  dispute_opened: "A buyer opened a dispute",
  dispute_resolved: "A dispute was resolved",
  approval_required: "An offer needs your approval",
  order_details: "A buyer sent order details",
  whatsapp_human: "A WhatsApp buyer asked for a person",
  custom_request: "A buyer sent a custom request",
  order_created: "A buyer placed an order to pay you directly",
  payment_reported: "A buyer says they paid: check and confirm",
  payment_confirmed: "A payment to you was confirmed",
  test: "Test notification",
};

export async function enqueue(orgId: string, event: NotifyEvent, dedupeKey: string, payload: Record<string, unknown>, dealId?: string) {
  const [s] = await db.select().from(schema.notificationSettings).where(eq(schema.notificationSettings.orgId, orgId));
  if (!s || (!s.email && !s.telegramChatId && !s.webhookUrl)) return;
  await db.insert(schema.notifications).values({ id: id("ntf"), orgId, dealId, event, dedupeKey, payload }).onConflictDoNothing();
}

/* ---------------------------------------------------------------- settings */

export async function settingsView(orgId: string) {
  const [s] = await db.select().from(schema.notificationSettings).where(eq(schema.notificationSettings.orgId, orgId));
  return {
    email: s?.email ?? null,
    telegramChatId: s?.telegramChatId ?? null,
    webhookUrl: s?.webhookUrl ?? null,
    channels: { email: Boolean(env.SMTP_URL), telegram: Boolean(env.TELEGRAM_BOT_TOKEN), webhook: true },
  };
}

export async function saveSettings(orgId: string, body: { email?: string | null; telegramChatId?: string | null; webhookUrl?: string | null }) {
  const email = body.email?.trim() || null;
  if (email && !/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(email)) throw new HttpError(400, "Enter a valid email address.");
  const chat = body.telegramChatId?.trim() || null;
  if (chat && !/^-?\d{4,20}$/.test(chat)) throw new HttpError(400, "A Telegram chat id is a number (message the bot, then use the id it shows).");
  const [cur] = await db.select().from(schema.notificationSettings).where(eq(schema.notificationSettings.orgId, orgId));
  // The webhook is managed on the Developers page; a save that does not mention it keeps it as it is.
  const url = body.webhookUrl === undefined ? cur?.webhookUrl ?? null : body.webhookUrl?.trim() || null;
  if (url && url !== cur?.webhookUrl) await assertPublicHttps(url);
  let secret: string | null = null;
  let webhookSecretEnc = cur?.webhookSecretEnc ?? null;
  if (url && (!cur?.webhookUrl || cur.webhookUrl !== url || !webhookSecretEnc)) {
    secret = `whsec_${randomBytes(24).toString("hex")}`;
    webhookSecretEnc = encryptSecret(secret);
  }
  if (!url) webhookSecretEnc = null;
  await db
    .insert(schema.notificationSettings)
    .values({ orgId, email, telegramChatId: chat, webhookUrl: url, webhookSecretEnc, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.notificationSettings.orgId, set: { email, telegramChatId: chat, webhookUrl: url, webhookSecretEnc, updatedAt: new Date() } });
  // The signing secret is returned once, when created; it is stored encrypted and never shown again.
  return { ...(await settingsView(orgId)), webhookSecret: secret };
}

/* ---------------------------------------------------------------- SSRF guard */

const allowPrivate = () => env.NOTIFY_ALLOW_PRIVATE === "1" && env.NODE_ENV !== "production";

export async function assertPublicHttps(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new HttpError(400, "Webhook URL is not a valid URL.");
  }
  if (allowPrivate() && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) return u;
  if (u.protocol !== "https:") throw new HttpError(400, "Webhook URL must use https.");
  if (u.username || u.password) throw new HttpError(400, "Webhook URL must not contain credentials.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  // Checked at save and again at send. fetch resolves the name itself, so a rebinding DNS answer between the two is
  // not fully excluded; the response body is ignored, which keeps the impact to a blind POST.
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new HttpError(400, "Webhook host does not resolve.");
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new HttpError(400, "Webhook host resolves to a private or internal address.");
  return u;
}

/* ---------------------------------------------------------------- delivery */

/** X-Proteus-Signature value: HMAC-SHA256 of "<t>.<body>" with the seller's signing secret. */
export function signWebhook(secret: string, t: number, body: string): string {
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
}

export class WebhookError extends Error {
  constructor(message: string, public statusCode: number | null, public latencyMs: number) {
    super(message);
  }
}

/** POSTs one signed event. Resolves with the status and latency on 2xx; throws a WebhookError carrying both otherwise. */
async function sendWebhook(url: string, secretEnc: string, body: string): Promise<{ statusCode: number; latencyMs: number }> {
  const started = Date.now();
  let u: URL;
  try {
    u = await assertPublicHttps(url); // re-checked at send time (DNS can change after saving)
  } catch (e) {
    throw new WebhookError((e as Error).message, null, 0);
  }
  const t = Math.floor(Date.now() / 1000);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch(u, { method: "POST", redirect: "manual", signal: ctl.signal, headers: { "content-type": "application/json", "user-agent": "ProteusAI-Webhooks/1", "x-proteus-signature": signWebhook(decryptSecret(secretEnc), t, body) }, body });
    const latencyMs = Date.now() - started;
    if (r.status < 200 || r.status >= 300) throw new WebhookError(`webhook answered HTTP ${r.status}`, r.status, latencyMs);
    return { statusCode: r.status, latencyMs };
  } catch (e) {
    if (e instanceof WebhookError) throw e;
    const latencyMs = Date.now() - started;
    throw new WebhookError((e as Error).name === "AbortError" ? "no answer within 5 s" : `could not reach the webhook: ${String((e as Error).message).slice(0, 120)}`, null, latencyMs);
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------------------------------------------------------- webhook delivery log */

/** How many recent deliveries each seller keeps. */
export const DELIVERY_LOG_SIZE = 50;

async function logDelivery(orgId: string, entry: { event: string; url: string; notificationId?: string | null; ok: boolean; statusCode: number | null; latencyMs: number; error: string | null }) {
  try {
    await db.insert(schema.webhookDeliveries).values({ id: id("whd"), orgId, event: entry.event, notificationId: entry.notificationId ?? null, url: entry.url, ok: entry.ok, statusCode: entry.statusCode, latencyMs: entry.latencyMs, error: entry.error?.slice(0, 300) ?? null });
    const keep = db.select({ id: schema.webhookDeliveries.id }).from(schema.webhookDeliveries).where(eq(schema.webhookDeliveries.orgId, orgId)).orderBy(desc(schema.webhookDeliveries.createdAt)).limit(DELIVERY_LOG_SIZE);
    await db.delete(schema.webhookDeliveries).where(and(eq(schema.webhookDeliveries.orgId, orgId), notInArray(schema.webhookDeliveries.id, keep)));
  } catch (e) {
    console.error("[notify] delivery log", String((e as Error).message).slice(0, 120));
  }
}

/** Sends one webhook event and records the attempt in the delivery log. Returns the error text, or null when delivered. */
async function deliverWebhook(orgId: string, url: string, secretEnc: string, event: string, body: string, notificationId?: string | null): Promise<{ error: string | null; statusCode: number | null; latencyMs: number }> {
  try {
    const r = await sendWebhook(url, secretEnc, body);
    await logDelivery(orgId, { event, url, notificationId, ok: true, statusCode: r.statusCode, latencyMs: r.latencyMs, error: null });
    return { error: null, statusCode: r.statusCode, latencyMs: r.latencyMs };
  } catch (e) {
    const w = e instanceof WebhookError ? e : new WebhookError((e as Error).message, null, 0);
    await logDelivery(orgId, { event, url, notificationId, ok: false, statusCode: w.statusCode, latencyMs: w.latencyMs, error: w.message });
    return { error: w.message, statusCode: w.statusCode, latencyMs: w.latencyMs };
  }
}

async function sendTelegram(chatId: string, text: string) {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }) });
  if (!r.ok) throw new Error(`telegram HTTP ${r.status}`);
}

let mailer: { sendMail: (o: Record<string, unknown>) => Promise<unknown> } | null = null;
async function sendEmail(to: string, subject: string, text: string) {
  if (!mailer) {
    const nm = await import("nodemailer");
    mailer = nm.createTransport(env.SMTP_URL!) as unknown as typeof mailer;
  }
  await mailer!.sendMail({ from: env.NOTIFY_FROM, to, subject, text });
}

function render(event: NotifyEvent, p: Record<string, unknown>) {
  const lines = [TITLES[event]];
  if (p.amountUsdc) lines.push(`Amount: ${p.amountUsdc} USDC`);
  if (typeof p.amountText === "string") lines.push(`Amount: ${p.amountText}`);
  if (p.order) lines.push(`Order: ${p.order}`);
  if (p.deal) lines.push(`Deal: ${p.deal}`);
  if (p.product) lines.push(`Product: ${p.product}`);
  if (p.explorer) lines.push(`On chain: ${p.explorer}`);
  if (p.link) lines.push(`Open: ${p.link}`);
  const direct = event === "order_created" || event === "payment_reported" || event === "payment_confirmed";
  lines.push("", direct ? "Informational only; check your bank or gateway account before you ship." : "Informational only; the Arc chain is the record.");
  return lines.join("\n");
}

type Row = typeof schema.notifications.$inferSelect;

/** Sends one outbox row on every configured channel; records the outcome. Returns the channel errors (empty = sent). */
async function deliver(n: Row): Promise<string[]> {
  const [s] = await db.select().from(schema.notificationSettings).where(eq(schema.notificationSettings.orgId, n.orgId));
  const payload = n.payload as Record<string, unknown>;
  const text = render(n.event as NotifyEvent, payload);
  const errors: string[] = [];
  if (s?.webhookUrl && s.webhookSecretEnc) {
    const w = await deliverWebhook(n.orgId, s.webhookUrl, s.webhookSecretEnc, n.event, JSON.stringify({ id: n.id, event: n.event, createdAt: n.createdAt, data: payload }), n.id);
    if (w.error) errors.push(`webhook: ${w.error}`);
  }
  if (s?.telegramChatId && env.TELEGRAM_BOT_TOKEN) await sendTelegram(s.telegramChatId, text).catch((e) => errors.push(`telegram: ${(e as Error).message}`));
  if (s?.email && env.SMTP_URL) await sendEmail(s.email, `Proteus AI: ${TITLES[n.event as NotifyEvent]}`, text).catch((e) => errors.push(`email: ${(e as Error).message}`));
  const failed = errors.length > 0;
  await db
    .update(schema.notifications)
    .set({ status: failed && n.attempts + 1 < 5 ? "pending" : failed ? "failed" : "sent", attempts: n.attempts + 1, error: failed ? errors.join("; ").slice(0, 500) : null, sentAt: failed ? null : new Date() })
    .where(eq(schema.notifications.id, n.id));
  return errors;
}

/** Delivers pending notifications; called after each reconciler tick. Up to 5 attempts each. */
export async function drainOutbox(limit = 20): Promise<number> {
  const rows = await db.select().from(schema.notifications).where(and(eq(schema.notifications.status, "pending"), lt(schema.notifications.attempts, 5))).orderBy(asc(schema.notifications.createdAt)).limit(limit);
  let sent = 0;
  for (const n of rows) if (!(await deliver(n)).length) sent++;
  return sent;
}

/** Sends a sample notification to this seller's channels right away and reports each channel's result. */
export async function sendTest(orgId: string) {
  const [s] = await db.select().from(schema.notificationSettings).where(eq(schema.notificationSettings.orgId, orgId));
  if (!s || (!s.email && !s.telegramChatId && !s.webhookUrl)) throw new HttpError(400, "Add an email, Telegram chat or webhook first.");
  const [row] = await db.insert(schema.notifications).values({ id: id("ntf"), orgId, event: "test", dedupeKey: `test:${orgId}:${Date.now()}`, payload: { deal: "example", amountUsdc: "1.000000", link: `${env.WEB_ORIGIN}/app/sell` } }).returning();
  const errors = await deliver(row!);
  if (errors.length) await db.update(schema.notifications).set({ status: "failed" }).where(eq(schema.notifications.id, row!.id)); // no background retries for a test
  return { ok: errors.length === 0, errors };
}

/* ---------------------------------------------------------------- webhook management (Developers page) */

/** The events a seller webhook receives, in the order the Developers page lists them. */
export const WEBHOOK_EVENTS: { event: Exclude<NotifyEvent, "test">; title: string }[] = (Object.keys(TITLES) as NotifyEvent[]).filter((e): e is Exclude<NotifyEvent, "test"> => e !== "test").map((event) => ({ event, title: TITLES[event] }));

const newWebhookSecret = () => `whsec_${randomBytes(24).toString("hex")}`;

export async function webhookView(orgId: string) {
  const [s] = await db.select().from(schema.notificationSettings).where(eq(schema.notificationSettings.orgId, orgId));
  const deliveries = await db.select().from(schema.webhookDeliveries).where(eq(schema.webhookDeliveries.orgId, orgId)).orderBy(desc(schema.webhookDeliveries.createdAt)).limit(DELIVERY_LOG_SIZE);
  return {
    url: s?.webhookUrl ?? null,
    hasSecret: Boolean(s?.webhookSecretEnc),
    events: WEBHOOK_EVENTS,
    signature: "X-Proteus-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of \"<t>.<raw body>\" with your signing secret>",
    deliveries: deliveries.map((d) => ({ id: d.id, at: d.createdAt, event: d.event, ok: d.ok, statusCode: d.statusCode, latencyMs: d.latencyMs, error: d.error })),
  };
}

/**
 * Sets or clears the webhook URL. A first URL gets a new signing secret, returned once as `secret`; changing the URL
 * keeps the existing secret so a receiver that already verifies signatures keeps working.
 */
export async function setWebhookUrl(orgId: string, raw: string | null) {
  const url = raw?.trim() || null;
  if (url) await assertPublicHttps(url);
  const [cur] = await db.select().from(schema.notificationSettings).where(eq(schema.notificationSettings.orgId, orgId));
  let secret: string | null = null;
  let webhookSecretEnc = url ? cur?.webhookSecretEnc ?? null : null;
  if (url && !webhookSecretEnc) {
    secret = newWebhookSecret();
    webhookSecretEnc = encryptSecret(secret);
  }
  await db
    .insert(schema.notificationSettings)
    .values({ orgId, webhookUrl: url, webhookSecretEnc, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.notificationSettings.orgId, set: { webhookUrl: url, webhookSecretEnc, updatedAt: new Date() } });
  return { ...(await webhookView(orgId)), secret };
}

/** Replaces the signing secret. The new one is returned once; deliveries are signed with it from now on. */
export async function rotateWebhookSecret(orgId: string) {
  const [cur] = await db.select().from(schema.notificationSettings).where(eq(schema.notificationSettings.orgId, orgId));
  if (!cur?.webhookUrl) throw new HttpError(400, "Add a webhook URL first.");
  const secret = newWebhookSecret();
  await db.update(schema.notificationSettings).set({ webhookSecretEnc: encryptSecret(secret), updatedAt: new Date() }).where(eq(schema.notificationSettings.orgId, orgId));
  return { ...(await webhookView(orgId)), secret };
}

/** The body of a sample event: the same envelope real events use, clearly marked as a test. */
export function sampleWebhookEvent(now = new Date()) {
  return { id: id("evt_test"), event: "test", createdAt: now.toISOString(), test: true, data: { deal: "example", amountUsdc: "1.000000", link: `${env.WEB_ORIGIN}/app/sell` } };
}

/** Sends one signed sample event to the webhook only, records it in the delivery log and reports the result. */
export async function sendWebhookTest(orgId: string) {
  const [s] = await db.select().from(schema.notificationSettings).where(eq(schema.notificationSettings.orgId, orgId));
  if (!s?.webhookUrl || !s.webhookSecretEnc) throw new HttpError(400, "Add a webhook URL first.");
  const r = await deliverWebhook(orgId, s.webhookUrl, s.webhookSecretEnc, "test", JSON.stringify(sampleWebhookEvent()));
  return { ok: r.error === null, statusCode: r.statusCode, latencyMs: r.latencyMs, error: r.error };
}

/* ---------------------------------------------------------------- the buyer's own channels (per deal) */

/** Which channels this server can deliver to; the deal page shows only these. */
export const channelsAvailable = () => ({ email: Boolean(env.SMTP_URL), telegram: Boolean(env.TELEGRAM_BOT_TOKEN), webhook: true });

/**
 * Sends one message to a buyer's channels right away (order updates to a shopper, new customer requests to a
 * business). Each channel is tried twice; a failure is logged with the channel name only, never the content.
 */
export async function sendToChannels(target: { email?: string | null; telegramChatId?: string | null; webhookUrl?: string | null; webhookSecretEnc?: string | null }, subject: string, text: string, payload: Record<string, unknown>) {
  const jobs: [string, () => Promise<void>][] = [];
  if (target.email && env.SMTP_URL) jobs.push(["email", () => sendEmail(target.email!, subject, text)]);
  if (target.telegramChatId && env.TELEGRAM_BOT_TOKEN) jobs.push(["telegram", () => sendTelegram(target.telegramChatId!, `${subject}\n\n${text}`)]);
  if (target.webhookUrl && target.webhookSecretEnc) jobs.push(["webhook", async () => void (await sendWebhook(target.webhookUrl!, target.webhookSecretEnc!, JSON.stringify({ event: payload.event, subject, ...payload, at: new Date().toISOString() })))]);
  await Promise.all(
    jobs.map(async ([name, run]) => {
      for (let i = 0; i < 2; i++) {
        try {
          await run();
          return;
        } catch (e) {
          if (i === 1) console.error(`[notify] buyer ${name} delivery failed: ${String((e as Error).message).slice(0, 120)}`);
        }
      }
    }),
  );
}
