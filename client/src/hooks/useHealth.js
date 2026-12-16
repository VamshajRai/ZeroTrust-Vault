import { useMemo } from 'react'
import zxcvbn from 'zxcvbn'

export const DAY = 86_400_000
export const AGES = [
  { label: '30 days', ms: 30 * DAY }, { label: '90 days', ms: 90 * DAY }, { label: '180 days', ms: 180 * DAY },
  { label: '1 year', ms: 365 * DAY }, { label: '1 minute (demo)', ms: 60_000 },
]

// Password health, computed locally on decrypted items: weak, reused, old (and breached when known).
export default function useHealth(items, ageMs, breachById = {}) {
  const live = useMemo(() => items.filter((i) => !i.corrupted && i.data.password), [items])
  const scored = useMemo(() => live.map((i) => ({ i, score: zxcvbn(i.data.password.slice(0, 100)).score })), [live])

  const reusedIds = useMemo(() => {
    const groups = new Map()
    for (const { data, id } of live) groups.set(data.password, [...(groups.get(data.password) || []), id])
    return new Set([...groups.values()].filter((g) => g.length > 1).flat())
  }, [live])

  const ageOf = (i) => Date.now() - (i.data.pwChangedAt ?? Date.parse(i.createdAt))
  const weak = scored.filter((r) => r.score < 3).map((r) => r.i)
  const reused = live.filter((i) => reusedIds.has(i.id))
  const old = live.filter((i) => ageOf(i) > ageMs)
  const breached = live.filter((i) => breachById[i.id] > 0)
  const flagged = new Set([...weak, ...reused, ...old, ...breached].map((i) => i.id))
  const healthy = live.length ? Math.round(((live.length - flagged.size) / live.length) * 100) : 100
  const scoreOf = (id) => scored.find((r) => r.i.id === id)?.score ?? 0

  return { live, weak, reused, old, breached, healthy, ageOf, scoreOf }
}
