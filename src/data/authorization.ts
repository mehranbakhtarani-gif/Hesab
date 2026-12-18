import type { RbacPermissions } from '../types';

export type RbacPermissionKey = keyof RbacPermissions;

/**
 * Fail-closed permission check used by mutation handlers.
 * UI visibility is not an authorization boundary; callers must check again
 * immediately before committing a protected mutation.
 */
export function hasRbacPermission(
  permissions: Partial<RbacPermissions> | null | undefined,
  permission: RbacPermissionKey
): boolean {
  return permissions?.[permission] === true;
}
