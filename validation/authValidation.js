// Joi validation schemas for the /auth routes, the same approach as the Movie
// schemas in movieValidation.js. middleware/validateBody.js runs a schema
// against req.body before the Controller.
//
// POST /auth/register (registerSchema)
//   email     required, a valid email address, trimmed and lowercased, max 255
//   password  required string, at least 8 characters, at most 72 bytes
//   unknown fields are rejected, so a client cannot send "role": "admin"
//
// POST /auth/login (loginSchema)
//   email     required, a valid email address, trimmed and lowercased
//   password  required string
import Joi from "joi";

export const MIN_PASSWORD_LENGTH = 8;
// bcrypt only uses the first 72 bytes of a password, so a longer password
// would give a false sense of security. "utf8" counts bytes, not characters.
export const MAX_PASSWORD_BYTES = 72;

// Joi's min() counts UTF-16 code units, so an emoji would count as two
// characters. [...value] splits the string into real characters (Unicode
// code points), so "at least 8 characters" means what it says.
function hasMinCharacters(value, helpers) {
  if ([...value].length < MIN_PASSWORD_LENGTH) {
    return helpers.error("string.min", { limit: MIN_PASSWORD_LENGTH });
  }
  return value;
}

// Emails are compared in lowercase, so Joe@Example.com and joe@example.com
// are the same user. VARCHAR(255) in database.sql.
const email = Joi.string().trim().lowercase().email().max(255);

const bodyMessages = {
  "object.base": "request body must be a JSON object",
};

export const registerSchema = Joi.object({
  email: email.required(),
  // Passwords are never trimmed: a space is a valid password character.
  password: Joi.string()
    .custom(hasMinCharacters)
    .max(MAX_PASSWORD_BYTES, "utf8")
    .required()
    .messages({
      "string.max": `password must be at most ${MAX_PASSWORD_BYTES} bytes long`,
    }),
})
  .unknown(false)
  .messages(bodyMessages);

// Login only checks that the data is present and has the right type. The
// password rules are not repeated here: a wrong password (also a too long
// one) is a 401 from the Controller, not a 400.
export const loginSchema = Joi.object({
  email: email.required(),
  password: Joi.string().required(),
})
  .unknown(false)
  .messages(bodyMessages);
