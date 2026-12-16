import { useTheme } from '../context/ThemeContext'
import Icon from './Icon'

export default function ThemeToggle({ withLabel = false }) {
  const { resolved, toggle } = useTheme()
  const dark = resolved === 'dark'
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'
  if (withLabel) {
    return (
      <button type="button" className="btn btn-ghost btn-sm" onClick={toggle} aria-label={label} title={label}>
        <Icon name={dark ? 'sun' : 'moon'} size={16} />{dark ? 'Light mode' : 'Dark mode'}
      </button>
    )
  }
  return (
    <button type="button" className="icon-btn" onClick={toggle} aria-label={label} title={label}>
      <Icon name={dark ? 'sun' : 'moon'} />
    </button>
  )
}
