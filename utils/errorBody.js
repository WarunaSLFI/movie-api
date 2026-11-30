// Every error response of the API has the same shape:
// { "error": { "code": "...", "message": "...", "details": [...] } }
// The Controller and all middleware use this helper, so the shape is defined
// in one place only.
export function errorBody(code, message, details) {
  const error = { code, message };
  if (details) error.details = details;
  return { error };
}
