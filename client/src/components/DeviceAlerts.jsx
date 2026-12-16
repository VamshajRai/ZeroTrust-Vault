import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import useDevices from './useDevices'
import Icon from './Icon'

// In-page alert for logins from new devices. The primary device can approve/deny right here.
export default function DeviceAlerts() {
  const { loggedIn } = useAuth()
  if (!loggedIn) return null
  return <Alerts />
}

function Alerts() {
  const { data, reload } = useDevices(8000)
  const pending = data?.devices.filter((d) => d.status === 'pending') || []
  if (!pending.length) return null
  const isPrimary = data.me.isPrimary

  const act = async (id, verb) => { try { await api.post(`/devices/${id}/${verb}`) } finally { reload() } }

  return (
    <div className="alerts" role="alert">
      {pending.map((d) => (
        <div className="alert-bar alert" key={d.id}>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <Icon name="alert" size={18} style={{ marginTop: 2 }} />
            <div>
              <div><b>New device login:</b> {d.label} <span className="muted">from {d.ip}</span></div>
              <div className="small text-2">
                {isPrimary ? 'If this was not you, deny it and change your master password.'
                  : 'Waiting for your primary device to approve or deny it.'}
              </div>
            </div>
          </div>
          {isPrimary && (
            <div className="row">
              <button className="btn btn-primary btn-sm" onClick={() => act(d.id, 'approve')}>Approve</button>
              <button className="btn btn-outline btn-sm danger" onClick={() => act(d.id, 'deny')}>Deny</button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
