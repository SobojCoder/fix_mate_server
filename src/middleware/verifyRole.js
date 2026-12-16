/**
 * Allow the request only when the signed-in user matches one of the roles.
 *
 * A role matches either the Better Auth `role` (admin / technician / user) or
 * the marketplace `accountType` (Customer / Technician), case-insensitively.
 *
 * Must run after `checkVerifyUser`.
 */
export const verifyRole = (...allowed) => {
  const wanted = allowed.map((role) => String(role).toLowerCase());

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).send({ message: "Unauthorized" });
    }

    const role = String(req.user.role || "").toLowerCase();
    const accountType = String(req.user.accountType || "").toLowerCase();

    if (wanted.includes(role) || wanted.includes(accountType)) {
      return next();
    }

    return res.status(403).send({ message: "Forbidden" });
  };
};
