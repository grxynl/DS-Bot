import { fromBase64Url, toBase64Url } from './keys.ts'
import { parsePairingUri, pairingUri, type PairingOffer } from './pairing.ts'

const PREFIX = 'awb1.'
const MAX_LENGTH = 4096

function checkedOffer(offer: PairingOffer): PairingOffer {
  const parsed = parsePairingUri(pairingUri(offer))
  const server = new URL(parsed.server)
  const local = server.protocol === 'ws:' && ['localhost', '127.0.0.1', '[::1]'].includes(server.hostname)
  if ((server.protocol !== 'wss:' && !local) || server.username || server.password || server.search || server.hash
    || !/^[A-Za-z0-9_-]{43}$/.test(parsed.code)) throw new Error('Invalid computer connection key.')
  return parsed
}

/** 自包含连接密钥携带主机公钥与中转地址，不需要另一个凭据查询服务。 */
export function connectionKey(offer: PairingOffer): string {
  const encoded = PREFIX + toBase64Url(new TextEncoder().encode(pairingUri(checkedOffer(offer))))
  if (encoded.length > MAX_LENGTH) throw new Error('Invalid computer connection key.')
  return encoded
}

export function parseConnectionKey(input: string): PairingOffer {
  try {
    const text = input.trim()
    if (!text.startsWith(PREFIX) || text.length > MAX_LENGTH) throw new Error()
    return checkedOffer(parsePairingUri(new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(text.slice(PREFIX.length)))))
  } catch {
    throw new Error('Invalid computer connection key.')
  }
}
