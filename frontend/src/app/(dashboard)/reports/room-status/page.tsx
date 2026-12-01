import { DomainReport } from '@/components/reports/DomainReport';

export default function ReportPage() {
  return <DomainReport reportKey="room-status" title="Room Status" description="Live room occupancy, housekeeping and operational status." />;
}
