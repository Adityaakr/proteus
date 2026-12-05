/**
 * One direct-payment order: the buyer, each payment request with the reference the buyer reported, and the audit
 * trail. The seller confirms a payment it sees in its account (or rejects a report it cannot find), asks for the
 * balance after an advance, or cancels an unpaid order.
 */
import { useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ActionButton, Card, KeyValue, MonoValue, Notice, StatusTag } from "../kit";
import { QueryView } from "../parts/QueryView";
import { PageHeader } from "../parts/PageHeader";
import { dateTime } from "../format";
import { errorMessage } from "../transport";
import { api, qk } from "../../lib/api";
import type { PaidVia, SellerOrder } from "../../lib/types";
import { Field } from "../../ui/Field";
import { ORDER_STATUS } from "./Orders";
import s from "../seller.module.css";

const VIA: { id: PaidVia; label: string }[] = [
  { id: "upi", label: "UPI" },
  { id: "bank", label: "Bank transfer" },
  { id: "card", label: "Card" },
  { id: "cash", label: "Cash" },
  { id: "international", label: "International payment" },
  { id: "other", label: "Other" },
];
const KIND: Record<string, string> = { full: "Payment", advance: "Advance", balance: "Balance" };
const REQ_TONE: Record<string, "warn" | "info" | "success" | "neutral"> = { open: "neutral", reported: "warn", paid: "success", cancelled: "neutral" };
const REQ_LABEL: Record<string, string> = { open: "Not paid yet", reported: "Buyer says paid", paid: "Paid", cancelled: "Cancelled" };
const EVENT_LABEL: Record<string, string> = {
  order_created: "Order placed",
  currency_changed: "Buyer switched currency",
  payment_reported: "Buyer reported paying",
  report_rejected: "You could not find the payment",
  payment_confirmed: "Payment confirmed",
  balance_requested: "Balance requested",
  order_cancelled: "Order cancelled",
  gateway_link_created: "Gateway payment link opened",
  gateway_amount_mismatch: "Gateway paid a different amount (not applied)",
  gateway_other_currency: "Gateway paid in another currency (not applied)",
};

export default function OrderDetail() {
  const { id = "" } = useParams();
  const q = useQuery({ queryKey: qk.order(id), queryFn: () => api.app.order(id), refetchInterval: 20_000 });
  return (
    <div className={s.page}>
      <QueryView q={q} label="the order">{(o) => <OrderView o={o} />}</QueryView>
    </div>
  );
}

function OrderView({ o }: { o: SellerOrder }) {
  const qc = useQueryClient();
  const st = ORDER_STATUS[o.status] ?? { label: o.status, tone: "neutral" as const };
  const settle = (v: SellerOrder) => {
    qc.setQueryData(qk.order(o.id), v);
    void qc.invalidateQueries({ queryKey: ["sell", "orders"] });
  };
  const balance = useMutation({ mutationFn: () => api.app.requestBalance(o.id), onSuccess: settle });
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const cancel = useMutation({ mutationFn: () => api.app.cancelOrder(o.id, cancelReason.trim() || undefined), onSuccess: (v) => { settle(v); setCancelling(false); } });
  const anyPaid = o.requests.some((r) => r.status === "paid");

  return (
    <>
      <PageHeader title={o.summary.product} description={<>{o.summary.tier} · {o.summary.units} {o.summary.unitLabel} · ordered {dateTime(o.createdAt)}</>} actions={<StatusTag tone={st.tone} label={st.label} />} />

      <Card title={`${o.totalText} total`} subtitle={o.paid !== "0" ? `${o.paidText} paid so far` : "Nothing paid yet"}>
        <KeyValue
          items={[
            { k: "Buyer", v: <>{o.buyer.name}{o.buyer.company ? `, ${o.buyer.company}` : ""}</> },
            ...(o.buyer.phone ? [{ k: "Phone", v: <a href={`tel:${o.buyer.phone}`}>{o.buyer.phone}</a> }] : []),
            ...(o.buyer.email ? [{ k: "Email", v: <a href={`mailto:${o.buyer.email}`}>{o.buyer.email}</a> }] : []),
            { k: "Currency", v: o.currency === "INR" ? "Rupees" : "US dollars (international)" },
            { k: "Buyer's pay page", v: <MonoValue value={o.payPage} copy label="pay page link" href={o.payPage} /> },
          ]}
        />
        {o.canRequestBalance && (
          <div className={s.row} style={{ marginTop: 12 }}>
            <ActionButton onClick={() => balance.mutate()} loading={balance.isPending} loadingLabel="Requesting">Ask for the balance</ActionButton>
            {balance.isError && <Notice tone="danger">{errorMessage(balance.error)}</Notice>}
          </div>
        )}
      </Card>

      {o.requests.map((r) => <RequestCard key={r.id} o={o} r={r} onChange={settle} />)}

      {o.status !== "cancelled" && !anyPaid && (
        <Card title="Cancel this order">
          {cancelling ? (
            <div className={s.stack}>
              <Field label="Reason the buyer will see (optional)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
              {cancel.isError && <Notice tone="danger">{errorMessage(cancel.error)}</Notice>}
              <div className={s.row}>
                <ActionButton variant="danger" onClick={() => cancel.mutate()} loading={cancel.isPending} loadingLabel="Cancelling">Cancel the order</ActionButton>
                <ActionButton variant="ghost" onClick={() => setCancelling(false)}>Keep it</ActionButton>
              </div>
            </div>
          ) : (
            <ActionButton variant="secondary" onClick={() => setCancelling(true)}>Cancel order</ActionButton>
          )}
        </Card>
      )}

      <Card title="Audit trail" subtitle="Every step on this order: who did it and when.">
        <ol className={s.stack} style={{ margin: 0, paddingLeft: 18 }}>
          {o.audit.map((e) => (
            <li key={e.id}>
              <span className={s.strong}>{EVENT_LABEL[e.event] ?? e.event}</span>
              <span className={s.sub}>{dateTime(e.at)} · by {e.actor}{e.actorRef && e.actor !== "buyer" ? ` (${e.actorRef})` : ""}{auditDetail(o.currency, e.data)}</span>
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}

/** Paise (INR) or cents (USD) as "₹45,000" or "$485.55". */
function fmtMinor(currency: string, minor: string): string {
  if (!/^\d+$/.test(minor)) return minor;
  const n = Number(BigInt(minor)) / 100;
  return currency === "INR" ? `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function auditDetail(currency: string, d: Record<string, unknown> | null): string {
  if (!d) return "";
  const parts: string[] = [];
  if (typeof d.amount === "string") parts.push(fmtMinor(typeof d.to === "string" ? d.to : currency, d.amount));
  if (typeof d.paid === "string") parts.push(`paid ${fmtMinor(typeof d.currency === "string" ? d.currency.toUpperCase() : currency, d.paid)}`);
  if (typeof d.via === "string") parts.push(`via ${d.via}`);
  if (typeof d.refLast4 === "string") parts.push(`reference …${d.refLast4}`);
  if (typeof d.reason === "string") parts.push(`"${d.reason}"`);
  if (typeof d.note === "string") parts.push(`"${d.note}"`);
  return parts.length ? ` · ${parts.join(" · ")}` : "";
}

function RequestCard({ o, r, onChange }: { o: SellerOrder; r: SellerOrder["requests"][number]; onChange: (v: SellerOrder) => void }) {
  const [via, setVia] = useState<PaidVia>(o.currency === "USD" ? "international" : "upi");
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const confirm = useMutation({ mutationFn: () => api.app.confirmPayment(o.id, r.id, { via, ...(note.trim() ? { note: note.trim() } : {}) }), onSuccess: onChange });
  const reject = useMutation({ mutationFn: () => api.app.rejectPayment(o.id, r.id, reason.trim()), onSuccess: (v) => { onChange(v); setRejecting(false); setReason(""); } });
  const live = o.status !== "cancelled" && (r.status === "open" || r.status === "reported");

  return (
    <Card title={`${KIND[r.kind] ?? "Payment"}: ${r.amountText}`} actions={<StatusTag tone={REQ_TONE[r.status] ?? "neutral"} label={REQ_LABEL[r.status] ?? r.status} />}>
      <KeyValue
        items={[
          { k: "Reference", v: <MonoValue value={r.reference} copy label="payment reference" /> },
          ...(r.buyerReference ? [{ k: "Buyer's reference (UTR)", v: <MonoValue value={r.buyerReference} copy label="buyer's reference" /> }] : []),
          ...(r.status === "paid" ? [{ k: "Paid", v: <>{r.paidAt ? dateTime(r.paidAt) : ""}{r.paidVia ? ` via ${r.paidVia}` : ""}{r.confirmedBy ? ` · confirmed by ${r.confirmedBy.split(":")[0]}` : ""}</> }] : []),
          ...(r.gateway?.paymentId ? [{ k: "Gateway payment", v: <MonoValue value={r.gateway.paymentId} copy label="gateway payment id" /> }] : []),
        ]}
      />
      {live && (
        <div className={s.stack} style={{ marginTop: 12 }}>
          <p className={s.muted} style={{ margin: 0 }}>{r.status === "reported" ? "Check your bank or UPI app for this amount and reference, then confirm." : "Received this payment some other way? Confirm it here."}</p>
          <div className={s.row} style={{ alignItems: "flex-end" }}>
            <label className={s.stack} style={{ gap: 4 }}>
              <span className={s.sub}>Received by</span>
              <select value={via} onChange={(e) => setVia(e.target.value as PaidVia)}>
                {VIA.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
            </label>
            <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Seen in the bank app" />
          </div>
          {confirm.isError && <Notice tone="danger">{errorMessage(confirm.error)}</Notice>}
          <div className={s.row}>
            <ActionButton onClick={() => confirm.mutate()} loading={confirm.isPending} loadingLabel="Confirming">Confirm {r.amountText} received</ActionButton>
            {r.status === "reported" && !rejecting && <ActionButton variant="secondary" onClick={() => setRejecting(true)}>I can't find it</ActionButton>}
          </div>
          {rejecting && (
            <div className={s.stack}>
              <Field label="Tell the buyer what is wrong" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="No payment with that UTR reached my account" />
              {reject.isError && <Notice tone="danger">{errorMessage(reject.error)}</Notice>}
              <div className={s.row}>
                <ActionButton variant="danger" onClick={() => reject.mutate()} loading={reject.isPending} loadingLabel="Sending" disabled={reason.trim().length < 3}>Send back to the buyer</ActionButton>
                <ActionButton variant="ghost" onClick={() => setRejecting(false)}>Cancel</ActionButton>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
