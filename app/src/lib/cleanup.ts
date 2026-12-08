import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  getBase58Decoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit'
import type { useMobileWallet } from '@wallet-ui/react-native-kit'

import { mainnetRpc } from '@/features/wallet/data-access/mainnet-rpc'
import { waitForConfirm } from './swap'
import type { TokenAccount } from './tokens'

type Wallet = ReturnType<typeof useMobileWallet>
const PER_TX = 18
const CLOSE_ACCOUNT = 9

/** Rent that closing these accounts returns, read from each account's actual lamports. */
export const reclaimable = (accs: TokenAccount[]) => accs.reduce((s, a) => s + a.lamports, 0n)

/** Closes empty token accounts in batches. Each batch is one transaction the wallet signs and sends. */
export async function closeEmpty(wallet: Wallet, accs: TokenAccount[], onBatch?: (done: number, total: number) => void): Promise<{ signatures: string[]; confirmed: number; error?: string }> {
  const owner = wallet.account?.address
  if (!owner) throw new Error('Connect a wallet first.')
  const list = accs.filter((a) => a.closable)
  const batches: TokenAccount[][] = []
  for (let i = 0; i < list.length; i += PER_TX) batches.push(list.slice(i, i + PER_TX))
  const signatures: string[] = []
  let confirmed = 0
  for (const [i, batch] of batches.entries()) {
    onBatch?.(i, batches.length)
    const { value: blockhash } = await mainnetRpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
    const ixs = batch.map((a) => ({
      programAddress: address(a.program),
      accounts: [
        { address: address(a.pubkey), role: AccountRole.WRITABLE },
        { address: address(owner), role: AccountRole.WRITABLE },
        { address: address(owner), role: AccountRole.READONLY_SIGNER },
      ],
      data: new Uint8Array([CLOSE_ACCOUNT]),
    }))
    const msg = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayer(address(owner), m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
      (m) => appendTransactionMessageInstructions(ixs, m),
    )
    const tx = compileTransaction(msg)
    const slot = await mainnetRpc.getSlot({ commitment: 'confirmed' }).send()
    const sigs = await wallet.signAndSendTransaction(tx as any, slot)
    const raw = Array.isArray(sigs) ? sigs[0] : sigs
    const signature = typeof raw === 'string' ? raw : getBase58Decoder().decode(raw as Uint8Array)
    signatures.push(signature)
    const c = await waitForConfirm(signature)
    if (!c.confirmed) return { signatures, confirmed, error: c.error?.includes('Check the') ? c.error : 'A close transaction did not go through. Nothing else was sent.' }
    confirmed += batch.length
  }
  onBatch?.(batches.length, batches.length)
  return { signatures, confirmed }
}
