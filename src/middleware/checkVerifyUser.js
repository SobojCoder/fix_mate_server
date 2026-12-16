import { jwtVerify } from "jose";
import { ObjectId } from "mongodb";

import { users } from "../config/db.js";
import { getJWKS } from "../lib/jwks.js";

/** Read "Bearer <token>" from the Authorization header. */
const readBearerToken = (req) => {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");

  if (scheme !== "Bearer" || !token) return null;

  return token;
};

/**
 * Verify the Better Auth JWT and load the matching user document.
 *
 * Returns `{ user, payload }` on success, or `{ status, body }` when the
 * request must be rejected. The role/accountType are read from MongoDB so a
 * role change or a ban applies immediately, not only after the token expires.
 */
const resolveUser = async (token) => {
  let payload;

  try {
    const verified = await jwtVerify(token, getJWKS(), {
      issuer: process.env.CLIENT_URL,
      audience: process.env.CLIENT_URL,
    });

    payload = verified.payload;
  } catch {
    return { status: 401, body: { message: "Unauthorized" } };
  }

  let dbUser = null;

  if (payload.sub && ObjectId.isValid(payload.sub)) {
    try {
      dbUser = await users.findOne({ _id: new ObjectId(payload.sub) });
    } catch {
      return { status: 500, body: { message: "Failed to verify user" } };
    }
  }

  if (dbUser?.banned) {
    return { status: 403, body: { message: "Forbidden" } };
  }

  return {
    user: {
      id: payload.sub,
      email: dbUser?.email || payload.email,
      role: dbUser?.role ?? payload.role ?? null,
      accountType: dbUser?.accountType ?? payload.accountType ?? null,
    },
    payload,
  };
};

/**
 * Require a signed-in user.
 * Attaches `req.user` and `req.auth` for later middleware/handlers.
 */
export const checkVerifyUser = async (req, res, next) => {
  const token = readBearerToken(req);

  if (!token) {
    return res.status(401).send({ message: "Unauthorized" });
  }

  const result = await resolveUser(token);

  if (!result.user) {
    return res.status(result.status).send(result.body);
  }

  req.user = result.user;
  req.auth = result.payload;

  return next();
};

/**
 * Attach the user when a token is sent, but stay public when it is not.
 * Used by routes that are public by default but owner-scoped on request.
 */
export const verifyUserIfPresent = async (req, res, next) => {
  const token = readBearerToken(req);

  if (!token) return next();

  const result = await resolveUser(token);

  if (!result.user) {
    return res.status(result.status).send(result.body);
  }

  req.user = result.user;
  req.auth = result.payload;

  return next();
};
