import { Link } from 'react-router-dom'

// A square keyhole: the whole identity is one shape.
export function Mark({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="1.75" y="1.75" width="16.5" height="16.5" rx="2" />
      <circle cx="10" cy="8.4" r="2.2" fill="currentColor" stroke="none" />
      <path d="M10 10.4v4.8" strokeWidth="2" strokeLinecap="square" />
    </svg>
  )
}

export default function Logo({ to = '/' }) {
  return (
    <Link to={to} className="brand" aria-label="Zero Trust Vault home">
      <span className="brand-mark"><Mark /></span>
      <span>Zero Trust Vault</span>
    </Link>
  )
}
