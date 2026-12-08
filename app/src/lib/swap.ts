import { address, getBase58Decoder, getBase64Encoder, getTransactionDecoder, type Transaction } from '@solana/kit'
import type { useMobileWallet } from '@wallet-ui/react-native-kit'

import { mainnetRpc } from '@/features/wallet/data-access/mainnet-rpc'
import { api, type Quote } from './api'

type Wallet = ReturnType<typeof useMobileWallet>
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const FEE_BUFFER_LAMPORTS = 3_000_000n // network fee, priority fee and a new token account

export type SwapResult =
  | { kind: 'sent'; signature: string; confirmed: boolean; error?: string }
  | { kind: 'signed-only'; reason: string; balance: string }

export async function walletBalances(owner: string) {
  const [sol, usdc] = await Promise.all([
    mainnetRpc.getBalance(address(owner), { commitment: 'confirmed' }).send().then((r) => r.value),
    mainnetRpc
      .getTokenAccountsByOwner(address(owner), { mint: address(USDC_MINT) }, { encoding: 'jsonParsed', commitment: 'confirmed' })
      .send()
      .then((r) => r.value.reduce((s, a: any) => s + BigInt(a.account.data.parsed.info.tokenAmount.amount), 0n))
      .catch(() => 0n),
  ])
  return { lamports: sol, usdcBase: usdc }
}

async function waitForConfirm(signature: string, timeoutMs = 60000): Promise<{ confirmed: boolean; error?: string }> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const r = await mainnetRpc.getSignatureStatuses([signature as any], { searchTransactionHistory: false }).send().catch(() => null)
    const s = r?.value?.[0]
    if (s?.err) return { confirmed: false, error: 'The swap failed on chain, usually from price movement past the slippage limit.' }
    if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) return { confirmed: true }
    await new Promise((res) => setTimeout(res, 1500))
  }
  return { confirmed: false, error: 'Still waiting for the network. Check the transaction link.' }
}

/**
 * Builds a Jupiter swap for the connected wallet and hands it to the wallet over Mobile Wallet Adapter.
 * Funded wallets sign and send on mainnet. A wallet without enough balance only signs, so the flow can be
 * tested end to end without moving funds.
 */
export async function runSwap(wallet: Wallet, opts: { mint: string; amount: string; unit: 'sol' | 'usdc'; onStage?: (s: 'building' | 'signing' | 'sending' | 'confirming') => void }): Promise<SwapResult & { quote: Quote }> {
  const account = wallet.account?.address
  if (!account) throw new Error('Connect a wallet first.')
  opts.onStage?.('building')
  const [built, bal] = await Promise.all([api.swap(opts.mint, opts.amount, opts.unit, account), walletBalances(account)])
  const tx = getTransactionDecoder().decode(getBase64Encoder().encode(built.transaction)) as Transaction
  const inBase = BigInt(built.quote.inAmount)
  const enough = opts.unit === 'sol' ? bal.lamports >= inBase + FEE_BUFFER_LAMPORTS : bal.usdcBase >= inBase && bal.lamports >= FEE_BUFFER_LAMPORTS
  const balanceText = opts.unit === 'sol' ? `${(Number(bal.lamports) / 1e9).toFixed(4)} SOL` : `${(Number(bal.usdcBase) / 1e6).toFixed(2)} USDC`

  opts.onStage?.('signing')
  if (!enough) {
    await wallet.signTransactions(tx)
    return { kind: 'signed-only', reason: 'Not enough balance to send', balance: balanceText, quote: built.quote }
  }
  const { value: slot } = await mainnetRpc.getSlot({ commitment: 'confirmed' }).send().then((s) => ({ value: s }))
  const sigs = await wallet.signAndSendTransaction(tx, slot)
  const raw = Array.isArray(sigs) ? sigs[0] : sigs
  const signature = typeof raw === 'string' ? raw : getBase58Decoder().decode(raw as Uint8Array)
  opts.onStage?.('confirming')
  const c = await waitForConfirm(signature)
  return { kind: 'sent', signature, confirmed: c.confirmed, error: c.error, quote: built.quote }
}

/** Sells a token back to SOL through Jupiter. The wallet signs and sends; nothing is faked if the wallet refuses. */
export async function runSell(wallet: Wallet, opts: { mint: string; raw: bigint; onStage?: (s: 'building' | 'signing' | 'sending' | 'confirming') => void }) {
  const account = wallet.account?.address
  if (!account) throw new Error('Connect a wallet first.')
  if (opts.raw <= 0n) throw new Error('This wallet holds none of this token.')
  opts.onStage?.('building')
  const [built, bal] = await Promise.all([api.sell(opts.mint, opts.raw.toString(), account), walletBalances(account)])
  const tx = getTransactionDecoder().decode(getBase64Encoder().encode(built.transaction)) as Transaction
  opts.onStage?.('signing')
  if (bal.lamports < 1_000_000n) {
    await wallet.signTransactions(tx)
    return { kind: 'signed-only' as const, reason: 'Not enough SOL for the network fee', balance: `${(Number(bal.lamports) / 1e9).toFixed(4)} SOL`, quote: built.quote }
  }
  const slot = await mainnetRpc.getSlot({ commitment: 'confirmed' }).send()
  const sigs = await wallet.signAndSendTransaction(tx, slot)
  const raw = Array.isArray(sigs) ? sigs[0] : sigs
  const signature = typeof raw === 'string' ? raw : getBase58Decoder().decode(raw as Uint8Array)
  opts.onStage?.('confirming')
  const c = await waitForConfirm(signature)
  return { kind: 'sent' as const, signature, confirmed: c.confirmed, error: c.error, quote: built.quote }
}

export { waitForConfirm }
