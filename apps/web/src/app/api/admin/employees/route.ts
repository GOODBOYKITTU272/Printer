import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { resolveAdminActor } from "@/lib/auth";
import { ALLOWED_EMAIL_DOMAIN } from "@/lib/constants";
import {
  listAllEmployees,
  setEmployeeActiveStatus,
  updateEmployeeRole,
  upsertEmployeesList,
} from "@/lib/db";
import { canAssignRole } from "@/lib/permissions";
import { isAllowedDomainEmail, normalizeEmail } from "@/lib/sheets";

export const dynamic = "force-dynamic";

const AddSingleSchema = z.object({
  email: z.string().email(),
  name: z.string().max(120).optional(),
  employeeId: z.string().max(60).optional(),
  active: z.boolean().optional(),
});

const BulkImportSchema = z.object({
  bulkText: z.string().min(3).max(50_000),
});

const ToggleActiveSchema = z.object({
  email: z.string().email(),
  active: z.boolean(),
});

export async function GET() {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const employees = await listAllEmployees();
  return NextResponse.json({ employees, actor });
}

export async function POST(req: Request) {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();

    if (typeof body?.bulkText === "string") {
      const parsedBulk = BulkImportSchema.safeParse(body);
      if (!parsedBulk.success) {
        return NextResponse.json(
          { error: "Invalid bulk employee text." },
          { status: 400 }
        );
      }

      const lines = parsedBulk.data.bulkText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      const items: Array<{
        email: string;
        name?: string;
        employeeId?: string;
        active: boolean;
      }> = [];

      for (const line of lines) {
        const cols = line.split(/[,\t]/).map((c) => c.trim());
        const email = normalizeEmail(cols[0] || "");
        if (!email || email === "email") continue;
        if (!isAllowedDomainEmail(email)) {
          return NextResponse.json(
            { error: `Invalid domain for "${email}". Must be @${ALLOWED_EMAIL_DOMAIN}.` },
            { status: 400 }
          );
        }
        items.push({
          email,
          name: cols[1] || "",
          employeeId: cols[2] || "",
          active: cols[3] ? cols[3].toLowerCase() !== "false" : true,
        });
      }

      const count = await upsertEmployeesList(items, {
        preserveExistingActiveAndRole: true,
      });
      await recordAudit({
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "bulk_import_employees",
        targetType: "employees",
        details: { count },
      });
      return NextResponse.json({ ok: true, count });
    }

    const parsed = AddSingleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter a valid employee email." },
        { status: 400 }
      );
    }

    const email = normalizeEmail(parsed.data.email);
    if (!isAllowedDomainEmail(email)) {
      return NextResponse.json(
        { error: `Only @${ALLOWED_EMAIL_DOMAIN} emails are allowed.` },
        { status: 400 }
      );
    }

    await upsertEmployeesList([
      {
        email,
        name: parsed.data.name || "",
        employeeId: parsed.data.employeeId || "",
        active: parsed.data.active !== false,
      },
    ]);

    return NextResponse.json({ ok: true, count: 1 });
  } catch (err) {
    console.error("POST /api/admin/employees error:", err);
    return NextResponse.json(
      { error: "Failed to save employee(s)." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    if (typeof body?.role === "string") {
      const roleParsed = z
        .object({
          email: z.string().email(),
          role: z.enum(["super_admin", "operations_admin", "operator", "user"]),
          designation: z.string().max(120).optional(),
          shift: z.enum(["morning", "night"]).nullable().optional(),
        })
        .safeParse(body);
      if (!roleParsed.success) {
        return NextResponse.json({ error: "Invalid role payload." }, { status: 400 });
      }
      if (!canAssignRole(actor.role, roleParsed.data.role)) {
        return NextResponse.json(
          { error: "Only Super Admins can assign admin privileges." },
          { status: 403 }
        );
      }
      const updated = await updateEmployeeRole(roleParsed.data);
      if (!updated) {
        return NextResponse.json({ error: "Employee not found." }, { status: 404 });
      }
      await recordAudit({
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "update_employee_role",
        targetType: "employee",
        targetId: updated.email,
        details: { role: updated.role },
      });
      return NextResponse.json({ ok: true, employee: updated });
    }
    const parsed = ToggleActiveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const updated = await setEmployeeActiveStatus(
      parsed.data.email,
      parsed.data.active
    );
    if (!updated) {
      return NextResponse.json(
        { error: "Employee not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, employee: updated });
  } catch (err) {
    console.error("PATCH /api/admin/employees error:", err);
    return NextResponse.json(
      { error: "Failed to update employee." },
      { status: 500 }
    );
  }
}
