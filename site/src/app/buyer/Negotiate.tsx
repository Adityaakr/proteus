import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { pickMessage, sellerGreeting } from "@proteus/domain";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { BadgeCheck, Check, ChevronRight, Loader2, SendHorizontal, User } from "lucide-react";
import { Link } from "react-router-dom";
import { SellerMark, possessive, useLogoShape } from "../ui/SellerMark";
import type { SellerBrand } from "../lib/types";
import { T_DEFAULT } from "../../lib/motion";
import { AppShell } from "../layouts/AppShell";
import { AgentActivity, type ActivityLine } from "../agentic/AgentActivity";
import { ActionButton } from "../ui/ActionButton";
import { LoadingCard } from "../ui/Skeleton";
import { Money } from "../ui/Money";
import { StatusTag } from "../ui/StatusTag";
import { Notice } from "../ui/misc";
import { api, errorMessage, qk, type Negotiation, type Offer, type Turn } from "../lib/api";
import { OfferCard } from "./OfferCard";
import { CurrencySwitch, DualPrice } from "../ui/CurrencySwitch";
import { offerTotal, priceText, useBuyerCurrency } from "../lib/currency";
import { fromPaise, type CurrencyCode } from "@proteus/domain";
import { ErrorState, FLOW_STAGES, fmtUnits, prettyIntegration } from "./common";
import n from "./negotiate.module.css";
import { Message, MessageAvatar, MessageBubble, MessageBubbleCollapsible, MessageBubbleContent, MessageContent, MessageFooter, MessageGroup, MessageHeader } from "../agentic/MessageBubble";
import { relTime } from "../seller/format";
import { useAuth } from "../auth/useAuth";
import { startStoreChat, storeChain } from "../lib/storeChat";
import { openConsult, threadScope, withMarkers, type Scope } from "../lib/consult";
import { ConsultCard } from "../agentic/ConsultCard";

const WORKING_STEPS = ["Reading your message", "Extracting requirements", "Checking the seller's pricing rules", "Preparing offers"];
const COUNTER_STEPS = ["Reading your counteroffer", "Checking the seller's pricing rules", "Weighing the order", "Writing a reply"];

/** How the agent's answer to a counteroffer is tagged under its message. */
const DECISION_TAG: Record<NonNullable<Turn["decision"]>["decision"], { label: string; tone: "success" | "warn" | "danger" | "info" | "neutral" }> = {
  approved: { label: "Counter accepted", tone: "success" },
  approval_required: { label: "Needs seller approval", tone: "warn" },
  rejected: { label: "Counter declined", tone: "danger" },
  countered: { label: "Seller countered", tone: "info" },
  held: { label: "Price held", tone: "neutral" },
  final: { label: "Final offer", tone: "warn" },
  paused: { label: "Paused", tone: "neutral" },
};

export default function Negotiate() {
  const { id = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const negQ = useQuery({ queryKey: qk.negotiation(id), queryFn: () => api.negotiation(id) });
  // USD or INR: the buyer's choice for this seller, defaulting to the seller's display currency. Payment stays USDC.
  const buyerCur = useBuyerCurrency(negQ.data?.sellerSlug ?? "", negQ.data?.currency ? { display: negQ.data.currency.display, rate: negQ.data.currency.rate } : null);
  const { wallet } = useAuth();
  // Started from a store page: the conversation covers every product the seller lists.
  const chain = storeChain(id);
  const priorQs = useQueries({ queries: (chain?.prior ?? []).map((pid) => ({ queryKey: qk.negotiation(pid), queryFn: () => api.negotiation(pid), staleTime: 60_000 })) });
  const [draft, setDraft] = useState("");
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [counteringId, setCounteringId] = useState<string | null>(null);
  const [steps, setSteps] = useState<ActivityLine[]>([]);
  const [lastDuration, setLastDuration] = useState<number | undefined>();
  const startedAt = useRef(0);
  const threadRef = useRef<HTMLDivElement>(null);
  const sentStarter = useRef(false);
  const reduce = useReducedMotion();

  const setNeg = (n: Negotiation) => qc.setQueryData(qk.negotiation(id), n);
  /** The buyer chose "All products" while the chat was following a product: the next message is not tied to it. */
  const [backToAll, setBackToAll] = useState(false);
  // A store conversation is on all products until a message names one (or the buyer taps a recommendation): this
  // negotiation started there when the store's own button opened it, and the latest reply says where it is now.
  const startScope: Scope = chain && chain.prior.length === 0 && chain.scope === "all" ? "all" : "product";
  const scope: Scope = chain ? (backToAll ? "all" : threadScope(negQ.data?.turns ?? [], startScope)) : "product";
  const focusSlug = scope === "product" ? negQ.data?.productSlug : undefined;
  const consultNow = chain ? openConsult(negQ.data?.turns ?? []) : null;

  const runSteps = (labels: string[]) => {
    startedAt.current = performance.now();
    setSteps([{ id: "s0", type: "text", content: labels[0]!, state: "running" }]);
    labels.slice(1).forEach((label, i) => {
      window.setTimeout(() => {
        setSteps((prev) => (prev.length === 0 ? prev : [...prev.map((p) => ({ ...p, state: "done" as const })), { id: `s${i + 1}`, type: i === 1 ? "tool" : "text", tool: i === 1 ? "pricing.getQuoteCandidates" : undefined, content: label, state: "running" }]));
      }, 380 * (i + 1));
    });
  };
  const finishSteps = () => {
    setLastDuration(Math.round(performance.now() - startedAt.current));
    setSteps([]);
  };

  const send = useMutation({
    /** `to`: a recommendation the buyer tapped, so the message goes to that product without routing. */
    mutationFn: async ({ content, to }: { content: string; to?: string }): Promise<{ n: Negotiation; movedTo?: string }> => {
      const cur = negQ.data;
      if (chain && cur) {
        // A store conversation follows the buyer to whichever product the message names; an open question stays on
        // all products and gets recommendations instead.
        let slug = to;
        if (!slug) {
          const r = await api.routeSeller(chain.seller, content, focusSlug);
          // The product the chat was last on (even after "All products"), so "what else?" leaves it out.
          if (r.mode === "consult" || !r.matched) return { n: await api.consult(id, content, threadScope(cur.turns, startScope) === "product" ? cur.productSlug : undefined) };
          slug = r.productSlug;
        }
        if (slug !== cur.productSlug) {
          const next = await startStoreChat(chain.seller, slug, wallet?.address, [...chain.prior, id], "product", buyerCur.currency);
          return { n: await api.sendMessage(next.id, content, buyerCur.currency), movedTo: next.id };
        }
      }
      return { n: await api.sendMessage(id, content, buyerCur.currency) };
    },
    onMutate: ({ content }) => {
      // The message leaves the composer the moment it is sent; it comes back only if the send fails.
      setPendingText(content);
      setDraft("");
      runSteps(WORKING_STEPS);
    },
    onSuccess: ({ n: next, movedTo }) => {
      setBackToAll(false);
      if (movedTo) {
        qc.setQueryData(qk.negotiation(movedTo), next);
        navigate(`/app/negotiations/${movedTo}`);
      } else setNeg(next);
    },
    onError: (_e, { content }) => {
      setDraft((d) => (d.trim() ? d : content));
    },
    onSettled: () => {
      setPendingText(null);
      finishSteps();
    },
  });

  const counter = useMutation({
    mutationFn: (v: { offer: Offer; ask: { targetTotal?: string; targetTotalInr?: string; targetUnits?: string } }) => api.counter(id, { candidateId: v.offer.candidateId, ...v.ask, currency: buyerCur.currency }),
    onMutate: (v) => {
      setCounteringId(v.offer.candidateId);
      runSteps(COUNTER_STEPS);
    },
    onSuccess: setNeg,
    onSettled: () => {
      setCounteringId(null);
      finishSteps();
    },
  });

  const accept = useMutation({
    mutationFn: (offer: Offer) => api.createQuote(id, offer.candidateId),
    onMutate: (offer) => setAcceptingId(offer.candidateId),
    onSuccess: (q) => {
      qc.setQueryData(qk.quote(q.id), q);
      navigate(`/app/offers/${q.id}`);
    },
    onSettled: () => setAcceptingId(null),
  });

  // Send a starter picked on the storefront exactly once.
  useEffect(() => {
    const starter = (location.state as { starter?: string } | null)?.starter;
    if (!starter || sentStarter.current || !negQ.data) return;
    sentStarter.current = true;
    navigate(location.pathname, { replace: true, state: null });
    send.mutate({ content: starter });
  }, [location.state, location.pathname, negQ.data, navigate, send]);

  // In a store conversation that moved here from another product, this product's greeting would interrupt the thread.
  const firstBuyer = (negQ.data?.turns ?? []).findIndex((t) => t.role === "buyer");
  const turns = (negQ.data?.turns ?? []).filter((t, i) => !(chain && chain.prior.length > 0 && t.role !== "buyer" && (firstBuyer === -1 || i < firstBuyer)));
  const seenIds = useRef<Set<string> | null>(null);
  if (seenIds.current === null && negQ.data) seenIds.current = new Set(turns.map((t) => t.id));
  useEffect(() => {
    const t = window.setTimeout(() => turns.forEach((x) => seenIds.current?.add(x.id)), 1200);
    return () => window.clearTimeout(t);
  }, [turns]);
  const working = send.isPending || counter.isPending;

  // Before the buyer's first message: quick starts that match the greeting (the seller's own facts, plus a quote).
  const fresh = Boolean(negQ.data) && firstBuyer === -1 && !(chain && chain.prior.length > 0);
  const sellerQ = useQuery({ queryKey: qk.seller(negQ.data?.sellerSlug ?? ""), queryFn: () => api.seller(negQ.data!.sellerSlug), enabled: fresh, staleTime: 60_000 });
  const quickStarts = useMemo(() => {
    const sd = sellerQ.data;
    if (!sd || !negQ.data) return [];
    const items = sd.products.map((p) => ({ name: p.name, notes: p.knowledge?.notes ?? [] }));
    const self = items[sd.products.findIndex((p) => p.slug === negQ.data!.productSlug)];
    return sellerGreeting(sd.name, items, chain && items.length > 1 ? undefined : self).chips;
  }, [sellerQ.data, negQ.data, chain]);
  useEffect(() => {
    const el = threadRef.current;
    if (!el) return;
    const toBottom = () => el.scrollTo({ top: el.scrollHeight, behavior: reduce ? "auto" : "smooth" });
    toBottom();
    const t1 = window.setTimeout(toBottom, 320);
    const t2 = window.setTimeout(toBottom, 900);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [turns.length, working, reduce]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || working) return;
    send.mutate({ content: text });
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const wideLogo = useLogoShape(negQ.data?.sellerBrand?.logoUrl) === "wide";
  // Size the chat to the space left under the header so the composer is always on screen (desktop only).
  const chatRef = useRef<HTMLElement>(null);
  const [chatHeight, setChatHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = chatRef.current;
      if (!el || window.innerWidth <= 1100) return setChatHeight(null);
      const top = el.getBoundingClientRect().top + window.scrollY;
      setChatHeight(Math.max(320, window.innerHeight - top - 24));
    };
    measure();
    window.addEventListener("resize", measure);
    const ro = new ResizeObserver(measure);
    if (chatRef.current?.parentElement) ro.observe(chatRef.current.parentElement);
    return () => {
      window.removeEventListener("resize", measure);
      ro.disconnect();
    };
  }, [negQ.data]);

  if (negQ.isLoading)
    return (
      <AppShell title="Negotiation">
        <LoadingCard label="Loading the negotiation" lines={6} />
      </AppShell>
    );
  if (negQ.error || !negQ.data)
    return (
      <AppShell title="Negotiation">
        <ErrorState error={negQ.error} onRetry={() => negQ.refetch()} />
      </AppShell>
    );

  const neg = negQ.data;
  const sellerName = neg.sellerName ?? prettyName(neg.sellerSlug);
  const productName = neg.productName ?? prettyName(neg.productSlug);
  const agentName = `${possessive(sellerName)} agent`;
  const offers = scope === "all" ? [] : neg.offers;
  const topId = offers.find((o) => o.status === "eligible")?.candidateId;
  const unsupported = Array.from(new Set(offers.flatMap((o) => o.unsupportedIntegrations)));
  const req = neg.requirements;
  const closed = neg.status === "closed" || neg.status === "accepted";
  const mutationError = send.error ?? counter.error ?? accept.error;
  // The thread with a marker wherever the store conversation moved: between negotiations and within this one.
  const thread: ({ kind: "turn"; turn: Turn } | { kind: "marker"; scope: Scope; key: string })[] = [
    ...(chain && chain.prior.length > 0 ? [{ kind: "marker" as const, scope: "product" as const, key: "topic-now" }] : []),
    ...withMarkers(turns, startScope),
    ...(backToAll && threadScope(neg.turns, startScope) === "product" ? [{ kind: "marker" as const, scope: "all" as const, key: "back-to-all" }] : []),
  ];
  const lastMarker = thread.findLastIndex((x) => x.kind === "marker");
  const lastAgentId = [...turns].reverse().find((t) => t.role === "agent")?.id;
  /** A tapped recommendation: ask that product for a quote, carrying what the buyer already said. */
  const pick = (slug: string) => {
    const p = consultNow?.picks.find((x) => x.slug === slug);
    if (p) send.mutate({ content: pickMessage(p, consultNow?.needs), to: slug });
  };

  return (
    <AppShell title="Negotiation">
      <header className={n.head}>
        <nav className={n.crumbs} aria-label="Breadcrumb">
          <Link to="/app/market">Market</Link>
          <ChevronRight size={13} aria-hidden />
          <Link to={`/app/market/${neg.sellerSlug}`}>{sellerName}</Link>
          <ChevronRight size={13} aria-hidden />
          {chain ? <span>Deal desk</span> : <Link to={`/app/market/${neg.sellerSlug}/${neg.productSlug}`}>{productName}</Link>}
        </nav>
        <div className={n.sellerRow}>
          {wideLogo ? <SellerMark name={sellerName} brand={neg.sellerBrand} variant="wordmark" size="sm" /> : <><SellerMark name={sellerName} brand={neg.sellerBrand} size="sm" /><span className={n.sellerName}>{sellerName}</span></>}
          {neg.sellerBrand?.verified && <span className={n.badgeOk} title="Verified by Proteus AI"><BadgeCheck size={13} strokeWidth={2.25} aria-hidden /> Verified seller</span>}
          <span className={neg.status === "closed" ? n.badgeMuted : n.badgeState}>{neg.status === "open" ? "Open" : neg.status === "quoted" ? "Offers ready" : neg.status === "accepted" ? "Accepted" : "Closed"}</span>
        </div>
        <div className={n.titleRow}>
          <h1 className={n.title}>{chain ? `${possessive(sellerName)} deal desk` : productName}</h1>
          {buyerCur.available && <CurrencySwitch value={buyerCur.currency} onChange={buyerCur.setCurrency} />}
          <span className={`hide-phone ${n.steps}`} aria-label="Deal progress">
            {FLOW_STAGES.map((st, i) => (
              <span key={st} className={n.steps}>
                {i > 0 && <i aria-hidden>/</i>}
                {i === 0 ? <b>{st}</b> : <span>{st}</span>}
              </span>
            ))}
          </span>
        </div>
        <p className={n.lede}>
          {chain
            ? <>One conversation for everything {sellerName} makes. Asking about: <b>{scope === "product" ? productName : "all products"}</b>{scope === "product" && <> · <button type="button" className={n.topicChange} onClick={() => setBackToAll(true)}>change</button></>}. Ask for suggestions, or name a product and the agent moves there. Offers come from the seller's pricing rules, so the agent cannot be talked past them.</>
            : `Describe your volume, tools and budget. Offers come from the seller's pricing rules, so the agent cannot be talked past them. Negotiation ${neg.publicId}.`}
        </p>
      </header>

      <div className={n.grid}>
        <section ref={chatRef} className={n.chat} style={chatHeight ? { height: chatHeight, minHeight: 0, maxHeight: "none" } : undefined} aria-label="Conversation with the seller's agent">
          <div ref={threadRef} className={n.thread} role="log" aria-live="polite" aria-relevant="additions" aria-label="Messages" tabIndex={0}>
            <MessageGroup spacing="default">
              <AnimatePresence initial={false}>
                {priorQs.map((q, k) => {
                  if (!q.data) return null;
                  const start: Scope = k === 0 && chain!.scope === "all" ? "all" : "product";
                  const name = q.data.productName ?? prettyName(q.data.productSlug);
                  return (
                    <div key={`prior-${chain!.prior[k]}`}>
                      <p className={n.topic}>{start === "all" ? "All products" : name}</p>
                      {withMarkers(q.data.turns, start).map((x, i, all) =>
                        x.kind === "marker" ? (
                          <p key={x.key} className={n.topic}>Now on: {x.scope === "all" ? "All products" : name}</p>
                        ) : (
                          <TurnView key={x.turn.id} turn={x.turn} grouped={i > 0 && all[i - 1]!.kind === "turn" && (all[i - 1] as { turn: Turn }).turn.role === x.turn.role && x.turn.role !== "system"} agentName={agentName} sellerName={sellerName} brand={neg.sellerBrand} currency={buyerCur.currency} />
                        ),
                      )}
                    </div>
                  );
                })}
                {thread.map((x, i) =>
                  x.kind === "marker" ? (
                    <p key={x.key} className={n.topic}>
                      Now on: {x.scope === "all" ? "All products" : productName}
                      {i === lastMarker && x.scope === "product" && (
                        <>
                          {" · "}
                          <button type="button" className={n.topicChange} onClick={() => setBackToAll(true)}>change</button>
                        </>
                      )}
                    </p>
                  ) : (
                    <TurnView
                      key={x.turn.id}
                      turn={x.turn}
                      grouped={i > 0 && thread[i - 1]!.kind === "turn" && (thread[i - 1] as { turn: Turn }).turn.role === x.turn.role && x.turn.role !== "system"}
                      isNew={!(seenIds.current?.has(x.turn.id) ?? true)}
                      agentName={agentName}
                      sellerName={sellerName}
                      brand={neg.sellerBrand}
                      onPick={x.turn.id === lastAgentId && !closed ? pick : undefined}
                      pickBusy={working}
                      currency={buyerCur.currency}
                    />
                  ),
                )}
                {fresh && !pendingText && !working && neg.status === "open" && quickStarts.length > 0 && (
                  <motion.div key="quick-starts" className={n.quickStarts} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={T_DEFAULT}>
                    {quickStarts.map((c) => (
                      <button key={c.label} type="button" className={n.quickStart} onClick={() => send.mutate({ content: c.message })}>{c.label}</button>
                    ))}
                  </motion.div>
                )}
                {pendingText && (
                  <TurnView key="pending-buyer" turn={{ id: "pending", role: "buyer", content: pendingText, createdAt: new Date().toISOString() }} isNew agentName={agentName} sellerName={sellerName} brand={neg.sellerBrand} />
                )}
                {working && (
                  <motion.div key="working" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={T_DEFAULT}>
                    <Message from="assistant">
                      <MessageAvatar className={n.agentAvatar}><SellerMark name={sellerName} brand={neg.sellerBrand} size="sm" /></MessageAvatar>
                      <MessageContent>
                        <MessageHeader><span>{agentName}</span><span>Working</span></MessageHeader>
                        <MessageBubble variant="soft" animateIn>
                          <MessageBubbleContent>
                            <ol className={n.working} aria-live="polite" aria-label="The seller's agent is working">
                              {(counter.isPending ? COUNTER_STEPS : WORKING_STEPS).map((label, i) => {
                                const st = steps[i]?.state ?? "pending";
                                return (
                                  <li key={label} className={`${n.workStep} ${st === "done" ? n.workDone : st === "running" ? n.workNow : ""}`}>
                                    <span className={n.workIcon} aria-hidden>{st === "done" ? <Check size={12} strokeWidth={3} /> : st === "running" ? <Loader2 size={13} strokeWidth={2.25} className={n.spin} /> : null}</span>
                                    <span>{label}</span>
                                  </li>
                                );
                              })}
                            </ol>
                          </MessageBubbleContent>
                        </MessageBubble>
                      </MessageContent>
                    </Message>
                  </motion.div>
                )}
              </AnimatePresence>
            </MessageGroup>
          </div>
          {mutationError && (
            <div style={{ padding: "0 12px 8px" }}>
              <Notice tone="danger">{errorMessage(mutationError)}</Notice>
            </div>
          )}
          <form className={n.composer} onSubmit={submit}>
            <div className={n.composerRow}>
            <label htmlFor="composer" className="sr-only">Message the seller's agent</label>
            <textarea
              id="composer"
              className={n.composerInput}
              rows={1}
              placeholder={closed ? "This negotiation is closed" : `Message ${agentName}`}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKey}
              disabled={closed}
              maxLength={4000}
            />
            <ActionButton type="submit" variant="primary" aria-label="Send message" disabled={!draft.trim() || closed} loading={send.isPending} icon={<SendHorizontal size={16} strokeWidth={2} />}>
              Send
            </ActionButton>
            </div>
            {!closed && <span className={n.composerHint}>Enter to send. Shift+Enter for a new line.</span>}
          </form>
        </section>

        <aside className={n.rail} aria-label="Deal">
          <div className={n.block}>
            <span className={n.label}>Deal summary</span>
            <dl className={n.kv}>
              <dt>Seller</dt>
              <dd><SellerMark name={sellerName} brand={neg.sellerBrand} variant="wordmark" size="sm" /></dd>
              <dt>Product</dt>
              <dd>{chain && scope === "all" ? "All products" : productName}{chain && <span style={{ color: "var(--c-dark-40)" }}> · follows what you ask about</span>}</dd>
              <dt>Term</dt>
              <dd>{neg.termDays ? `${neg.termDays} days, prepaid in escrow` : "Prepaid in escrow"}</dd>
              <dt>Billing</dt>
              <dd>Per {chain && scope === "all" ? "item" : (neg.unitLabel ?? "unit")} delivered, only what you countersign</dd>
            </dl>
          </div>

          <div className={n.block}>
            <span className={n.label}>Offers</span>
            {offers.length === 0 ? (
              <p className={n.blockNote}>No offers yet. Share your expected volume or budget and the agent will propose options.</p>
            ) : (
              <>
                <p className={n.blockNote}>
                  Accept one to see the full terms. Nothing is binding until you sign.
                  {unsupported.length > 0 && <> {unsupported.map(prettyIntegration).join(", ")} {unsupported.length > 1 ? "are" : "is"} not offered by this seller and {unsupported.length > 1 ? "are" : "is"} excluded from every offer.</>}
                </p>
                <div className={n.offers}>
                  {offers.map((o) => (
                    <OfferCard
                      key={o.candidateId}
                      offer={o}
                      currency={buyerCur.currency}
                      unitLabel={neg.unitLabel}
                      termDays={neg.termDays}
                      top={o.candidateId === topId}
                      busy={acceptingId === o.candidateId}
                      counterBusy={counteringId === o.candidateId}
                      onAccept={(offer) => accept.mutate(offer)}
                      onCounter={closed ? undefined : (offer, ask) => counter.mutate({ offer, ask })}
                    />
                  ))}
                </div>
              </>
            )}
          </div>

          <div className={n.block}>
            <span className={n.label}>What the agent understood</span>
            <dl className={n.kv}>
              <dt>Volume</dt>
              <dd>{req.desiredUnits ? `${fmtUnits(req.desiredUnits)} per term` : <span className={n.muted}>Not stated yet</span>}</dd>
              <dt>Budget</dt>
              <dd>{req.budget ? (buyerCur.currency === "INR" ? <DualPrice {...priceText(req.budget, req.budgetInr ? { amount: fromPaise(BigInt(req.budgetInr)), stated: true } : null, "INR", buyerCur.rate)} /> : <Money micro={req.budget} digits={0} />) : <span className={n.muted}>Not stated yet</span>}</dd>
              <dt>Integrations</dt>
              <dd>{req.integrations.length ? req.integrations.map(prettyIntegration).join(", ") : <span className={n.muted}>None mentioned</span>}</dd>
            </dl>
            {req.openQuestions.length > 0 && (
              <>
                <span className={n.label} style={{ marginTop: 6 }}>Open questions</span>
                <ul className={n.list}>{req.openQuestions.map((q) => <li key={q}>{q}</li>)}</ul>
              </>
            )}
            {req.assumptions.length > 0 && (
              <>
                <span className={n.label} style={{ marginTop: 6 }}>Assumptions</span>
                <ul className={n.list}>{req.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
              </>
            )}
          </div>

          {neg.activity.length > 0 && (
            <div className={n.block}>
              <AgentActivity
                items={neg.activity.map((a, i) => ({ id: `${a.at}-${i}`, type: "text", content: a.label, state: a.state === "done" ? "done" : "running" }))}
                status={neg.activity.some((a) => a.state === "working") ? "working" : "complete"}
                duration={lastDuration}
                completeLabel={lastDuration ? undefined : "Latest agent steps"}
                collapseOnComplete
                defaultOpen={false}
              />
            </div>
          )}
        </aside>
      </div>
    </AppShell>
  );
}

function prettyName(slug: string) {
  const v = slug.replace(/[-_]+/g, " ").trim();
  return v ? v[0]!.toUpperCase() + v.slice(1) : slug;
}

function TurnView({ turn, grouped = false, isNew = false, agentName, sellerName, brand, onPick, pickBusy, currency = "USD" }: { turn: Turn; grouped?: boolean; isNew?: boolean; agentName: string; sellerName: string; brand?: SellerBrand; onPick?: (slug: string) => void; pickBusy?: boolean; currency?: CurrencyCode }) {
  const buyer = turn.role === "buyer";
  const system = turn.role === "system";
  // Only clamp genuinely long prose; replies that carry offers stay fully visible.
  const long = !turn.offers?.length && (turn.content.length > 1400 || turn.content.split("\n").length > 14);
  return (
    <motion.div initial={isNew ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} transition={T_DEFAULT}>
      <Message from={buyer ? "user" : system ? "system" : "assistant"}>
        {!system && (grouped ? <MessageAvatar placeholder /> : buyer ? <MessageAvatar><User size={14} strokeWidth={2.25} /></MessageAvatar> : <MessageAvatar className={n.agentAvatar}><SellerMark name={sellerName} brand={brand} size="sm" /></MessageAvatar>)}
        <MessageContent>
          {!system && !grouped && (
            <MessageHeader>
              <span>{buyer ? "You" : agentName}</span>
              <span>{turn.id === "pending" ? "Sending" : relTime(turn.createdAt)}</span>
            </MessageHeader>
          )}
          <MessageBubble variant={buyer ? "solid" : system ? "ghost" : "soft"} animateIn={isNew}>
            <MessageBubbleContent className={system ? n.systemText : undefined}>
              {turn.consult ? <ConsultCard consult={turn.consult} onPick={onPick} disabled={pickBusy} /> : long ? <MessageBubbleCollapsible collapsedLines={6}>{turn.content}</MessageBubbleCollapsible> : turn.content}
            </MessageBubbleContent>
          </MessageBubble>
          {turn.decision && (
            <MessageFooter>
              <StatusTag tone={DECISION_TAG[turn.decision.decision].tone} label={DECISION_TAG[turn.decision.decision].label} />
              {turn.decision.expiresAt && <span>Stands until {new Date(turn.decision.expiresAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>}
              {turn.decision.alternative && (
                <span>Alternative: {fmtUnits(turn.decision.alternative.units)} for <DualPrice {...offerTotal(turn.decision.alternative, currency)} /></span>
              )}
            </MessageFooter>
          )}
          {turn.offers && turn.offers.length > 0 && !turn.decision && (
            <MessageFooter>
              <Check size={12} strokeWidth={2.5} aria-hidden /> {turn.offers.length} {turn.offers.length === 1 ? "offer" : "offers"} added to the offers panel
            </MessageFooter>
          )}
        </MessageContent>
      </Message>
    </motion.div>
  );
}
