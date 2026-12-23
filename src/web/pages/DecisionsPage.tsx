import { useQuery } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { get } from '../lib/api'
import { ErrorBox, Loading, PageHeader } from '../ui/kit'
import { OwnerDecisionList, type OwnerDecisionItem } from '../components/OwnerDecisionList'
import { ownerDecisionSummary, type OwnerDecisionCounts } from '../lib/ownerDecisions'

/** Every request waiting for the Owner, from all queues, oldest first. */
export default function DecisionsPage() {
  const q = useQuery({ queryKey: ['owner-home'], queryFn: () => get<{ decisions: OwnerDecisionItem[]; counts: OwnerDecisionCounts }>('/api/owner/home'), refetchInterval: 60_000 })
  return (
    <div className="mx-auto max-w-[1000px] space-y-4">
      <PageHeader icon={<ShieldCheck size={20} />} title="Approvals waiting" subtitle={q.data ? ownerDecisionSummary(q.data.counts) : 'Everything waiting for your approval, in one list.'} />
      <section className="rounded-[12px] border border-line bg-white px-4 py-1">
        {q.isLoading ? <Loading /> : q.error ? <ErrorBox error={q.error} onRetry={() => void q.refetch()} /> : <OwnerDecisionList items={q.data!.decisions} />}
      </section>
      <p className="text-[12px] text-muted">Seal requests, deal withdrawals, delete requests, Manager decisions and company record changes all appear here, oldest first.</p>
    </div>
  )
}
