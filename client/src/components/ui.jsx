import { useState } from 'react'
import Icon from './Icon'

export const STRENGTH = ['Very weak', 'Weak', 'Fair', 'Good', 'Strong']

export function Field({ label, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
    </label>
  )
}

// Password input with a show/hide toggle. Behaviour is identical to a plain password input.
// Pass show/onToggle to control visibility from the parent (e.g. after "Generate").
export function PasswordInput({ value, onChange, show: showProp, onToggle, ...rest }) {
  const [inner, setInner] = useState(false)
  const show = showProp ?? inner
  const toggle = onToggle ?? (() => setInner((s) => !s))
  return (
    <div className="input-wrap">
      <input className="input" type={show ? 'text' : 'password'} value={value} onChange={onChange} {...rest} />
      <button type="button" className="icon-btn" aria-label={show ? 'Hide password' : 'Show password'} onClick={toggle}>
        <Icon name={show ? 'eyeOff' : 'eye'} size={16} />
      </button>
    </div>
  )
}

export function Strength({ score }) {
  return (
    <div className="strength" data-score={score} aria-live="polite">
      <i /><i /><i /><i />
      <span>{STRENGTH[score]}</span>
    </div>
  )
}

const MSG_ICON = { err: 'alert', ok: 'check', warn: 'alert', info: 'info' }
export function Msg({ kind = 'info', children, ...rest }) {
  return (
    <div className={`msg ${kind}`} role={kind === 'err' ? 'alert' : 'status'} {...rest}>
      <Icon name={MSG_ICON[kind]} size={15} />
      <div>{children}</div>
    </div>
  )
}

export function IconButton({ icon, label, pressed, className = '', ...rest }) {
  return (
    <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label}
      {...(pressed !== undefined ? { 'aria-pressed': pressed } : {})} {...rest}>
      <Icon name={icon} size={16} />
    </button>
  )
}

export function Empty({ title, children, action }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}

export function PageHead({ title, subtitle, children }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="page-tools">{children}</div>}
    </div>
  )
}

// A titled block on a settings-style page: heading on the left, content on the right, a rule between blocks.
export function Card({ title, subtitle, action, children }) {
  return (
    <section className="sec">
      <div className="sec-head">
        <h3>{title}</h3>
        {subtitle && <p>{subtitle}</p>}
        {action && <div className="sec-action">{action}</div>}
      </div>
      <div className="sec-body">{children}</div>
    </section>
  )
}
