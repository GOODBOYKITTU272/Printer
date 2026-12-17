import { insertAdminAuditLog } from "@/lib/db";

export async function recordAudit(input: {
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await insertAdminAuditLog(input);
  } catch (err) {
    console.error("Admin audit log error:", err);
  }
}
