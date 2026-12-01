import { DomainReport } from '@/components/reports/DomainReport';

export default function ReportPage() {
  return <DomainReport reportKey="tax" title="Tax Report" description="Invoice tax totals and configured property tax rules." />;
}
