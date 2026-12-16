import { DevicesSection, SessionsSection } from '../components/sections'
import { PageHead } from '../components/ui'

export default function Devices() {
  return (
    <>
      <PageHead title="Devices & Sessions" subtitle="Browsers that can access your vault, and where you are signed in." />
      <div className="sections">
        <DevicesSection />
        <SessionsSection />
      </div>
    </>
  )
}
