import { ActivitySection } from '../components/sections'
import { PageHead } from '../components/ui'

export default function Activity() {
  return (
    <>
      <PageHead title="Activity Logs" subtitle="An audit trail of sign-ins, security changes and vault activity." />
      <ActivitySection />
    </>
  )
}
