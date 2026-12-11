import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { ActionButton } from "../ui/ActionButton";
import { ExplorerLink, MonoValue, Notice } from "../ui/misc";
import { api, errorMessage } from "../lib/api";
import f from "./fund.module.css";
import d from "./deal.module.css";

/**
 * "Verify on Walrus": the deal's public evidence record (policy revision + deal dossier on Walrus, via Morse; testnet
 * for Arc testnet deals, mainnet for Arc mainnet deals, as the API reports per record)
 * next to the escrow transaction on Arc. Re-check fetches the blob from a Walrus aggregator and recomputes the hash.
 */
export function WalrusProof({ dealId, publicId }: { dealId?: string; publicId?: string }) {
  // Signed-in deal pages use the deal id; the public record page uses the record's public id.
  const key = dealId ?? publicId ?? "";
  const proof = useQuery({
    queryKey: ["walrus", dealId ? "deal" : "record", key],
    queryFn: () => (dealId ? api.dealWalrus(dealId) : api.reviewWalrus(key)),
    refetchInterval: (q) => (q.state.data?.status === "stored" ? false : 10_000),
    enabled: Boolean(key),
  });
  const recheck = useMutation({ mutationFn: () => (dealId ? api.dealWalrusRecheck(dealId) : api.reviewWalrusRecheck(key)) });
  const p = proof.data;
  if (!p || !p.enabled) return null;
  const network = p.networkLabel ?? (p.network === "mainnet" ? "Walrus mainnet" : "Walrus testnet");

  return (
    <div className={f.railBlock} aria-labelledby="h-walrus">
      <span className={f.label} id="h-walrus">Verify on Walrus</span>
      {p.status !== "stored" ? (
        <p className={f.railText}>
          <strong>Pending.</strong>{" "}
          {p.status === "awaiting_funding" ? "The proof is written to Walrus once the escrow is funded on Arc." : `Writing the deal dossier to ${network}. This page updates by itself.`}
          {p.lastError ? ` ${p.lastError}` : ""}
        </p>
      ) : (
        <p className={f.fine}>A public record of this deal's policy, terms hash, decision trace and settlement, stored on {network}. It holds no buyer identity.</p>
      )}
      <dl className={f.summary}>
        {p.policy && (
          <div>
            <dt>Policy revision{p.policy.network && p.policy.network !== p.network ? ` (Walrus ${p.policy.network})` : ""}</dt>
            <dd>{p.policy.url ? <MonoValue value={p.policy.blobId!} short href={p.policy.url} /> : `v${p.policy.version} (pending)`}</dd>
          </div>
        )}
        {p.policy?.revisionId != null && (
          <div>
            <dt>Policy version</dt>
            <dd>v{p.policy.version} · entry {p.policy.entryId} · rev {p.policy.revisionId}</dd>
          </div>
        )}
        {p.dossier && (
          <>
            <div>
              <dt>Dossier blob</dt>
              <dd><MonoValue value={p.dossier.blobId} short copy href={p.dossier.url} /></dd>
            </div>
            <div>
              <dt>Dossier entry</dt>
              <dd>entry {p.dossier.entryId} · rev {p.dossier.revisionId}</dd>
            </div>
          </>
        )}
        <div>
          <dt>Terms hash</dt>
          <dd><MonoValue value={p.termsHash} short copy /></dd>
        </div>
      </dl>
      <div className={d.links}>
        {p.dossier && <ExplorerLink href={p.dossier.url}>Dossier on {network}</ExplorerLink>}
        {p.arc.fundingTxUrl && <ExplorerLink href={p.arc.fundingTxUrl}>Escrow tx on Arc</ExplorerLink>}
        {p.arc.latestTxUrl && p.arc.latestTx !== p.arc.fundingTx && <ExplorerLink href={p.arc.latestTxUrl}>Latest tx on Arc</ExplorerLink>}
        {p.dossier?.publicationUrl && <ExplorerLink href={p.dossier.publicationUrl}>Publication on Sui {p.network}</ExplorerLink>}
      </div>
      {p.dossier && (
        <div className={f.actions}>
          <ActionButton variant="secondary" size="sm" onClick={() => recheck.mutate()} loading={recheck.isPending}>
            <RefreshCw size={14} aria-hidden /> Re-check
          </ActionButton>
        </div>
      )}
      {recheck.data && (
        <Notice tone={recheck.data.ok ? "success" : "danger"} title={recheck.data.ok ? "Match" : "Mismatch"}>
          <span style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span>{recheck.data.termsHashMatches ? <CheckCircle2 size={13} aria-hidden /> : <XCircle size={13} aria-hidden />} Terms hash recomputed from the Walrus blob {recheck.data.termsHashMatches ? "matches" : "does not match"} the signed hash.</span>
            <span>{recheck.data.sellerSignatureValid ? <CheckCircle2 size={13} aria-hidden /> : <XCircle size={13} aria-hidden />} Seller signature {recheck.data.sellerSignatureValid ? "verifies" : "does not verify"} over those terms.</span>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>blob {recheck.data.blobTermsHash.slice(0, 18)}… · recomputed {recheck.data.recomputedTermsHash.slice(0, 18)}…</span>
          </span>
        </Notice>
      )}
      {recheck.isError && <Notice tone="danger">{errorMessage(recheck.error)}</Notice>}
    </div>
  );
}
