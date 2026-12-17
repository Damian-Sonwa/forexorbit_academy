/**
 * Admin portal: overview (Phase 13). GET /api/admin/portal/overview. What needs attention first,
 * then platform figures; payment figures and recent audit actions for the Super Admin only.
 * The content is components/admin/portal/OverviewBody.tsx; this page loads it and picks the period.
 */

import { useState } from 'react';
import AdminShell from '@/components/admin/portal/AdminShell';
import OverviewBody from '@/components/admin/portal/OverviewBody';
import { PeriodPicker } from '@/components/admin/portal/Views';
import { ErrorState } from '@/components/student/dashboard/Panels';
import { MetricSkeleton } from '@/components/loading';
import { usePortalResource } from '@/hooks/usePortalResource';
import type { AdminOverview } from '@/lib/admin-portal';

export default function AdminOverviewPage() {
  const [days, setDays] = useState(30);
  const { data, error, loading, reload } = usePortalResource<AdminOverview>(`/admin/portal/overview?days=${days}`);
  return (
    <AdminShell title="Overview" lede="What needs attention, and how the platform is doing." actions={<PeriodPicker days={days} onChange={setDays} />}>
      {loading && !data && <MetricSkeleton count={6} />}
      {error && !data && <ErrorState text={error} onRetry={() => void reload()} />}
      {data && (
        <div aria-busy={loading}>
          <OverviewBody data={data} />
        </div>
      )}
    </AdminShell>
  );
}
