import type { EmployeeRole } from "@/types/print";

export interface RoleCapabilities {
  unlimitedPrinting: boolean;
  canAccessAdmin: boolean;
  canApproveJobs: boolean;
  approvalLimitPages: number | null;
  canViewAnalytics: boolean;
  canManageEmployees: boolean;
  canManageAdmins: boolean;
  canChangePolicies: boolean;
  canViewAllShifts: boolean;
  canSubmitChecklist: boolean;
  canExportReports: boolean;
}

const CAPABILITIES_BY_ROLE: Record<EmployeeRole, RoleCapabilities> = {
  super_admin: {
    unlimitedPrinting: true,
    canAccessAdmin: true,
    canApproveJobs: true,
    approvalLimitPages: null,
    canViewAnalytics: true,
    canManageEmployees: true,
    canManageAdmins: true,
    canChangePolicies: true,
    canViewAllShifts: true,
    canSubmitChecklist: true,
    canExportReports: true,
  },
  operations_admin: {
    unlimitedPrinting: true,
    canAccessAdmin: true,
    canApproveJobs: true,
    approvalLimitPages: null,
    canViewAnalytics: true,
    canManageEmployees: true,
    canManageAdmins: false,
    canChangePolicies: false,
    canViewAllShifts: true,
    canSubmitChecklist: true,
    canExportReports: true,
  },
  operator: {
    unlimitedPrinting: false,
    canAccessAdmin: false,
    canApproveJobs: true,
    approvalLimitPages: 30,
    canViewAnalytics: false,
    canManageEmployees: false,
    canManageAdmins: false,
    canChangePolicies: false,
    canViewAllShifts: true,
    canSubmitChecklist: true,
    canExportReports: false,
  },
  user: {
    unlimitedPrinting: false,
    canAccessAdmin: false,
    canApproveJobs: false,
    approvalLimitPages: 0,
    canViewAnalytics: false,
    canManageEmployees: false,
    canManageAdmins: false,
    canChangePolicies: false,
    canViewAllShifts: false,
    canSubmitChecklist: false,
    canExportReports: false,
  },
};

export function normalizeRole(raw: string | null | undefined): EmployeeRole {
  if (raw === "super_admin") return "super_admin";
  if (raw === "operations_admin") return "operations_admin";
  if (raw === "operator") return "operator";
  // Transitional fallback if an existing DB row still holds legacy 'admin'
  if (raw === "admin") return "super_admin";
  return "user";
}

export function getRoleCapabilities(role: EmployeeRole): RoleCapabilities {
  return CAPABILITIES_BY_ROLE[role] ?? CAPABILITIES_BY_ROLE.user;
}

export function hasUnlimitedPrinting(role: EmployeeRole): boolean {
  return getRoleCapabilities(role).unlimitedPrinting;
}

export function canApprovePageCount(
  role: EmployeeRole,
  totalPrintPages: number
): boolean {
  const caps = getRoleCapabilities(role);
  if (!caps.canApproveJobs) return false;
  if (caps.approvalLimitPages === null) return true;
  return totalPrintPages <= caps.approvalLimitPages;
}

export function canAssignRole(
  actorRole: EmployeeRole,
  targetRole: EmployeeRole
): boolean {
  if (actorRole === "super_admin") return true;
  if (actorRole === "operations_admin") {
    return targetRole === "user" || targetRole === "operator";
  }
  return false;
}
