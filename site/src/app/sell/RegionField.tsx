import type { PaymentRegion } from "../lib/types";
import s from "./sell.module.css";

/** Where the business is. Every seller takes USDC; a business in India takes rupees too. */
export function RegionField({ value, onChange }: { value: PaymentRegion; onChange: (r: PaymentRegion) => void }) {
  return (
    <div className={s.row} role="radiogroup" aria-label="Where is your business?">
      <span className={s.hint}>Where is your business?</span>
      <label className={s.row}><input type="radio" name="business-region" checked={value === "IN"} onChange={() => onChange("IN")} /> India</label>
      <label className={s.row}><input type="radio" name="business-region" checked={value === "GLOBAL"} onChange={() => onChange("GLOBAL")} /> Outside India</label>
    </div>
  );
}
