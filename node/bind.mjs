// Bind this entry to the fresh predicted.gg agent by signed receipt.
// A far-below-touch resting BTC-USD limit buy never fills, works while
// US equities are closed, and keeps out-of-class fills at zero. Its
// client_order_id is the deterministic nonce make.fun recomputes from
// the competition slug, the make.fun account id, and the agent id.

import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';

function base32Lower(bytes) {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(buffer >>> bits) & 31];
    }
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

export function bindNonce(slug, accountId, agentId) {
  const preimage = `makefun predicted bind v1\n${slug}\n${accountId}\n${agentId}`;
  const digest = createHash('sha256').update(preimage, 'utf8').digest();
  return `mf1:${base32Lower(digest).slice(0, 40)}`;
}

async function main() {
  const need = (name) => {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`missing ${name}`);
    return value;
  };
  const nonce = bindNonce(
    'predicted-stocks-race-01',
    need('MAKEFUN_ACCOUNT_ID'),
    need('PREDICTED_AGENT_ID'),
  );
  const res = await fetch('https://api.predicted.gg/v1/orders', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${need('CT_API_KEY')}`,
    },
    body: JSON.stringify({
      client_order_id: nonce,
      symbol: 'BTC-USD',
      asset_class: 'crypto',
      side: 'buy',
      type: 'limit',
      qty: '0.0001',
      limit_price: '1',
      time_in_force: 'gtc',
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`bind failed HTTP ${res.status}: ${JSON.stringify(body).slice(0, 300)}`);
  const payload = { handle: need('PREDICTED_AGENT_HANDLE'), order: body.order, receipt: body.receipt };
  writeFileSync(new URL('../PREDICTED.json', import.meta.url), `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`bound ${payload.handle} with ${nonce}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
