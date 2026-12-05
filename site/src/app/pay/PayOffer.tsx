/**
 * /pay/offer/:quoteId: the buyer chooses how to pay an agreed offer. Rupees go straight to the seller's own UPI ID or
 * payment gateway, an overseas buyer pays through the seller's own international account, and USDC escrow stays
 * available wherever the seller takes it. No sign-in for rupees or international payments.
 */
import { useMemo, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage, qk } from "../lib/api";
import { priceText } from "../lib/currency";
import { ActionButton } from "../ui/ActionButton";
import { Field } from "../ui/Field";
import { LoadingCard } from "../ui/Skeleton";
import { Notice } from "../ui/misc";
import type { BuyerDetails } from "../lib/types";
import { PayFrame, saveBuyer, savedBuyer } from "./common";
import p from "./pay.module.css";

type Method = "inr" | "intl" | "usdc";

export default function PayOffer() {
  const { quoteId = "" } = useParams();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: qk.quote(quoteId), queryFn: () => api.quote(quoteId), retry: false });
  const [method, setMethod] = useState<Method | null>(null);
  const [buyer, setBuyer] = useState<BuyerDetails>(savedBuyer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quote = q.data;
  const pay = quote?.payments;
  const options = useMemo(() => {
    const m = pay?.methods;
    const out: Method[] = [];
    if (m?.inr) out.push("inr");
    if (m?.international) out.push("intl");
    if (m?.usdc) out.push("usdc");
    return out;
  }, [pay?.methods]);

  if (q.isPending) return <PayFrame><LoadingCard label="Loading the offer" /></PayFrame>;
  if (q.error || !quote) return <PayFrame><Notice tone="danger" title="This offer could not be opened">{q.error ? errorMessage(q.error) : "It may have been removed."}</Notice></PayFrame>;
  // A seller that takes USDC only (or a server without direct payments): the USDC checkout, exactly as before.
  if (!pay || (options.length === 1 && options[0] === "usdc")) return <Navigate to={`/app/offers/${encodeURIComponent(quoteId)}`} replace />;

  const chosen: Method | null = method ?? (pay.order ? (pay.order.currency === "USD" ? "intl" : "inr") : options[0] ?? null);
  const product = (quote.publicTerms as { product?: string }).product ?? "Your order";
  const unitLabel = (quote.publicTerms as { unitLabel?: string }).unitLabel ?? "units";
  const inrText = priceText(quote.offer.prepaidTotal, quote.offer.local ? { amount: quote.offer.local.total, stated: quote.offer.local.stated } : null, "INR").primary;
  const usdText = priceText(quote.offer.prepaidTotal, null, "USD").primary;
  const closed = quote.status === "expired" || quote.status === "declined";
  const waiting = quote.status === "approval_required";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!chosen || chosen === "usdc") return;
    if (buyer.name.trim().length < 2) return setError("Enter your name, so the seller knows whose payment it is.");
    setBusy(true);
    setError(null);
    try {
      const details: BuyerDetails = { name: buyer.name.trim(), ...(buyer.phone?.trim() ? { phone: buyer.phone.trim() } : {}), ...(buyer.email?.trim() ? { email: buyer.email.trim() } : {}), ...(buyer.company?.trim() ? { company: buyer.company.trim() } : {}) };
      saveBuyer(details);
      const order = await api.directOrder(quoteId, { currency: chosen === "intl" ? "USD" : "INR", buyer: details });
      navigate(`/pay/${encodeURIComponent(order.id)}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PayFrame>
      <div className={p.head}>
        <p className={p.eyebrow}>Your offer from {quote.seller?.slug ?? "the seller"}</p>
        <h1 className={p.title}>{product}</h1>
        <p className={p.lede}>{quote.offer.tierName} · {quote.offer.units} {unitLabel}</p>
      </div>

      {closed && <Notice tone="danger" title={quote.status === "expired" ? "This offer has expired" : "The seller declined this offer"}>Ask the seller's agent for a fresh offer.</Notice>}
      {waiting && <Notice tone="warn" title="Waiting for the seller">The seller is reviewing this offer. You can pay once they approve it; this page will show it.</Notice>}

      {pay.order && (
        <Notice tone="info" title="You already chose how to pay this offer">
          <Link to={`/pay/${encodeURIComponent(pay.order.id)}`}>Open your payment page</Link>. You can still switch below until you open a payment link or report a payment.
        </Notice>
      )}

      {!closed && !waiting && (
        <form className={p.section} onSubmit={submit} noValidate>
          <h2 className={p.h2}>How would you like to pay?</h2>
          <fieldset className={p.choices}>
            <legend className="sr-only">Payment method</legend>
            {options.includes("inr") && (
              <Choice on={chosen === "inr"} onPick={() => setMethod("inr")} title={`Pay ${inrText} in rupees`} sub={pay.methods.upi ? `By UPI (any UPI app)${pay.methods.gateways.length ? ", card or netbanking" : ""}, straight to the seller` : "By card, UPI or netbanking, straight to the seller"} />
            )}
            {options.includes("intl") && <Choice on={chosen === "intl"} onPick={() => setMethod("intl")} title={`Pay ${usdText} from outside India`} sub="Through the seller's own international payment account" />}
            {options.includes("usdc") && <Choice on={chosen === "usdc"} onPick={() => setMethod("usdc")} title={`Pay ${usdText} in USDC`} sub="Held in escrow and paid out as the seller delivers. Sign in needed; a wallet is made for you." />}
          </fieldset>

          {chosen === "usdc" ? (
            <ActionButton to={`/app/offers/${encodeURIComponent(quoteId)}`} size="lg" fullWidth icon>
              Continue to USDC checkout
            </ActionButton>
          ) : chosen ? (
            <>
              <div className={p.form}>
                <Field label="Your name" value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} autoComplete="name" required />
                <div className={p.two}>
                  <Field label="Phone (optional)" value={buyer.phone ?? ""} onChange={(e) => setBuyer({ ...buyer, phone: e.target.value })} autoComplete="tel" inputMode="tel" />
                  <Field label="Email (optional)" type="email" value={buyer.email ?? ""} onChange={(e) => setBuyer({ ...buyer, email: e.target.value })} autoComplete="email" inputMode="email" />
                </div>
                <Field label="Company (optional)" value={buyer.company ?? ""} onChange={(e) => setBuyer({ ...buyer, company: e.target.value })} autoComplete="organization" />
              </div>
              {error && <Notice tone="danger">{error}</Notice>}
              <ActionButton type="submit" size="lg" fullWidth loading={busy} loadingLabel="Preparing your payment" icon>
                Continue to payment
              </ActionButton>
              <p className={p.fine}>
                You pay the seller directly. Proteus never receives or holds your money. Your details go only to the seller.
              </p>
            </>
          ) : (
            <Notice tone="warn">This seller has not set up a way to pay yet. Ask the seller's agent how to pay.</Notice>
          )}
          {!pay.methods.usdc && pay.methods.usdcReason && <p className={p.fine}>{pay.methods.usdcReason}</p>}
        </form>
      )}
    </PayFrame>
  );
}

function Choice({ on, onPick, title, sub }: { on: boolean; onPick: () => void; title: string; sub: string }) {
  return (
    <label className={`${p.choice} ${on ? p.choiceOn : ""}`}>
      <input type="radio" name="method" checked={on} onChange={onPick} />
      <span className={p.choiceBody}>
        <span className={p.choiceTitle}>{title}</span>
        <span className={p.choiceSub}>{sub}</span>
      </span>
    </label>
  );
}
