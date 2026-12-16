// Cryptographically secure password generator (crypto.getRandomValues, not Math.random).
const SETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?',
}

// Rejection sampling: no modulo bias.
function randInt(max) {
  const limit = Math.floor(0x100000000 / max) * max
  const a = new Uint32Array(1)
  do crypto.getRandomValues(a); while (a[0] >= limit)
  return a[0] % max
}

export function generatePassword({ length = 20, lower = true, upper = true, digits = true, symbols = true } = {}) {
  const pools = Object.entries({ lower, upper, digits, symbols }).filter(([, on]) => on).map(([k]) => SETS[k])
  if (!pools.length) return ''
  const all = pools.join('')
  const out = pools.map((p) => p[randInt(p.length)]) // at least one from every chosen set
  while (out.length < length) out.push(all[randInt(all.length)])
  for (let i = out.length - 1; i > 0; i--) { // Fisher-Yates shuffle
    const j = randInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]]
  }
  return out.slice(0, length).join('')
}
