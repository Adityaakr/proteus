import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Notice } from "../kit";
import { api, qk } from "../../lib/api";
import { payoutNotice } from "../payoutNotice";

export function PayoutNotice() {
  const q = useQuery({ queryKey: qk.paymentSettings, queryFn: () => api.app.paymentSettings(), retry: false });
  const n = q.data ? payoutNotice(q.data) : null;
  if (!n) return null;
  return (
    <Notice tone="warn" title={n.title}>
      {n.text} <Link to="/app/sell/settings">Open Seller settings</Link>.
    </Notice>
  );
}
