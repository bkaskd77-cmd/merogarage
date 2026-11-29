/** Staff roles inside one garage. Must match the `member_role` enum in the database. */
export const ROLES = ["owner", "manager", "mechanic", "cashier"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "garage.manage", // garage profile, plan, delete
  "staff.manage", // invite/remove staff, change roles
  "customer.write",
  "customer.archive", // hide customers/vehicles (never hard-deleted)
  "job.write",
  "payment.record",
  "reminder.send",
  "report.view",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MATRIX: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS,
  manager: ["staff.manage", "customer.write", "customer.archive", "job.write", "payment.record", "reminder.send", "report.view"],
  mechanic: ["customer.write", "job.write"],
  cashier: ["customer.write", "payment.record", "report.view"],
};

/** UI hint only. The database (RLS + functions) is the real gatekeeper. */
export function can(role: Role, permission: Permission): boolean {
  return MATRIX[role].includes(permission);
}

/** Managers may not create or promote owners; only owners manage owners. */
export function canAssignRole(actor: Role, target: Role): boolean {
  if (actor === "owner") return true;
  if (actor === "manager") return target === "mechanic" || target === "cashier";
  return false;
}
