// Have I Been Pwned "Pwned Passwords" check using k-anonymity:
// only the first 5 hex characters of the SHA-1 hash ever leave the browser; the full hash and the
// password never do. The matching is done locally against the returned list of suffixes.
const enc = new TextEncoder()

export async function pwnedCount(password, signal) {
  const digest = await crypto.subtle.digest('SHA-1', enc.encode(password))
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
  const prefix = hex.slice(0, 5)
  const suffix = hex.slice(5)
  const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
    headers: { 'Add-Padding': 'true' }, // hides the true response size
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
  if (!res.ok) throw new Error('breach service unavailable')
  for (const line of (await res.text()).split('\n')) {
    const [s, n] = line.trim().split(':')
    if (s === suffix) return Number(n) || 0 // padded dummy rows have a count of 0
  }
  return 0
}
