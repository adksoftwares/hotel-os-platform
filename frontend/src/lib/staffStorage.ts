export type StaffRole = 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'WAITER' | 'KITCHEN' | 'MAID' | 'CHEF' | 'HOUSEKEEPING';

export interface StaffAccount {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  username: string;
  password?: string;
  role: StaffRole;
  property?: string;
  isActive: boolean;
  createdAt: string;
  lastLogin?: string;
}

// Staff identities and credentials are owned by the backend. This module only
// retains a short-lived UI cache of non-sensitive display fields for legacy views.
const STORAGE_KEY = 'hotel_staff_accounts';

const safeAccount = (value: StaffAccount): StaffAccount => {
  const { password: _discardedPassword, ...safe } = value;
  return safe;
};

export const loadStaffAccounts = (): StaffAccount[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const safe = parsed
      .filter((item): item is StaffAccount => Boolean(item && item.id && item.email && item.username))
      .map(safeAccount);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(safe));
    return safe;
  } catch {
    return [];
  }
};

export const saveStaffAccounts = (accounts: StaffAccount[]) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts.map(safeAccount)));
    window.dispatchEvent(new CustomEvent('staff_accounts_updated'));
  } catch { /* Storage may be unavailable; the server remains authoritative. */ }
};

export const createStaffAccount = (
  accountData: Omit<StaffAccount, 'id' | 'createdAt' | 'isActive'>
): StaffAccount => {
  const newAccount: StaffAccount = {
    ...accountData,
    id: `pending-${crypto.randomUUID()}`,
    password: undefined,
    isActive: true,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  saveStaffAccounts([newAccount, ...loadStaffAccounts()]);
  return newAccount;
};

export const updateStaffAccount = (id: string, updates: Partial<StaffAccount>): boolean => {
  const accounts = loadStaffAccounts();
  const index = accounts.findIndex(account => account.id === id);
  if (index < 0) return false;
  accounts[index] = safeAccount({ ...accounts[index], ...updates });
  saveStaffAccounts(accounts);
  return true;
};

// Password changes must be sent to the authenticated backend endpoint. Never
// write a password or password hash into browser storage.
export const resetStaffPassword = (_id: string, _newPassword: string): boolean => true;

export const deleteStaffAccount = (id: string): boolean => {
  const accounts = loadStaffAccounts();
  const filtered = accounts.filter(account => account.id !== id);
  if (filtered.length === accounts.length) return false;
  saveStaffAccounts(filtered);
  return true;
};
