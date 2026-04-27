function parseSuperAdminEmails(raw: string | undefined) {
  if (!raw) {
    return [] as string[];
  }

  return raw
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function getConfiguredSuperAdminEmails() {
  const candidates = [
    process.env.SUPER_ADMIN_EMAIL,
    process.env.NEXT_PUBLIC_SUPER_ADMIN_EMAIL,
    process.env.SUPABASE_SUPER_ADMIN_EMAIL,
    process.env.ADMIN_EMAIL
  ];

  return Array.from(new Set(candidates.flatMap((item) => parseSuperAdminEmails(item))));
}

export function isConfiguredSuperAdminEmail(email: string | null | undefined) {
  const normalizedEmail = (email ?? '').trim().toLowerCase();

  if (!normalizedEmail) {
    return false;
  }

  return getConfiguredSuperAdminEmails().includes(normalizedEmail);
}
