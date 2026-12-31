export type UserStatus = 'Active' | 'Locked' | 'Inactive';

export type UserRole =
  | 'Admin'
  | 'Operator'
  | 'Viewer'
  | 'Staff'
  | 'Manager'
  | 'Accountant'
  | 'Sales Executive'
  | 'Inventory Head';

export interface ModulePermission {
  moduleId: string;
  moduleName: string;
  canRead: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
}

export interface ERPUser {
  id: string;
  name: string;
  userId: string;
  passwordHash?: string;
  authUserId?: string;
  authEmail?: string;
  authLinkedAt?: string;
  role: UserRole;
  status: UserStatus;
  isCurrentUser?: boolean;
  createdAt?: string;
  permissions?: Record<string, {
    canRead: boolean;
    canCreate: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canApprove: boolean;
  }>;
  actionPermissions?: Record<string, boolean>;
}

export interface ERPModule {
  id: string;
  name: string;
  iconName: string;
  description: string;
  badge?: string;
}

export interface UserStats {
  total: number;
  active: number;
  locked: number;
  modulesCount: number;
}
