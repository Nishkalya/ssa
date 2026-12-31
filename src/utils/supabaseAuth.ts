import { ERPUser } from '../types/erp';

export type ErpAuthMethod = 'supabase' | 'legacy';

export function isEmailLike(value: string): boolean {
  const clean = value.trim().toLowerCase();
  if (!clean) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

export function normalizeAuthEmail(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Stage 2 restricts Supabase Auth linking to Active Admin accounts first.
 */
export function isAdminUserForStage2(user: Pick<ERPUser, 'role' | 'status'> | null | undefined): boolean {
  if (!user) return false;
  return user.role === 'Admin' && user.status === 'Active';
}

/**
 * Finds an ERP user record from a username, ERP userId, linked Supabase Auth email, or unique name.
 */
export function findErpUserByLoginInput(users: ERPUser[], rawInput: string): ERPUser | null {
  const clean = rawInput.trim().toLowerCase();
  if (!clean) return null;

  const byUserId = users.find((u) => u.userId.trim().toLowerCase() === clean);
  if (byUserId) return byUserId;

  const byAuthEmail = users.find(
    (u) => typeof u.authEmail === 'string' && u.authEmail.trim().toLowerCase() === clean
  );
  if (byAuthEmail) return byAuthEmail;

  const byName = users.filter((u) => u.name.trim().toLowerCase() === clean);
  if (byName.length === 1) return byName[0];

  return null;
}

/**
 * Finds the linked ERP user matching an active Supabase Auth session (authUserId first, then email).
 */
export function findErpUserBySupabaseSession(
  users: ERPUser[],
  authUserId?: string | null,
  email?: string | null
): ERPUser | null {
  const cleanUid = (authUserId || '').trim().toLowerCase();
  if (cleanUid) {
    const byUid = users.find(
      (u) => typeof u.authUserId === 'string' && u.authUserId.trim().toLowerCase() === cleanUid
    );
    if (byUid) return byUid;
  }

  const cleanEmail = (email || '').trim().toLowerCase();
  if (cleanEmail) {
    const byEmail = users.find(
      (u) => typeof u.authEmail === 'string' && u.authEmail.trim().toLowerCase() === cleanEmail
    );
    if (byEmail) return byEmail;
  }

  return null;
}

/**
 * Resolves which email address should be attempted against Supabase Auth.
 * Returns null if the user has not been linked and did not type an email address.
 */
export function resolveSupabaseEmailForLogin(
  rawInput: string,
  matchedUser: ERPUser | null
): string | null {
  if (matchedUser?.authEmail && isEmailLike(matchedUser.authEmail)) {
    return normalizeAuthEmail(matchedUser.authEmail);
  }
  if (isEmailLike(rawInput)) {
    return normalizeAuthEmail(rawInput);
  }
  return null;
}

/**
 * Non-destructive patch attaching Supabase Auth link metadata to an ERPUser.
 * Never alters role, status, permissions, or legacy passwordHash.
 */
export function buildLinkedUserPatch(
  authUserId: string,
  authEmail: string,
  linkedAtIso: string = new Date().toISOString()
): Pick<ERPUser, 'authUserId' | 'authEmail' | 'authLinkedAt'> {
  return {
    authUserId: authUserId.trim(),
    authEmail: normalizeAuthEmail(authEmail),
    authLinkedAt: linkedAtIso,
  };
}

/**
 * Non-destructive rollback patch removing Supabase Auth link metadata from an ERPUser.
 * Keeps legacy passwordHash, role, status, and permissions intact.
 */
export function buildUnlinkedUserPatch(): Pick<ERPUser, 'authUserId' | 'authEmail' | 'authLinkedAt'> {
  return {
    authUserId: undefined,
    authEmail: undefined,
    authLinkedAt: undefined,
  };
}

export function isUserLinkedToSupabaseAuth(user: Partial<ERPUser> | null | undefined): boolean {
  if (!user) return false;
  return Boolean(
    (typeof user.authUserId === 'string' && user.authUserId.trim()) ||
      (typeof user.authEmail === 'string' && isEmailLike(user.authEmail))
  );
}

export function shortenAuthUid(uid?: string | null): string {
  const clean = (uid || '').trim();
  if (!clean) return '—';
  if (clean.length <= 12) return clean;
  return `${clean.slice(0, 8)}...${clean.slice(-4)}`;
}

export function mapSupabaseAuthErrorMessage(rawMessage?: string | null): string {
  const msg = (rawMessage || '').trim();
  if (!msg) return 'Supabase Auth could not verify those credentials.';
  if (/invalid login credentials/i.test(msg)) {
    return 'Email or password not found in Supabase Auth. Check the credentials or create the account first.';
  }
  if (/email not confirmed/i.test(msg)) {
    return 'Please verify the email confirmation link sent by Supabase before signing in.';
  }
  if (/user already registered|already been registered/i.test(msg)) {
    return 'This email already exists in Supabase Auth. Use "Link Existing Login" instead.';
  }
  if (/password should be at least/i.test(msg)) {
    return msg;
  }
  if (/failed to fetch|network|timeout/i.test(msg)) {
    return 'Could not reach Supabase Auth right now. The existing ERP login remains available.';
  }
  return msg;
}
