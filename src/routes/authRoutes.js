import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { requireAuth, requireTrustedOrigin, cookieOptions } from "../middleware/auth.js";
import { env } from "../config/env.js";
const router = Router();
router.use(requireTrustedOrigin);
const publicUser = user => ({ id: String(user._id), name: user.name, email: user.email });
function signIn(res, user) {
  const token = jwt.sign({}, env.jwtSecret, { subject: String(user._id), expiresIn: env.jwtExpiresIn, issuer: "documind-api", audience: "documind-web" });
  res.cookie(env.cookieName, token, cookieOptions());
}
router.post("/register", async (req, res, next) => {
  try {
    const name = String(req.body?.name || "").trim(); const email = String(req.body?.email || "").trim().toLowerCase(); const password = String(req.body?.password || "");
    if (!name || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10 || password.length > 128) return res.status(400).json({ message: "Enter a name, valid email and password of 10–128 characters." });
    const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
    signIn(res, user); return res.status(201).json({ user: publicUser(user) });
  } catch (error) { if (error.code === 11000) return res.status(409).json({ message: "An account with this email already exists." }); next(error); }
});
router.post("/login", async (req, res, next) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase(); const password = String(req.body?.password || "");
    const user = await User.findOne({ email }).select("+passwordHash");
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ message: "Email or password is incorrect." });
    signIn(res, user); return res.json({ user: publicUser(user) });
  } catch (error) { next(error); }
});
router.post("/logout", (_req, res) => { res.clearCookie(env.cookieName, cookieOptions()); res.json({ message: "Signed out." }); });
router.get("/me", requireAuth, async (req, res, next) => {
  try { const user = await User.findById(req.user.id); if (!user) return res.status(401).json({ message: "Account not found." }); res.json({ user: publicUser(user) }); }
  catch (error) { next(error); }
});
export default router;
