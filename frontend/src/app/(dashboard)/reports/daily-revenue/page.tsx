import { DomainReport } from '@/components/reports/DomainReport';

export default function ReportPage() {
  return <DomainReport reportKey="daily-revenue" title="Daily Revenue" description="Payment records and captured financial activity for the selected period." />;
}
