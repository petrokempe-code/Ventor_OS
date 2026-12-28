const ALLOWED_ROLES = new Set(["owner", "operator", "viewer"]);

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function createAuthorizationPolicy({ rolePermissions = Object.create(null) } = {}) {
  if (!isPlainObject(rolePermissions)) {
    throw new TypeError("rolePermissions must be a plain object.");
  }

  const permissionsByRole = new Map();
  for (const role of Object.keys(rolePermissions)) {
    if (!ALLOWED_ROLES.has(role)) {
      throw new TypeError("Unsupported role in authorization policy.");
    }
    const permissions = rolePermissions[role];
    if (!Array.isArray(permissions)) {
      throw new TypeError("Each role permission definition must be an array.");
    }
    const normalized = new Set();
    for (const permission of permissions) {
      if (typeof permission !== "string" || permission.length === 0 || permission.trim() !== permission) {
        throw new TypeError("Permissions must be non-empty, trimmed strings.");
      }
      normalized.add(permission);
    }
    permissionsByRole.set(role, normalized);
  }

  function authorize(request = {}) {
    if (!isPlainObject(request)) return false;
    const { roles, permission } = request;
    if (!Array.isArray(roles) || typeof permission !== "string" ||
        permission.length === 0 || permission.trim() !== permission) {
      return false;
    }

    for (const role of roles) {
      if (typeof role !== "string" || !ALLOWED_ROLES.has(role)) continue;
      if (permissionsByRole.get(role)?.has(permission)) return true;
    }
    return false;
  }

  return Object.freeze({ authorize });
}
