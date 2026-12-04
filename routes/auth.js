// Auth Router: the API map of /auth.
//
// app.js mounts this Router at /auth, so "/register" here means
// /auth/register. Registration and login are public; GET /auth/me needs a
// valid token.
import { Router } from "express";
import {
  register,
  login,
  getCurrentUser,
} from "../controllers/authController.js";
import validateBody from "../middleware/validateBody.js";
import authenticate from "../middleware/authenticate.js";
import { registerSchema, loginSchema } from "../validation/authValidation.js";

const router = Router();

router.post(
  "/register",
  validateBody(registerSchema, "User data is invalid"),
  register,
);

router.post(
  "/login",
  validateBody(loginSchema, "Login data is invalid"),
  login,
);

router.get("/me", authenticate, getCurrentUser);

export default router;
