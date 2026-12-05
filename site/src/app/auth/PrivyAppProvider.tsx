/**
 * PrivyAppProvider: sign-in with a one-time code by email (Privy, headless: the code is entered on our own page) or
 * with a browser wallet that signs a nonce. Either way the API issues a Proteus AI session, which every request
 * carries, and the account is published through AuthContext.
 *
 * No wallet is made at sign-up. A business sells and takes rupees with just its email; the embedded wallet is created
 * silently (no Privy windows, no seed phrase or PIN) the first time the account takes or pays USDC (`ensureWallet`).
 * In mock mode (VITE_MOCK=1) it skips Privy entirely and provides a fake signed in user so every screen renders.
 *
 * Needs a QueryClientProvider above it (GET /api/me goes through react-query).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PrivyProvider, getIdentityToken, useCreateWallet, useLoginWithEmail, usePrivy, useSignMessage, useWallets, type ConnectedWallet, type User } from "@privy-io/react-auth";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createWalletClient, getAddress, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { defaultChain } from "@proteus/domain";
import { ApiError, api, isMock, qk, setAccessTokenGetter } from "../lib/api";
import { WalletError, walletClientFor } from "../lib/wallet";
import { browserWalletClient, hasBrowserWallet, preferredWallet } from "../lib/browserWallets";
import { walletKind, walletLinkMessage, walletLoginMessage, type Address, type MeResponse } from "../lib/types";
import { AuthContext, walletLabel, type AuthUser, type AuthValue, type AuthWallet } from "./context";

/**
 * The chain the embedded wallet talks to. Its RPC goes through the same-origin relay (POST /api/rpc,
 * reads plus eth_sendRawTransaction) so browser content blockers that block rpc.testnet.arc.io cannot
 * stop a signature or a broadcast. Chain id, currency and explorer are unchanged.
 */
const walletChainFor = () => (typeof window !== "undefined" ? { ...defaultChain(), rpcUrls: { default: { http: [`${window.location.origin}/api/rpc`] } } } : defaultChain());

export const PRIVY_APP_ID = (import.meta.env.VITE_PRIVY_APP_ID as string | undefined) ?? "cmvb0p1b901l50fl20lp1eths";

/** Dev-only key auth: VITE_DEV_USER + VITE_DEV_BUYER_KEY drive the real app and real chain without a Privy login (server needs PRIVY_DEV_BYPASS=1). */
const DEV_USER = import.meta.env.VITE_DEV_USER as string | undefined;
const DEV_KEY = import.meta.env.VITE_DEV_BUYER_KEY as `0x${string}` | undefined;

/** The Proteus AI session, kept in this browser (the same key the Circle sign-in uses). */
const SESSION_KEY = "proteus:session";
function readSession(): string | null {
  try {
    const v = localStorage.getItem(SESSION_KEY);
    return v ? (JSON.parse(v) as string) : null;
  } catch {
    return null;
  }
}
function writeSession(v: string | null) {
  try {
    if (v == null) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}

/** `appId`: the deployment's Privy app (GET /api/health), so testnet and mainnet can each use their own. */
export function PrivyAppProvider({ appId, children }: { appId?: string; children: ReactNode }) {
  if (isMock()) return <MockAuthProvider>{children}</MockAuthProvider>;
  if (DEV_USER && DEV_KEY && import.meta.env.DEV) return <DevKeyAuthProvider>{children}</DevKeyAuthProvider>;
  const walletChain = walletChainFor();
  return (
    <PrivyProvider
      appId={appId || PRIVY_APP_ID}
      config={{
        loginMethods: ["email", "wallet"],
        // No wallet at sign-up, and none of Privy's wallet windows: the embedded wallet is made and signs silently.
        embeddedWallets: { ethereum: { createOnLogin: "off" }, showWalletUIs: false },
        defaultChain: walletChain,
        supportedChains: [walletChain],
        appearance: {
          theme: "light",
          accentColor: "#012BFF",
          logo: "/assets/proteus-ai-wordmark.png",
          landingHeader: "Sign in to Proteus AI",
          showWalletLoginFirst: false,
          walletChainType: "ethereum-only",
        },
      }}
    >
      <PrivyBridge>{children}</PrivyBridge>
    </PrivyProvider>
  );
}

export default PrivyAppProvider;

function meStatusOf(q: { error: unknown; data: unknown }, enabled: boolean): AuthValue["meStatus"] {
  if (!enabled) return "idle";
  if (q.data) return "ready";
  if (q.error) return q.error instanceof ApiError && (q.error.status === 401 || q.error.status === 403) ? "unauthorized" : "error";
  return "loading";
}

function loginMethodsOf(user: User | null): string[] {
  if (!user) return [];
  const out = new Set<string>();
  for (const a of user.linkedAccounts ?? []) {
    const t = (a as { type: string }).type;
    if (t === "email") out.add("email");
    else if (t === "google_oauth") out.add("google");
    else if (t === "wallet" && (a as { walletClientType?: string }).walletClientType !== "privy") out.add("wallet");
  }
  return [...out];
}

const same = (a?: string | null, b?: string | null) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

function PrivyBridge({ children }: { children: ReactNode }) {
  const privy = usePrivy();
  const { wallets } = useWallets();
  const qc = useQueryClient();
  const emailFlow = useLoginWithEmail();
  const { createWallet } = useCreateWallet();
  const { signMessage } = useSignMessage();
  const { user } = privy;

  /* ---- The Proteus AI session -------------------------------------------------------------
   * A Privy sign-in is exchanged once for a Proteus session (POST /api/auth/privy/session, with Privy's identity
   * token so the account keeps its verified email); a browser wallet sign-in returns one directly. Every request
   * carries it, so the API always sees the account that signed in here. */
  const [session, setSessionState] = useState<string | null>(readSession);
  const setSession = useCallback((v: string | null) => {
    setSessionState(v);
    writeSession(v);
  }, []);
  const authenticated = Boolean(session);
  setAccessTokenGetter(session ? async () => session : null);

  const [exchangeError, setExchangeError] = useState<string | null>(null);
  const exchanging = useRef(false);
  useEffect(() => {
    if (!privy.ready || !privy.authenticated || session || exchanging.current || exchangeError) return;
    exchanging.current = true;
    (async () => {
      const accessToken = await privy.getAccessToken();
      if (!accessToken) throw new Error("Privy did not return a sign-in token.");
      const identityToken = await getIdentityToken().catch(() => null);
      const s = await api.privySession({ accessToken, ...(identityToken ? { identityToken } : {}) });
      setSession(s.token);
      await qc.invalidateQueries({ queryKey: qk.me });
    })()
      .catch((e: unknown) => {
        console.warn("[proteus] sign-in exchange failed", e);
        setExchangeError(e instanceof Error ? e.message : "Sign-in did not complete.");
      })
      .finally(() => {
        exchanging.current = false;
      });
  }, [privy.ready, privy.authenticated, session, exchangeError, privy, setSession, qc]);

  const meQ = useQuery<MeResponse>({ queryKey: qk.me, queryFn: api.me, enabled: authenticated, retry: false, staleTime: 30_000 });

  // A session the server no longer accepts (expired, or the account is gone): drop it. A Privy sign-in that is
  // still valid is exchanged again by the effect above; otherwise the person signs in again.
  useEffect(() => {
    if (meQ.error instanceof ApiError && meQ.error.status === 401) {
      setSession(null);
      qc.removeQueries({ queryKey: qk.me });
    }
  }, [meQ.error, setSession, qc]);

  /* ---- Wallets on the account -------------------------------------------------------------
   * Usually none at first. The embedded Privy wallet exists once the account took or paid USDC (or from before
   * wallets were made on demand). Browser wallets the person signed in with or linked are on the account too.
   * Browser extensions that merely exist are never picked up: only wallets Privy reports or the server lists. */
  type LinkedWalletAccount = { type: string; address?: string; walletClientType?: string; chainType?: string };
  const linkedWallets = useMemo<LinkedWalletAccount[]>(
    () => (privy.authenticated ? ((user?.linkedAccounts ?? []) as unknown as LinkedWalletAccount[]).filter((a) => a.type === "wallet" && a.chainType !== "solana" && Boolean(a.address)) : []),
    [privy.authenticated, user?.linkedAccounts],
  );
  const embedded: ConnectedWallet | undefined = wallets.find((w) => w.walletClientType === "privy");
  const embeddedAddr = embedded?.address ?? linkedWallets.find((a) => a.walletClientType === "privy")?.address;
  const loginWalletAddr = linkedWallets.find((a) => a.walletClientType !== "privy")?.address;
  const hasInjected = hasBrowserWallet();

  const options: AuthWallet[] = useMemo(() => {
    if (!authenticated) return [];
    const map = new Map<string, AuthWallet>();
    const add = (address: string, type: AuthWallet["type"], clientType: string | undefined, connected: boolean) => {
      let a: Address;
      try {
        a = getAddress(address) as Address;
      } catch {
        return;
      }
      const prev = map.get(a.toLowerCase());
      if (prev) {
        if (!prev.clientType && clientType) prev.clientType = clientType;
        prev.connected = prev.connected || connected;
        return;
      }
      map.set(a.toLowerCase(), { address: a, type, clientType, connected });
    };
    const live = (addr: string) => wallets.some((w) => same(w.address, addr));
    for (const a of linkedWallets) add(a.address!, a.walletClientType === "privy" ? "embedded" : "external", a.walletClientType, live(a.address!));
    for (const w of wallets) add(w.address, w.walletClientType === "privy" ? "embedded" : "external", w.walletClientType, true);
    for (const w of meQ.data?.wallets ?? []) {
      const kind = walletKind(w);
      // An embedded row Privy does not report belongs to another sign-in (an older Circle wallet): nothing here signs for it.
      if (kind === "embedded" && !same(w.address, embeddedAddr)) continue;
      add(w.address, kind, kind === "external" ? "injected" : "privy", kind === "external" ? hasInjected || live(w.address) : live(w.address));
    }
    return [...map.values()].sort((x, y) => (x.type === y.type ? 0 : x.type === "embedded" ? -1 : 1));
  }, [authenticated, linkedWallets, wallets, meQ.data?.wallets, embeddedAddr, hasInjected]);

  // The person's choice, per account, remembered in this browser; the server's primary flag mirrors it.
  const userId = meQ.data?.userId;
  const choiceKey = userId ? `proteus:active-wallet:${userId}` : null;
  const [choice, setChoice] = useState<string | null>(null);
  useEffect(() => {
    if (!choiceKey) return setChoice(null);
    try {
      setChoice(localStorage.getItem(choiceKey));
    } catch {
      setChoice(null);
    }
  }, [choiceKey]);
  const serverPrimary = meQ.data?.wallets.find((w) => w.primary)?.address;
  const has = (addr?: string | null) => Boolean(addr && options.some((o) => same(o.address, addr)));
  const activeAddr = has(choice) ? choice! : has(serverPrimary) ? serverPrimary! : has(loginWalletAddr) ? loginWalletAddr! : (embeddedAddr ?? options[0]?.address ?? null);
  const wallet: AuthWallet | null = useMemo(() => (activeAddr ? (options.find((o) => same(o.address, activeAddr)) ?? null) : null), [activeAddr, options]);
  const connected: ConnectedWallet | undefined = activeAddr ? wallets.find((w) => same(w.address, activeAddr)) : undefined;

  const setActiveWallet = useCallback(
    (address: Address) => {
      setChoice(address);
      try {
        if (choiceKey) localStorage.setItem(choiceKey, address);
      } catch {
        /* ignore */
      }
    },
    [choiceKey],
  );

  /* ---- Linking: the server learns each wallet by a signature over a one-time nonce. ---- */
  const linkTried = useRef<Set<string>>(new Set());
  const linkWith = useCallback(
    async (address: string, kind: "embedded" | "external", sign: (message: string) => Promise<string>) => {
      const { nonce } = await api.walletLinkNonce();
      const a = getAddress(address);
      const signature = await sign(walletLinkMessage(a, nonce));
      await api.linkWallet({ address: a, kind, nonce, signature });
    },
    [],
  );
  const linking = useRef(false);
  useEffect(() => {
    if (!meQ.data || linking.current) return;
    const pending = wallets.find((w) => !meQ.data!.wallets.some((x) => same(x.address, w.address)) && !linkTried.current.has(w.address.toLowerCase()));
    if (!pending) return;
    linkTried.current.add(pending.address.toLowerCase());
    linking.current = true;
    linkWith(pending.address, pending.walletClientType === "privy" ? "embedded" : "external", (m) => pending.sign(m))
      .then(() => meQ.refetch())
      .catch((e) => console.warn("[proteus] wallet link failed", e))
      .finally(() => {
        linking.current = false;
      });
  }, [meQ.data, wallets, meQ, linkWith]);

  // Mirror the active wallet to the server's primary flag once that wallet is linked.
  const primaryTried = useRef<string | null>(null);
  useEffect(() => {
    if (!meQ.data || !activeAddr) return;
    const row = meQ.data.wallets.find((w) => same(w.address, activeAddr));
    if (!row || row.primary || primaryTried.current === activeAddr.toLowerCase()) return;
    primaryTried.current = activeAddr.toLowerCase();
    api.setPrimaryWallet(activeAddr).then(() => meQ.refetch()).catch((e) => console.warn("[proteus] could not set the active wallet", e));
  }, [meQ.data, activeAddr, meQ]);

  /** The account's USDC wallet, made now if it has none: a silent embedded wallet, linked and made primary. */
  const ensuring = useRef<Promise<Address> | null>(null);
  const ensureWallet = useCallback(async (): Promise<Address> => {
    if (wallet) return wallet.address;
    if (!privy.authenticated) throw new WalletError("Connect your browser wallet to use USDC, or sign in with your email to get a wallet made for you.");
    ensuring.current ??= (async () => {
      const address = getAddress(embeddedAddr ?? (await createWallet()).address) as Address;
      const me = await meQ.refetch();
      if (!me.data?.wallets.some((w) => same(w.address, address))) {
        linkTried.current.add(address.toLowerCase());
        await linkWith(address, "embedded", async (message) => (await signMessage({ message }, { address, uiOptions: { showWalletUIs: false } })).signature);
      }
      await api.setPrimaryWallet(address).catch(() => {});
      await meQ.refetch();
      setActiveWallet(address);
      return address;
    })().finally(() => {
      ensuring.current = null;
    });
    return ensuring.current;
  }, [wallet, privy.authenticated, embeddedAddr, createWallet, meQ, linkWith, signMessage, setActiveWallet]);

  // The latest wallets Privy reports, for code that waits on a wallet it just created.
  const walletsRef = useRef(wallets);
  walletsRef.current = wallets;
  const clientOf = (c: ConnectedWallet) => walletClientFor({ address: c.address, switchChain: (id) => c.switchChain(id), getEthereumProvider: () => c.getEthereumProvider() as never });

  const getWalletClient = useCallback(async () => {
    if (!wallet) {
      // First USDC payment from this account: make the wallet now, then sign with it.
      const address = await ensureWallet();
      const deadline = Date.now() + 15_000;
      let c = walletsRef.current.find((x) => same(x.address, address));
      while (!c && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 300));
        c = walletsRef.current.find((x) => same(x.address, address));
      }
      if (!c) throw new WalletError("Your wallet is still being set up. Try again in a moment.");
      return clientOf(c);
    }
    if (connected) return clientOf(connected);
    if (wallet.type === "external") {
      if (hasInjected) return browserWalletClient(wallet.address);
      throw new WalletError(`${walletLabel(wallet)} (${wallet.address.slice(0, 6)}…${wallet.address.slice(-4)}) is not connected in this browser. Open it and connect this site.`);
    }
    throw new WalletError("Your wallet is still being set up. Try again in a moment.");
  }, [wallet, connected, ensureWallet, hasInjected]);

  /* ---- Sign in and out ---- */
  const emailCode = useMemo(
    () => ({
      send: async (email: string) => {
        setExchangeError(null);
        await emailFlow.sendCode({ email });
      },
      verify: async (code: string) => {
        setExchangeError(null);
        await emailFlow.loginWithCode({ code });
      },
    }),
    [emailFlow],
  );

  const loginWithWallet = useCallback(
    async (walletId?: string) => {
      const eth = preferredWallet(walletId)?.provider;
      if (!eth) throw new WalletError("No browser wallet was found. Install MetaMask, or sign in with your email.");
      const [first] = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      if (!first) throw new WalletError("No account was selected in the wallet.");
      const address = getAddress(first) as Address;
      const { nonce } = await api.walletLoginNonce(address);
      const signature = (await eth.request({ method: "personal_sign", params: [walletLoginMessage(address, nonce), address] })) as string;
      const s = await api.walletLogin({ address, nonce, signature });
      setSession(s.token);
      primaryTried.current = null;
      await qc.invalidateQueries({ queryKey: qk.me });
    },
    [setSession, qc],
  );

  const connectExternalWallet = useCallback(
    (address?: Address) => {
      if (privy.authenticated) {
        if (address && options.some((o) => same(o.address, address) && o.type === "external")) privy.connectWallet();
        else privy.linkWallet();
        return;
      }
      (async () => {
        const eth = preferredWallet()?.provider;
        if (!eth) throw new WalletError("No browser wallet was found.");
        const [first] = (await eth.request({ method: "eth_requestAccounts" })) as string[];
        if (!first) return;
        const a = getAddress(first) as Address;
        if (!meQ.data?.wallets.some((w) => same(w.address, a))) {
          await linkWith(a, "external", async (message) => (await eth.request({ method: "personal_sign", params: [message, a] })) as string);
          await meQ.refetch();
        }
        setActiveWallet(a);
      })().catch((e) => console.warn("[proteus] wallet link failed", e));
    },
    [privy, options, meQ, linkWith, setActiveWallet],
  );

  const logout = useCallback(async () => {
    linkTried.current = new Set();
    primaryTried.current = null;
    await api.logout().catch(() => {});
    setSession(null);
    setExchangeError(null);
    if (privy.authenticated) await privy.logout().catch(() => {});
    setAccessTokenGetter(null);
    qc.clear();
  }, [privy, setSession, qc]);

  const exportWallet = useCallback(async () => {
    if (!embedded) throw new WalletError("You have no embedded wallet yet. One is made when you first take or pay USDC.");
    await privy.exportWallet({ address: embedded.address });
  }, [privy, embedded]);

  const authUser: AuthUser | null = useMemo(
    () => (authenticated ? { id: userId ?? user?.id ?? "pending", email: meQ.data?.email ?? user?.email?.address ?? user?.google?.email, loginMethods: privy.authenticated ? loginMethodsOf(user) : ["wallet"] } : null),
    [authenticated, userId, user, meQ.data?.email, privy.authenticated],
  );

  const value: AuthValue = {
    provider: "privy",
    canExportWallet: Boolean(embedded),
    // A Privy sign-in that has not been exchanged yet is still loading (the gate waits instead of sending to /login).
    ready: privy.ready && !(privy.authenticated && !session && !exchangeError),
    authenticated,
    user: authUser,
    login: () => {
      if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
    },
    emailCode,
    loginWithWallet,
    loginError: exchangeError,
    logout,
    getAccessToken: async () => session,
    wallet,
    wallets: options,
    setActiveWallet,
    connectExternalWallet,
    me: meQ.data,
    meStatus: meStatusOf(meQ, authenticated),
    refetchMe: () => void meQ.refetch(),
    ensureWallet,
    getWalletClient,
    exportWallet,
    mock: false,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/* ------------------------------------------------------------------ */
/* Mock mode                                                           */
/* ------------------------------------------------------------------ */

const SIGNED_OUT = "proteus:mock:signed-out";
function readSignedOut(): boolean {
  try {
    return sessionStorage.getItem(SIGNED_OUT) === "1";
  } catch {
    return false;
  }
}

function MockAuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [signedOut, setSignedOut] = useState(readSignedOut);
  setAccessTokenGetter(null);
  const authenticated = !signedOut;
  const meQ = useQuery<MeResponse>({ queryKey: qk.me, queryFn: api.me, enabled: authenticated, retry: false, staleTime: 30_000 });
  const primary = meQ.data?.wallets.find((w) => w.primary) ?? meQ.data?.wallets[0];

  const setOut = (v: boolean) => {
    try {
      if (v) sessionStorage.setItem(SIGNED_OUT, "1");
      else sessionStorage.removeItem(SIGNED_OUT);
    } catch {
      /* ignore */
    }
    setSignedOut(v);
  };

  const value: AuthValue = {
    provider: "mock",
    canExportWallet: true,
    ready: true,
    authenticated,
    user: authenticated ? { id: meQ.data?.userId ?? "did:privy:mock-buyer", email: meQ.data?.email ?? "demo@proteus.dev", loginMethods: ["email"] } : null,
    login: () => setOut(false),
    logout: async () => {
      setOut(true);
      qc.clear();
    },
    getAccessToken: async () => null,
    wallet: authenticated && primary ? { address: primary.address, type: walletKind(primary), connected: true } : null,
    wallets: authenticated ? (meQ.data?.wallets ?? []).map((w) => ({ address: w.address, type: walletKind(w), connected: true })) : [],
    setActiveWallet: () => {},
    connectExternalWallet: () => window.alert("Mock mode: in the real app this connects a browser wallet."),
    me: authenticated ? meQ.data : undefined,
    meStatus: !authenticated ? "idle" : meQ.data ? "ready" : meQ.error ? "error" : "loading",
    refetchMe: () => void meQ.refetch(),
    ensureWallet: async () => {
      if (primary) return primary.address;
      throw new WalletError("Mock mode does not create wallets.");
    },
    getWalletClient: async () => {
      throw new WalletError("Mock mode does not sign or send transactions.");
    },
    exportWallet: async () => {
      window.alert("Mock mode: in the real app this opens Privy's key export window.");
    },
    mock: true,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/* ------------------------------------------------------------------ */
/* Dev key mode (never in production builds)                           */
/* ------------------------------------------------------------------ */

function DevKeyAuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const account = useMemo(() => privateKeyToAccount(DEV_KEY!), []);
  setAccessTokenGetter(null);
  const meQ = useQuery<MeResponse>({ queryKey: qk.me, queryFn: api.me, retry: false, staleTime: 30_000 });
  const linkTried = useRef(false);
  useEffect(() => {
    if (!meQ.data || linkTried.current) return;
    const addr = account.address.toLowerCase();
    if (meQ.data.wallets.some((w) => w.address.toLowerCase() === addr)) return;
    linkTried.current = true;
    (async () => {
      const { nonce } = await api.walletLinkNonce();
      const signature = await account.signMessage({ message: walletLinkMessage(account.address, nonce) });
      await api.linkWallet({ address: account.address, kind: "external", nonce, signature });
      void meQ.refetch();
    })().catch((e) => console.warn("[proteus] dev wallet link failed", e));
  }, [meQ.data, account, meQ]);
  const value: AuthValue = {
    provider: "dev",
    canExportWallet: false,
    ready: true,
    authenticated: true,
    user: { id: `did:privy:dev:${DEV_USER}`, email: meQ.data?.email ?? `${DEV_USER}@dev.local`, loginMethods: ["dev-key"] },
    login: () => {},
    logout: async () => {
      qc.clear();
    },
    getAccessToken: async () => null,
    wallet: { address: account.address, type: "external", clientType: "dev-key", connected: true },
    wallets: [{ address: account.address, type: "external", clientType: "dev-key", connected: true }, ...(meQ.data?.wallets ?? []).filter((w) => w.address.toLowerCase() !== account.address.toLowerCase()).map((w) => ({ address: w.address, type: walletKind(w), connected: false }))],
    setActiveWallet: () => {},
    connectExternalWallet: () => {},
    me: meQ.data,
    meStatus: meQ.data ? "ready" : meQ.error ? "error" : "loading",
    refetchMe: () => void meQ.refetch(),
    ensureWallet: async () => account.address,
    getWalletClient: async () => createWalletClient({ account, chain: defaultChain(), transport: http(defaultChain().rpcUrls.default.http[0]) }),
    exportWallet: async () => window.alert("Dev key mode: the key is in VITE_DEV_BUYER_KEY."),
    mock: false,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
