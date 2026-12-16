import { createRemoteJWKSet } from "jose";

/**
 * JWKS for the Better Auth JWT plugin, created once and reused.
 * The URL is read lazily so dotenv has already run when it is first used.
 */
let jwks = null;

export function getJWKS() {
  if (!jwks) {
    jwks = createRemoteJWKSet(
      new URL(`${process.env.CLIENT_URL}/api/auth/jwks`)
    );
  }

  return jwks;
}
