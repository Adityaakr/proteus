/**
 * Orders buyers pay to the seller directly (rupees by UPI or the seller's gateway, or an overseas payment). The money
 * never passes through Proteus: the seller confirms a reported payment here, or the gateway confirms it.
 */
import { useDeferredValue } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { filterBySearch } from "@proteus/domain";
import { Receipt } from "lucide-react";
import { ActionButton, DataTable, EmptyState, StatusTag, type DataColumn } from "../kit";
import { QueryView } from "../parts/QueryView";
import { PageHeader } from "../parts/PageHeader";
import { dateTime } from "../format";
import { api, qk } from "../../lib/api";
import type { SellerOrderRow } from "../../lib/types";
import { NoMatches, SearchBar } from "../../ui/SearchBar";
import { useDebounced, useSearchParam } from "../../lib/useSearchParam";
import s from "../seller.module.css";

export const ORDER_STATUS: Record<string, { label: string; tone: "warn" | "info" | "success" | "neutral" }> = {
  awaiting_payment: { label: "Awaiting payment", tone: "warn" },
  part_paid: { label: "Part paid", tone: "info" },
  paid: { label: "Paid", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

const orderSearchFields = (o: SellerOrderRow) => [o.publicId, o.buyerName, o.company, o.summary.product, o.summary.tier, o.status, ORDER_STATUS[o.status]?.label, ...o.references];

export default function Orders() {
  const [query, setQuery] = useSearchParam("q");
  const debounced = useDebounced(query);
  const q = useQuery({ queryKey: qk.orders(debounced), queryFn: () => api.app.orders(debounced), refetchInterval: 30_000 });
  const typed = useDeferredValue(query);
  const nav = useNavigate();
  const go = (o: SellerOrderRow) => nav(`/app/sell/orders/${encodeURIComponent(o.id)}`);
  const cols: DataColumn<SellerOrderRow>[] = [
    {
      key: "order",
      header: "Order",
      render: (o) => (
        <a href={`/app/sell/orders/${encodeURIComponent(o.id)}`} onClick={(e) => { e.preventDefault(); go(o); }}>
          <span className={s.strong}>{o.summary.product}</span>
          <span className={s.sub}>{o.summary.tier} · {o.summary.units} {o.summary.unitLabel} · {dateTime(o.createdAt)}</span>
        </a>
      ),
    },
    { key: "buyer", header: "Buyer", render: (o) => <><span>{o.buyerName}</span>{o.company && <span className={s.sub}>{o.company}</span>}</> },
    { key: "status", header: "Status", render: (o) => <span className={s.row}><StatusTag tone={ORDER_STATUS[o.status]?.tone ?? "neutral"} label={ORDER_STATUS[o.status]?.label ?? o.status} />{o.needsAction && <StatusTag tone="warn" label="Check payment" />}</span> },
    { key: "total", header: "Total", numeric: true, render: (o) => <span className={s.mono}>{o.totalText}</span> },
  ];
  return (
    <div className={s.page}>
      <PageHeader description="Orders buyers pay to you directly, in rupees or from abroad. Confirm a payment once you see it in your account; gateway payments confirm by themselves." />
      <QueryView q={q} label="orders">
        {({ orders }) => {
          const rows = filterBySearch(orders, typed, orderSearchFields);
          return orders.length === 0 && !query ? (
            <EmptyState
              icon={<Receipt size={20} />}
              title="No orders yet"
              description="When a buyer agrees an offer and chooses to pay you in rupees or from abroad, the order shows here."
              action={<ActionButton variant="secondary" to="/app/sell/settings">Set how you get paid</ActionButton>}
            />
          ) : (
            <div className={s.stack}>
              <SearchBar value={query} onChange={setQuery} label="Search orders" placeholder="Search by product, buyer, company, reference or status" shown={rows.length} noun={query ? "matches" : "orders"} />
              {rows.length === 0 ? <NoMatches query={query} noun="orders" onClear={() => setQuery("")} /> : <DataTable columns={cols} rows={rows} rowKey={(o) => o.id} onRowClick={go} caption="Direct-payment orders" />}
            </div>
          );
        }}
      </QueryView>
    </div>
  );
}
