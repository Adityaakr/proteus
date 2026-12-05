/**
 * /pay/:publicId: the buyer pays an order straight to the seller. Rupees by UPI (QR code or the UPI app, with the
 * amount and reference filled in) or through the seller's own Razorpay or Cashfree checkout; overseas buyers through
 * the seller's own international link. After paying by UPI the buyer can give the reference its app shows, and the
 * seller confirms it. Proteus never receives the money.
 */
import { useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CreditCard, ExternalLink, Smartphone } from "lucide-react";
import { api, errorMessage, qk } from "../lib/api";
import type { BuyerOrder, GatewayProvider } from "../lib/types";
import { Qr } from "../wallet/QrCode";
import { ActionButton } from "../ui/ActionButton";
import { Field } from "../ui/Field";
import { LoadingCard } from "../ui/Skeleton";
import { CopyButton, Notice } from "../ui/misc";
import { StatusTag } from "../ui/StatusTag";
import { GATEWAY_LABELS, INTL_LABELS, PayFrame, savedBuyer, when } from "./common";
import p from "./pay.module.css";

const STATUS: Record<BuyerOrder["status"], { label: string; tone: "info" | "success" | "warn" | "neutral" }> = {
  awaiting_payment: { label: "Awaiting payment", tone: "warn" },
  part_paid: { label: "Part paid", tone: "info" },
  paid: { label: "Paid", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
const KIND: Record<string, string> = { full: "Payment", advance: "Advance", balance: "Balance" };

export default function PayOrder() {
  const { publicId = "" } = useParams();
  const q = useQuery({
    queryKey: qk.payOrder(publicId),
    queryFn: () => api.payOrder(publicId),
    retry: false,
    // Check for the seller's confirmation (or a gateway's) while the buyer waits on this page.
    refetchInterval: (query) => (query.state.data && ["paid", "cancelled"].includes(query.state.data.status) ? false : 15_000),
  });

  if (q.isPending) return <PayFrame><LoadingCard label="Loading your payment" /></PayFrame>;
  if (q.error || !q.data) return <PayFrame><Notice tone="danger" title="This payment page could not be opened">{q.error ? errorMessage(q.error) : "Check the link."}</Notice></PayFrame>;
  const o = q.data;
  const st = STATUS[o.status];
  const due = o.requests.filter((r) => r.status === "open" || r.status === "reported");
  const done = o.requests.filter((r) => r.status === "paid");

  return (
    <PayFrame aside={<StatusTag tone={st.tone} label={st.label} />}>
      <div className={p.head}>
        <p className={p.eyebrow}>Pay {o.seller.name}</p>
        <h1 className={p.title}>{o.summary.product}</h1>
        <p className={p.lede}>{o.summary.tier} · {o.summary.units} {o.summary.unitLabel}</p>
        <div className={p.spread}>
          <span className={p.total}>{o.totalText}</span>
          {o.paid !== "0" && <span className={p.lede}>{o.paidText} paid</span>}
        </div>
      </div>

      {o.status === "paid" && <Notice tone="success" title="Paid in full">{o.seller.name} has your payment. They will take it from here.</Notice>}
      {o.status === "cancelled" && <Notice tone="neutral" title="This order was cancelled">Ask the seller's agent for a fresh offer if you still want it.</Notice>}

      {due.map((r) => <RequestCard key={r.id} order={o} req={r} />)}

      {done.length > 0 && (
        <section className={p.section}>
          <h2 className={p.h2}>Paid</h2>
          {done.map((r) => (
            <div key={r.id} className={p.spread}>
              <span className={p.lede}><CheckCircle2 size={14} strokeWidth={2} aria-hidden /> {KIND[r.kind] ?? "Payment"} {r.amountText}{r.paidVia ? ` by ${r.paidVia}` : ""}</span>
              {r.paidAt && <span className={p.fine}>{when(r.paidAt)}</span>}
            </div>
          ))}
        </section>
      )}

      {o.timeline.length > 0 && (
        <section className={p.section}>
          <h2 className={p.h2}>What happened</h2>
          <ol className={p.timeline}>
            {o.timeline.map((t, i) => (
              <li key={i}><time dateTime={t.at}>{when(t.at)}</time><span>{t.text}</span></li>
            ))}
          </ol>
        </section>
      )}
      <p className={p.fine}>{o.note}</p>
    </PayFrame>
  );
}

function RequestCard({ order, req }: { order: BuyerOrder; req: BuyerOrder["requests"][number] }) {
  const qc = useQueryClient();
  const [ref, setRef] = useState("");
  const [phone, setPhone] = useState(() => savedBuyer().phone ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reported = req.status === "reported";
  const intl = order.international;

  const report = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("report");
    setError(null);
    try {
      const next = await api.reportPayment(order.id, req.id, ref.trim());
      qc.setQueryData(qk.payOrder(order.id), next);
      setRef("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  const checkout = async (provider: GatewayProvider) => {
    setBusy(provider);
    setError(null);
    try {
      const { url } = await api.gatewayCheckout(order.id, req.id, { provider, ...(phone.trim() ? { phone: phone.trim() } : {}) });
      window.location.assign(url);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  };

  return (
    <section className={p.request} aria-label={`${KIND[req.kind] ?? "Payment"} of ${req.amountText}`}>
      <div className={p.spread}>
        <h2 className={p.h2}>{KIND[req.kind] ?? "Payment"} due: {req.amountText}</h2>
        <span className={p.row}><span className={p.fine}>Reference</span><span className={p.mono}>{req.reference}</span><CopyButton value={req.reference} label="Copy the payment reference" /></span>
      </div>
      {req.rejection && <Notice tone="warn" title="The seller could not find that payment">{req.rejection}</Notice>}
      {reported && <Notice tone="info" title="Thanks, we told the seller">They will confirm once the money shows in their account. This page updates by itself.</Notice>}

      {req.upi && (
        <div className={p.upi}>
          <Qr value={req.upi.link} className={p.qr} />
          <div className={p.upiText}>
            <span className={p.lede}>Scan with any UPI app (GPay, PhonePe, Paytm, your bank), or open your UPI app on this phone. The amount and reference are filled in.</span>
            <ActionButton href={req.upi.link} size="md" iconLeft={<Smartphone size={15} strokeWidth={2} />}>
              Pay {req.amountText} in your UPI app
            </ActionButton>
            <span className={p.row}><span className={p.fine}>UPI ID</span><span className={p.mono}>{req.upi.vpa}</span><CopyButton value={req.upi.vpa} label="Copy the UPI ID" /><span className={p.fine}>{req.upi.name}</span></span>
          </div>
        </div>
      )}

      {req.checkoutUrl ? (
        <ActionButton href={req.checkoutUrl} size="md" variant={req.upi ? "secondary" : "primary"} iconLeft={<CreditCard size={15} strokeWidth={2} />}>
          Continue to your payment
        </ActionButton>
      ) : (
        req.gateways.length > 0 && (
          <div className={p.form}>
            {req.gateways.includes("cashfree") && <Field label="Your phone (for Cashfree)" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" />}
            <div className={p.row}>
              {req.gateways.map((g) => (
                <ActionButton key={g} size="md" variant={req.upi ? "secondary" : "primary"} onClick={() => void checkout(g)} loading={busy === g} loadingLabel="Opening checkout" disabled={busy != null && busy !== g} iconLeft={<CreditCard size={15} strokeWidth={2} />}>
                  Pay by card, UPI or netbanking ({GATEWAY_LABELS[g] ?? g})
                </ActionButton>
              ))}
            </div>
            <p className={p.fine}>Paid through the gateway, it confirms on its own.</p>
          </div>
        )
      )}

      {intl && (
        <div className={p.form}>
          {intl.url && (
            <ActionButton href={intl.url} newTab size="md" iconLeft={<ExternalLink size={15} strokeWidth={2} />}>
              Pay {req.amountText} with {INTL_LABELS[intl.provider ?? "other"] ?? "the seller's payment link"}
            </ActionButton>
          )}
          {intl.instructions && <p className={p.lede} style={{ whiteSpace: "pre-line" }}>{intl.instructions}</p>}
          <p className={p.fine}>Put the reference <span className={p.mono}>{req.reference}</span> in the payment note so the seller can match it.</p>
        </div>
      )}

      {(req.upi || intl) && !reported && (
        <>
          <hr className={p.divider} />
          <form className={p.form} onSubmit={report} noValidate>
            <Field label="Already paid? Enter the reference your app shows (UPI: the 12-digit UTR)" value={ref} onChange={(e) => { setRef(e.target.value); setError(null); }} placeholder="412345678901" autoComplete="off" />
            <ActionButton type="submit" size="md" variant="secondary" loading={busy === "report"} loadingLabel="Sending" disabled={ref.trim().length < 6}>
              I've paid
            </ActionButton>
          </form>
        </>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
    </section>
  );
}
