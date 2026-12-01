import { DomainReport } from '@/components/reports/DomainReport';

export default function ReportPage() {
  return <DomainReport reportKey="purchase-orders" title="Purchase Orders" description="Supplier purchase orders, line counts and estimated costs." />;
}
