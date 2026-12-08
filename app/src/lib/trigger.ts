import { getBase58Decoder, getBase64Encoder, getBase64EncodedWireTransaction, getTransactionDecoder, type Transaction } from '@solana/kit'
import type { useMobileWallet } from '@wallet-ui/react-native-kit'

import { storage } from './store'

/**
 * Jupiter Trigger API v2: stop loss and take profit as USD price orders.
 * The wallet signs a login message once, then signs a deposit that moves the tokens into the wallet's
 * Jupiter order vault. Jupiter's keeper swaps them to SOL when the price crosses the trigger.
 */
type Wallet = ReturnType<typeof useMobileWallet>
const BASE = 'https://lite-api.jup.ag/trigger/v2'
export const SOL_MINT = 'So11111111111111111111111111111111111111112'
export const MIN_ORDER_USD = 10
const ORDER_DAYS = 30

export type Order = {
  id: string
  orderType: string
  orderState: string
  inputMint: string
  outputMint: string
  initialInputAmount: string
  remainingInputAmount: string
  triggerCondition?: 'above' | 'below'
  triggerPriceUsd?: number
  tpPriceUsd?: number
  slPriceUsd?: number
  expiresAt: number
  createdAt: number
}

type Session = { access: string; refresh: string; exp: number }
const key = (owner: string) => `jup-session:${owner}`

async function call<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 30000)
  try {
    const r = await fetch(BASE + path, {
      ...init,
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
    })
    const body: any = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(body?.error ?? body?.message ?? `Jupiter returned ${r.status}`)
    return body as T
  } finally {
    clearTimeout(t)
  }
}

function saved(owner: string): Session | null {
  const raw = storage.getString(key(owner))
  if (!raw) return null
  try {
    return JSON.parse(raw) as Session
  } catch {
    return null
  }
}

export const hasSession = (owner: string) => !!saved(owner)

/** A Jupiter access token for this wallet: refreshed silently, or a new login the wallet signs. */
export async function session(wallet: Wallet, interactive = true): Promise<string | null> {
  const owner = wallet.account?.address
  if (!owner) throw new Error('Connect a wallet first.')
  const s = saved(owner)
  if (s && s.exp - Date.now() > 60_000) return s.access
  if (s?.refresh) {
    try {
      const r = await call<{ accessToken: string; refreshToken: string; expiresAt: string }>('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: s.refresh }) })
      storage.set(key(owner), JSON.stringify({ access: r.accessToken, refresh: r.refreshToken, exp: Date.parse(r.expiresAt) }))
      return r.accessToken
    } catch {
      storage.remove(key(owner))
    }
  }
  if (!interactive) return null
  const { challenge } = await call<{ challenge: string }>('/auth/challenge', { method: 'POST', body: JSON.stringify({ walletPubkey: owner, type: 'message' }) })
  const signed = await wallet.signMessages(new TextEncoder().encode(challenge))
  // Wallets return the signature alone or the message with the signature appended.
  const sig = signed.length > 64 ? signed.slice(signed.length - 64) : signed
  const v = await call<{ accessToken: string; refreshToken: string; expiresAt: string }>('/auth/verify', {
    method: 'POST',
    body: JSON.stringify({ type: 'message', walletPubkey: owner, signature: getBase58Decoder().decode(sig), authMode: 'access_refresh' }),
  })
  storage.set(key(owner), JSON.stringify({ access: v.accessToken, refresh: v.refreshToken, exp: Date.parse(v.expiresAt) }))
  return v.accessToken
}

async function vault(token: string) {
  try {
    return await call<{ vaultPubkey: string }>('/vault', {}, token)
  } catch {
    return await call<{ vaultPubkey: string }>('/vault/register', {}, token)
  }
}

function decode(b64: string): Transaction {
  return getTransactionDecoder().decode(getBase64Encoder().encode(b64)) as Transaction
}

/**
 * Places a stop loss (sell below) or take profit (sell above) for part of a holding, paid out in SOL.
 * Returns Jupiter's order id and the deposit transaction signature it reports.
 */
export async function placeOrder(
  wallet: Wallet,
  o: { mint: string; raw: bigint; side: 'sl' | 'tp'; triggerPriceUsd: number; onStage?: (s: 'login' | 'deposit' | 'signing' | 'placing') => void },
): Promise<{ id: string; txSignature: string; depositConfirmed: boolean }> {
  const owner = wallet.account?.address
  if (!owner) throw new Error('Connect a wallet first.')
  o.onStage?.('login')
  const token = (await session(wallet))!
  await vault(token)
  o.onStage?.('deposit')
  const dep = await call<{ transaction: string; requestId: string }>(
    '/deposit/craft',
    { method: 'POST', body: JSON.stringify({ inputMint: o.mint, outputMint: SOL_MINT, userAddress: owner, amount: o.raw.toString(), orderType: 'price', orderSubType: 'single' }) },
    token,
  )
  o.onStage?.('signing')
  const signed = await wallet.signTransactions(decode(dep.transaction))
  o.onStage?.('placing')
  return call('/orders/price', {
    method: 'POST',
    body: JSON.stringify({
      orderType: 'single',
      depositRequestId: dep.requestId,
      depositSignedTx: getBase64EncodedWireTransaction(signed),
      userPubkey: owner,
      inputMint: o.mint,
      outputMint: SOL_MINT,
      inputAmount: o.raw.toString(),
      triggerMint: o.mint,
      triggerCondition: o.side === 'sl' ? 'below' : 'above',
      triggerPriceUsd: Number(o.triggerPriceUsd.toPrecision(8)),
      expiresAt: Date.now() + ORDER_DAYS * 86400_000,
    }),
  }, token)
}

/** Open orders for the connected wallet. Returns null when the wallet has not logged in to Jupiter yet. */
export async function openOrders(wallet: Wallet): Promise<Order[] | null> {
  const token = await session(wallet, false)
  if (!token) return null
  const r = await call<{ orders: Order[] }>('/orders/history?state=active&limit=50&offset=0', {}, token)
  return r.orders ?? []
}

/** Two-step cancel: Jupiter stops the order, then the wallet signs the withdrawal back to itself. */
export async function cancelOrder(wallet: Wallet, id: string): Promise<{ txSignature: string }> {
  const token = (await session(wallet))!
  const c = await call<{ transaction: string; requestId: string }>(`/orders/price/cancel/${id}`, { method: 'POST' }, token)
  const signed = await wallet.signTransactions(decode(c.transaction))
  return call(`/orders/price/confirm-cancel/${id}`, { method: 'POST', body: JSON.stringify({ signedTransaction: getBase64EncodedWireTransaction(signed), cancelRequestId: c.requestId }) }, token)
}
