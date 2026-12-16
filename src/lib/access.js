/** True when the authenticated user carries the Better Auth admin role. */
export const isAdmin = (user) =>
  String(user?.role || "").toLowerCase() === "admin";

/** Case-insensitive compare of two emails. */
export const sameEmail = (a, b) =>
  String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
