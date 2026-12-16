import Logo from './Logo'
import ThemeToggle from './ThemeToggle'

// Sign in / create account: just the form, on the page.
export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="auth">
      <header className="wrap auth-top">
        <Logo />
        <ThemeToggle />
      </header>
      <main className="wrap auth-body">
        <div className="auth-card">
          <h1>{title}</h1>
          {subtitle && <p className="sub">{subtitle}</p>}
          {children}
          {footer && <p className="auth-foot">{footer}</p>}
        </div>
      </main>
    </div>
  )
}
