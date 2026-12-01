import { DomainReport } from '@/components/reports/DomainReport';

export default function ReportPage() {
  return <DomainReport reportKey="occupancy" title="Occupancy" description="Current room occupancy and inventory breakdown by room type." />;
}
