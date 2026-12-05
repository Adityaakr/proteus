import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { LogIn, Mail, Wallet } from "lucide-react";
import { T_DEFAULT } from "../../lib/motion";
import { Wordmark } from "../layouts/Wordmark";
import { ActionButton } from "../ui/ActionButton";
import { Card } from "../ui/Card";
import { Field } from "../ui/Field";
import { Notice } from "../ui/misc";
import { browserWallets, preferredWallet, type BrowserWallet } from "../lib/browserWallets";
import { useAuth } from "./useAuth";
import { api, qk } from "../lib/api";
import { safeNext } from "./RequireAuth";
import "../app.css";
import s from "./auth.module.css";

export default function LoginPage() {
  const auth = useAuth();
  const { ready, authenticated, login, mock, provider } = auth;
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const navigate = useNavigate();

  // Once signed in, go to `next`. Mock mode keeps the page visible until the button is used.
  useEffect(() => {
    if (ready && authenticated && !mock) navigate(next, { replace: true });
  }, [ready, authenticated, mock, next, navigate]);

  const go = () => {
    login();
    navigate(next, { replace: true });
  };

  return (
    <div data-app className={s.page}>
      <a href="#login-main" className="app-skip-link">Skip to content</a>
      <header className={s.top}>
        <Wordmark />
      </header>
      <main id="login-main" tabIndex={-1} className={s.main}>
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={T_DEFAULT} className={s.cardWrap}>
          <Card>
            <div className={s.head}>
              <h1 className={`${s.title} ${s.titleLong}`}>The deal network for small businesses and AI agents</h1>
            </div>
            {mock ? (
              <ActionButton size="lg" fullWidth onClick={go} iconLeft={<LogIn size={16} strokeWidth={2} />}>
                Continue as the demo user
              </ActionButton>
            ) : provider === "circle" ? (
              <CircleSignIn onDone={() => navigate(next, { replace: true })} />
            ) : (
              <EmailCodeSignIn />
            )}
          </Card>
        </motion.div>
      </main>
    </div>
  );
}

/**
 * Privy: email, then the 6-digit code sent to it, on this page. No wallet, PIN or seed phrase. A browser wallet stays
 * available for accounts that signed in with one before.
 */
function EmailCodeSignIn() {
  const { emailCode, loginWithWallet, loginError, ready } = useAuth();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState<"send" | "verify" | "wallet" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasWallet, setHasWallet] = useState(false);
  useEffect(() => setHasWallet(browserWallets().length > 0), []);
  const shown = error ?? loginError ?? null;

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    const v = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return setError("Enter a valid email address.");
    setBusy("send");
    setError(null);
    try {
      await emailCode!.send(v);
      setSentTo(v);
      setCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "We could not send the code. Try again.");
    } finally {
      setBusy(null);
    }
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) return setError("Enter the 6-digit code from the email.");
    setBusy("verify");
    setError(null);
    try {
      await emailCode!.verify(code.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code did not work. Check it, or send a new one.");
    } finally {
      setBusy(null);
    }
  };
  const wallet = async () => {
    setBusy("wallet");
    setError(null);
    try {
      await loginWithWallet!();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wallet sign-in did not complete.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={s.form}>
      {sentTo ? (
        <form className={s.form} onSubmit={verify} noValidate>
          <p className={s.lede}>We sent a 6-digit code to <strong>{sentTo}</strong>.</p>
          <Field className={s.code} label="Code" hideLabel value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(null); }} placeholder="123456" autoComplete="one-time-code" inputMode="numeric" autoFocus />
          <ActionButton type="submit" size="lg" fullWidth loading={busy === "verify"} loadingLabel="Signing in" iconLeft={<LogIn size={16} strokeWidth={2} />}>
            Sign in
          </ActionButton>
          <ActionButton type="button" variant="secondary" size="md" fullWidth onClick={() => { setSentTo(null); setError(null); }} disabled={busy != null}>
            Use a different email
          </ActionButton>
        </form>
      ) : (
        <form className={s.form} onSubmit={send} noValidate>
          <Field label="Email" hideLabel type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} placeholder="you@company.com" autoComplete="email" inputMode="email" autoFocus />
          <ActionButton type="submit" size="lg" fullWidth loading={busy === "send" || !ready} loadingLabel={ready ? "Sending your code" : "Loading"} iconLeft={<Mail size={16} strokeWidth={2} />}>
            Continue with email
          </ActionButton>
        </form>
      )}
      {shown && <Notice tone="danger">{shown}</Notice>}
      <p className={s.lede} style={{ fontSize: 13 }}>
        No wallet or crypto needed. Get paid in rupees to your own UPI ID or payment gateway, and in USDC from buyers worldwide when you want it.
      </p>
      {hasWallet && !sentTo && (
        <ActionButton variant="ghost" size="sm" onClick={wallet} loading={busy === "wallet"} loadingLabel="Check your wallet" disabled={busy != null && busy !== "wallet"} iconLeft={<Wallet size={14} strokeWidth={2} />}>
          Sign in with a browser wallet
        </ActionButton>
      )}
    </div>
  );
}

/** Circle: email OTP (the code entry opens in Circle's window) or a browser wallet signing a nonce. */
function CircleSignIn({ onDone }: { onDone: () => void }) {
  const { emailLogin, loginWithWallet } = useAuth();
  const health = useQuery({ queryKey: qk.health, queryFn: api.health, staleTime: 60_000, retry: false });
  const emailAvailable = health.data?.auth?.circleEmail !== false;
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // One button per installed wallet, so the person picks: window.ethereum belongs to whichever extension injected last.
  const ordered = () => { const all = browserWallets(); const first = preferredWallet()?.id; return [...all.filter((w) => w.id === first), ...all.filter((w) => w.id !== first)]; };
  const [wallets, setWallets] = useState<BrowserWallet[]>(ordered);
  useEffect(() => setWallets(ordered()), []);
  const hasWallet = wallets.length > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Enter a valid email address.");
    setBusy("email");
    setError(null);
    try {
      await emailLogin!(email.trim());
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in did not complete.");
    } finally {
      setBusy(null);
    }
  };
  const wallet = async (id?: string) => {
    setBusy(id ?? "wallet");
    setError(null);
    try {
      await loginWithWallet!(id);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wallet sign-in did not complete.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={s.form}>
      {emailAvailable && (
        <form className={s.form} onSubmit={submit} noValidate>
          <Field label="Email" hideLabel type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} placeholder="you@company.com" autoComplete="email" inputMode="email" autoFocus />
          <ActionButton type="submit" size="lg" fullWidth loading={busy === "email"} loadingLabel="Check your inbox" iconLeft={<Mail size={16} strokeWidth={2} />}>
            Continue with email
          </ActionButton>
        </form>
      )}
      {wallets.length > 1 ? (
        wallets.map((x, i) => (
          <ActionButton key={x.id} variant={emailAvailable || i > 0 ? "secondary" : "primary"} size="lg" fullWidth onClick={() => wallet(x.id)} loading={busy === x.id} loadingLabel={`Check ${x.name}`} disabled={busy != null && busy !== x.id} iconLeft={x.icon ? <img src={x.icon} alt="" width={18} height={18} style={{ borderRadius: 4 }} /> : <Wallet size={16} strokeWidth={2} />}>
            Continue with {x.name}
          </ActionButton>
        ))
      ) : (hasWallet || !emailAvailable) && (
        <ActionButton variant={emailAvailable ? "secondary" : "primary"} size="lg" fullWidth onClick={() => wallet(wallets[0]?.id)} loading={busy != null && busy !== "email"} loadingLabel="Check your wallet" iconLeft={<Wallet size={16} strokeWidth={2} />}>
          Continue with a wallet
        </ActionButton>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
      <p className={s.lede} style={{ fontSize: 13 }}>
        {emailAvailable ? `Email creates a wallet for you, secured by Circle and a PIN only you know.${hasWallet ? " Or bring your own." : ""}` : "Sign in with MetaMask or another browser wallet on Arc. Email sign-in with a Circle wallet arrives on mainnet with Circle production access."}
      </p>
    </div>
  );
}
