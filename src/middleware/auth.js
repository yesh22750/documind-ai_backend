import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
export function requireAuth(req, res, next) {
  const token = req.cookies?.[env.cookieName];
  if (!token) return res.status(401).json({ message: "Please sign in to continue." });
  try {
    const payload = jwt.verify(token, env.jwtSecret, { issuer: "documind-api", audience: "documind-web" });
    req.user = { id: payload.sub };
    return next();
  } catch {
    res.clearCookie(env.cookieName, cookieOptions());
    return res.status(401).json({ message: "Your session has expired. Please sign in again." });
  }
}
export function cookieOptions() {
  const production = env.nodeEnv === "production";
  return { httpOnly: true, secure: production, sameSite: production ? "none" : "lax", path: "/", maxAge: 7 * 24 * 60 * 60 * 1000 };
}

export function requireTrustedOrigin(req, res, next) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
  const origin = req.get("origin");
  if (!origin || !env.clientOrigins.includes(origin)) return res.status(403).json({ message: "Request origin is not allowed." });
  return next();
}
