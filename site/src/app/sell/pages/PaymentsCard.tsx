/**
 * Seller settings, "How you get paid": rupees to the seller's own UPI ID or its own Razorpay or Cashfree account,
 * overseas buyers through its own international account, and USDC for global buyers and AI agents. Proteus never
 * receives or holds the money. Turning USDC on makes the owner a wallet silently when it has none.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe2, IndianRupee, Landmark, Link2, Unplug } from "lucide-react";
import { ApiError, api, qk } from "../../lib/api";
import type { GatewayProvider, IntlProvider, PaymentSettings, PaymentSettingsPatch } from "../../lib/types";
import { ActionButton, Card, MonoValue, Notice, StatusTag } from "../../seller/kit";
import { Field } from "../../ui/Field";
import { errorMessage } from "../../seller/transport";
import { useAuth } from "../v1";
import s from "../sell.module.css";

const GATEWAYS: { id: GatewayProvider; name: string; keyLabel: string; secretLabel: string; keyHint: string }[] = [
  { id: "razorpay", name: "Razorpay", keyLabel: "Key ID", secretLabel: "Key secret", keyHint: "Razorpay Dashboard > Account & Settings > API keys" },
  { id: "cashfree", name: "Cashfree", keyLabel: "App ID (client id)", secretLabel: "Secret key", keyHint: "Cashfree Dashboard > Developers > API keys" },
];
const INTL: { id: IntlProvider; label: string }[] = [
  { id: "skydo", label: "Skydo" },
  { id: "paypal", label: "PayPal" },
  { id: "razorpay", label: "Razorpay international" },
  { id: "cashfree", label: "Cashfree international" },
  { id: "wise", label: "Wise" },
  { id: "bank", label: "Bank transfer (SWIFT)" },
  { id: "other", label: "Other" },
];

type Draft = { region: "IN" | "GLOBAL"; inr: boolean; upiVpa: string; upiName: string; advancePct: string; intl: boolean; intlProvider: IntlProvider | ""; intlUrl: string; intlInstructions: string; usdc: boolean };

function draftOf(v: PaymentSettings): Draft {
  const p = v.payments;
  return {
    region: p.region,
    inr: p.inr.enabled,
    upiVpa: p.inr.upiVpa ?? "",
    upiName: p.inr.upiName ?? "",
    advancePct: String(p.inr.advancePct ?? 100),
    intl: p.international.enabled,
    intlProvider: p.international.provider ?? "",
    intlUrl: p.international.url ?? "",
    intlInstructions: p.international.instructions ?? "",
    usdc: p.usdc.enabled,
  };
}

function patchOf(d: Draft): PaymentSettingsPatch {
  return {
    region: d.region,
    inr: { enabled: d.inr, upiVpa: d.upiVpa.trim(), upiName: d.upiName.trim(), advancePct: Number(d.advancePct) || 100 },
    international: { enabled: d.intl, provider: d.intlProvider, url: d.intlUrl.trim(), instructions: d.intlInstructions.trim() },
    usdc: { enabled: d.usdc },
  };
}

export function PaymentsCard({ locked }: { locked: boolean }) {
  const qc = useQueryClient();
  const auth = useAuth();
  const q = useQuery({ queryKey: qk.paymentSettings, queryFn: () => api.app.paymentSettings(), retry: false });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const settle = (v: PaymentSettings) => {
    qc.setQueryData(qk.paymentSettings, v);
    void qc.invalidateQueries({ queryKey: qk.me });
  };
  const save = useMutation({
    mutationFn: async (d: Draft) => {
      try {
        return await api.app.savePaymentSettings(patchOf(d));
      } catch (e) {
        // USDC needs a payout wallet: make one silently (no seed phrase, no extension), then save again.
        if (e instanceof ApiError && e.status === 409 && (e.body as { details?: { code?: string } } | undefined)?.details?.code === "wallet_required") {
          setNote("Setting up your USDC wallet…");
          await auth.ensureWallet();
          return api.app.savePaymentSettings(patchOf(d));
        }
        throw e;
      }
    },
    onSuccess: (v) => {
      settle(v);
      setDraft(null);
      setNote(null);
    },
    onError: () => setNote(null),
  });

  if (q.isPending) return <Card title="How you get paid"><p className="body3">Loading…</p></Card>;
  if (q.error || !q.data) return <Card title="How you get paid"><Notice tone="danger">{errorMessage(q.error)}</Notice></Card>;
  const v = q.data;
  const d = draft ?? draftOf(v);
  const set = (patch: Partial<Draft>) => setDraft({ ...d, ...patch });
  const on = [v.accepted.inr && "Rupees", v.accepted.international && "International", v.accepted.usdc && "USDC"].filter(Boolean) as string[];

  return (
    <Card
      title="How you get paid"
      subtitle="Buyers pay you directly, to your own accounts. Proteus never receives or holds your money."
      actions={<StatusTag tone={on.length ? "success" : "warn"} label={on.length ? on.join(" · ") : "Not set up"} />}
    >
      <fieldset className={s.fields} disabled={locked} style={{ border: 0, padding: 0, margin: 0 }}>
        {v.payments.inr.enabled && !v.accepted.inr && <Notice tone="warn" title="Add your UPI ID to accept rupees">Buyers cannot pay you in rupees until your UPI ID is set below, or Razorpay or Cashfree is connected.</Notice>}
        {!v.configured && <Notice tone="info">You take USDC today. Add rupees or an international option below; USDC keeps working.</Notice>}

        <div className={s.row}>
          <span className={s.hint}>Where you sell</span>
          <label className={s.row}><input type="radio" name="region" checked={d.region === "IN"} onChange={() => set({ region: "IN" })} /> India</label>
          <label className={s.row}><input type="radio" name="region" checked={d.region === "GLOBAL"} onChange={() => set({ region: "GLOBAL" })} /> Outside India</label>
        </div>

        {/* Rupees */}
        <section className={s.fields} aria-labelledby="pay-inr">
          <label className={s.row}>
            <input type="checkbox" checked={d.inr} onChange={(e) => set({ inr: e.target.checked })} />
            <IndianRupee size={16} aria-hidden />
            <strong id="pay-inr">Rupees (UPI, cards, netbanking)</strong>
          </label>
          {d.inr && (
            <>
              <div className={s.row} style={{ alignItems: "flex-start" }}>
                <Field label="Your UPI ID" value={d.upiVpa} onChange={(e) => set({ upiVpa: e.target.value })} placeholder="yourshop@okhdfcbank" autoComplete="off" hint="Buyers scan a QR or tap to pay this ID, with the amount and reference filled in." />
                <Field label="Name on the UPI ID" value={d.upiName} onChange={(e) => set({ upiName: e.target.value })} placeholder="Shoonya Prints" />
              </div>
              <Field label="Advance asked first (%)" value={d.advancePct} onChange={(e) => set({ advancePct: e.target.value.replace(/[^\d]/g, "").slice(0, 3) })} inputMode="numeric" hint="100 asks for the whole amount. 30 asks for 30% first; you request the balance from the order when you are ready." />
            </>
          )}
        </section>

        {/* International */}
        <section className={s.fields} aria-labelledby="pay-intl">
          <label className={s.row}>
            <input type="checkbox" checked={d.intl} onChange={(e) => set({ intl: e.target.checked })} />
            <Globe2 size={16} aria-hidden />
            <strong id="pay-intl">Buyers outside India</strong>
          </label>
          {d.intl && (
            <>
              <label className={s.fields}>
                <span className={s.hint}>Your international collection account</span>
                <select value={d.intlProvider} onChange={(e) => set({ intlProvider: e.target.value as IntlProvider | "" })}>
                  <option value="">Choose…</option>
                  {INTL.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
              </label>
              <Field label="Payment link (https)" value={d.intlUrl} onChange={(e) => set({ intlUrl: e.target.value })} placeholder="https://pay.skydo.com/yourshop" inputMode="url" />
              <Field label="Or instructions (bank details, what to write in the note)" multiline rows={3} value={d.intlInstructions} onChange={(e) => set({ intlInstructions: e.target.value })} />
              <p className={s.hint}>Overseas buyers pay the order in US dollars through this account, then tell you their payment reference.</p>
            </>
          )}
        </section>

        {/* USDC */}
        <section className={s.fields} aria-labelledby="pay-usdc">
          <label className={s.row}>
            <input type="checkbox" checked={d.usdc} onChange={(e) => set({ usdc: e.target.checked })} />
            <Landmark size={16} aria-hidden />
            <strong id="pay-usdc">USDC, for buyers anywhere and AI agents</strong>
          </label>
          <p className={s.hint}>Buyers prepay into escrow and you are paid as you deliver. Turning it on sets up a USDC wallet for you; there is nothing to install or write down.</p>
          {v.payee && (
            <span className={s.row}><span className={s.hint}>Payouts go to</span><MonoValue value={v.payee} short copy label="USDC payout address" /></span>
          )}
          {v.payments.usdc.enabled && !v.accepted.usdc && v.accepted.usdcReason && <Notice tone="warn">{v.accepted.usdcReason}</Notice>}
        </section>

        {note && <Notice tone="info">{note}</Notice>}
        {save.isError && <Notice tone="danger">{errorMessage(save.error)}</Notice>}
        {save.isSuccess && draft === null && <Notice tone="success">Saved. Buyers see these options on your offers now.</Notice>}
        <div className={s.row}>
          <ActionButton onClick={() => save.mutate(d)} loading={save.isPending} loadingLabel="Saving" disabled={draft === null || locked}>Save payment options</ActionButton>
        </div>
      </fieldset>

      <div className={s.fields} style={{ marginTop: 20 }}>
        <strong>Your payment gateway (optional)</strong>
        <p className={s.hint}>
          Connect your own Razorpay or Cashfree account so buyers can pay by card, UPI or netbanking and the payment confirms by itself. Payments land in your gateway account.{" "}
          {v.gatewayMode === "test" ? "This is the test site: use your test keys." : "Use your live keys."}
        </p>
        {GATEWAYS.map((g) => (
          <GatewayRow key={g.id} gw={g} settings={v} locked={locked} onChange={settle} />
        ))}
      </div>
      {locked && <Notice tone="info">The example seller's payment options are fixed. Sign in as your own seller to set yours.</Notice>}
    </Card>
  );
}

function GatewayRow({ gw, settings, locked, onChange }: { gw: (typeof GATEWAYS)[number]; settings: PaymentSettings; locked: boolean; onChange: (v: PaymentSettings) => void }) {
  const conn = settings.gateways.find((x) => x.provider === gw.id);
  const [open, setOpen] = useState(false);
  const [keyId, setKeyId] = useState("");
  const [secret, setSecret] = useState("");
  const [hook, setHook] = useState("");
  const connect = useMutation({
    mutationFn: () => api.app.connectGateway(gw.id, { keyId: keyId.trim(), secret: secret.trim(), ...(gw.id === "razorpay" ? { webhookSecret: hook.trim() } : { mode: settings.gatewayMode }) }),
    onSuccess: (v) => {
      onChange(v);
      setOpen(false);
      setKeyId("");
      setSecret("");
      setHook("");
    },
  });
  const disconnect = useMutation({ mutationFn: () => api.app.disconnectGateway(gw.id), onSuccess: onChange });

  if (conn) {
    return (
      <div className={s.fields} style={{ padding: 12, borderRadius: 10, boxShadow: "inset 0 0 0 1px var(--c-dark-10)" }}>
        <span className={s.row}>
          <Link2 size={15} aria-hidden /> <strong>{gw.name}</strong> <StatusTag tone="success" label={`Connected · ${conn.mode} keys`} /> <span className={s.hint}>{conn.keyId}</span>
        </span>
        <span className={s.hint}>Webhook URL: add it in {gw.name} so paid links confirm on their own{gw.id === "razorpay" ? " (event payment_link.paid, with the webhook secret you gave)" : " (payment link events)"}.</span>
        <MonoValue value={conn.webhookUrl} copy label={`${gw.name} webhook URL`} />
        {disconnect.isError && <Notice tone="danger">{errorMessage(disconnect.error)}</Notice>}
        <div className={s.row}>
          <ActionButton variant="secondary" size="sm" onClick={() => setOpen(true)} disabled={locked}>Replace keys</ActionButton>
          <ActionButton variant="danger" size="sm" onClick={() => disconnect.mutate()} loading={disconnect.isPending} loadingLabel="Disconnecting" disabled={locked} iconLeft={<Unplug size={14} />}>Disconnect</ActionButton>
        </div>
        {open && keyForm()}
      </div>
    );
  }
  return (
    <div className={s.fields}>
      {!open ? (
        <div className={s.row}><ActionButton variant="secondary" size="sm" onClick={() => setOpen(true)} disabled={locked}>Connect {gw.name}</ActionButton></div>
      ) : (
        keyForm()
      )}
    </div>
  );

  function keyForm() {
    return (
      <form className={s.fields} onSubmit={(e) => { e.preventDefault(); connect.mutate(); }} noValidate>
        <span className={s.hint}>{gw.keyHint}. Keys are checked with {gw.name}, stored encrypted and never shown again.</span>
        <div className={s.row} style={{ alignItems: "flex-start" }}>
          <Field label={gw.keyLabel} value={keyId} onChange={(e) => setKeyId(e.target.value)} autoComplete="off" placeholder={gw.id === "razorpay" ? (settings.gatewayMode === "test" ? "rzp_test_…" : "rzp_live_…") : ""} />
          <Field label={gw.secretLabel} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="new-password" />
        </div>
        {gw.id === "razorpay" && <Field label="Webhook secret (you choose it when adding the webhook)" type="password" value={hook} onChange={(e) => setHook(e.target.value)} autoComplete="new-password" />}
        {connect.isError && <Notice tone="danger">{errorMessage(connect.error)}</Notice>}
        <div className={s.row}>
          <ActionButton type="submit" size="sm" loading={connect.isPending} loadingLabel="Checking the keys" disabled={!keyId.trim() || !secret.trim() || (gw.id === "razorpay" && !hook.trim())}>Connect</ActionButton>
          <ActionButton variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</ActionButton>
        </div>
      </form>
    );
  }
}
