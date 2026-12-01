import { DomainReport } from '@/components/reports/DomainReport';

export default function ReportPage() {
  return <DomainReport reportKey="system-logs" title="System Logs" description="Recent property-scoped audit and system activity records." />;
}
