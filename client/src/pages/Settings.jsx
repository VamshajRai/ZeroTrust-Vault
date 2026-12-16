import { AppearanceSection, AutoLogoutSection, BackupSection, DeleteSection, PasswordSection } from '../components/sections'
import { PageHead } from '../components/ui'

export default function Settings() {
  return (
    <>
      <PageHead title="Settings" subtitle="Appearance, auto logout, master password, backups and account." />
      <div className="sections">
        <AppearanceSection />
        <AutoLogoutSection />
        <PasswordSection />
        <BackupSection />
        <DeleteSection />
      </div>
    </>
  )
}
