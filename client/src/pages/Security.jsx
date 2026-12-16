import { useNavigate } from 'react-router-dom'
import { useVault } from '../context/VaultContext'
import HealthPanel from '../components/HealthPanel'
import { MfaSection } from '../components/sections'
import { Card, PageHead } from '../components/ui'

export default function Security() {
  const { items, loading } = useVault()
  const nav = useNavigate()
  return (
    <>
      <PageHead title="Security" subtitle="Your authentication settings and the health of your passwords." />
      <div className="sections">
        <MfaSection />
        <Card title="Password health" subtitle="Weak, reused, old and breached passwords, checked locally on your device.">
          {loading ? <p className="muted">Decrypting…</p> : <HealthPanel items={items} onEdit={(it) => nav(`/vault?edit=${it.id}`)} />}
        </Card>
      </div>
    </>
  )
}
