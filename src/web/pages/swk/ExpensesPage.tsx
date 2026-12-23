import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, FileSpreadsheet } from 'lucide-react'
import { PageHeader } from '../../components/os/UiKit'
import { HomeExpenseSheet } from '../../components/HomeExpenseSheet'

export default function ExpensesPage() {
  const [sp] = useSearchParams()
  const tabParam = sp.get('tab')
  const initialTab =
    tabParam === 'reports' || tabParam === 'petty_cash' || tabParam === 'company_sheet' || tabParam === 'all_staff' || tabParam === 'my_sheet'
      ? tabParam
      : 'my_sheet'

  return (
    <div className="space-y-5 pb-10">
      <PageHeader
        eyebrow="Finance & Petty Cash · SWK Properties L.L.C."
        title="Company expenses"
        subtitle="What the company spent, petty cash, VAT and approvals."
        actions={
          <Link to="/e/expenses" className="bw-btn bw-btn-outline no-underline">
            <FileSpreadsheet size={14} /> All entries <ArrowUpRight size={13} />
          </Link>
        }
      />
      <HomeExpenseSheet mode="full" initialTab={initialTab} />
    </div>
  )
}
