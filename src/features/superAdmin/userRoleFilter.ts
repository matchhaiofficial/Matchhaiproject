export const DEFAULT_SUPER_ADMIN_USER_ROLE = "standard";

export function getSuperAdminUserRole(role?: string | null): string {
  const normalized = role?.trim();
  return normalized || DEFAULT_SUPER_ADMIN_USER_ROLE;
}

export function buildSuperAdminRoleOptions(roles: Array<string | null | undefined>) {
  const present = Array.from(new Set(roles.map(getSuperAdminUserRole))).sort();
  return [
    { key: "All", label: "All" },
    ...present.map((role) => ({
      key: role,
      label: role.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase()),
    })),
  ];
}
