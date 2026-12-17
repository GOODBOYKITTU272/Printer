import { HomeFlow } from "@/components/employee/HomeFlow";
import { ANONYMOUS_EMPLOYEE_SESSION, resolveEmployeeSession } from "@/lib/auth";
import { getSystemStatus } from "@/lib/system-status";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [initialSystemStatus, initialSession] = await Promise.all([
    getSystemStatus().catch(() => null),
    resolveEmployeeSession()
      .then((res) => res.session)
      .catch(() => ANONYMOUS_EMPLOYEE_SESSION),
  ]);

  return (
    <HomeFlow
      initialSystemStatus={initialSystemStatus}
      initialSession={initialSession}
    />
  );
}
