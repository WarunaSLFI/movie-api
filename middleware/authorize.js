// Authorization middleware: is this user ALLOWED to do this?
//
// authorize("admin") returns the middleware function that Express uses:
//   router.delete("/:id", authenticate, authorize("admin"), validateMovieId, deleteMovie);
// It always runs after authenticate, which has already stored the verified
// user in req.user. The role comes from the JWT, so it is the role the user
// had when the token was created.
//
// Role not in the list -> 403 Forbidden: the user is known (authentication
// succeeded) but may not perform this operation.
import { errorBody } from "../utils/errorBody.js";

export default function authorize(...allowedRoles) {
  return (req, res, next) => {
    // Only possible if a route forgot authenticate before authorize.
    if (!req.user) {
      return res
        .status(401)
        .json(errorBody("AUTH_REQUIRED", "Authentication is required"));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res
        .status(403)
        .json(
          errorBody(
            "FORBIDDEN",
            `This operation requires the role ${allowedRoles.join(" or ")}`,
          ),
        );
    }

    next();
  };
}
