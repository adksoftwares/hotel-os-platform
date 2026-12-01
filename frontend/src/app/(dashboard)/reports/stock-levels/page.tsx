import { DomainReport } from '@/components/reports/DomainReport';

export default function ReportPage() {
  return <DomainReport reportKey="stock-levels" title="Stock Levels" description="Current stock balances by inventory item and storage location." />;
}
