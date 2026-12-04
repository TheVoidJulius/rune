import { HttpError } from "../utils/HttpError.js";

/**
 * Checks req.body against a zod schema. On success req.body holds only the
 * known, cleaned fields; on failure the client gets 400 with a message per field.
 */
export const validate = (schema) => (req, _res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    const fields = {};
    for (const issue of result.error.issues) fields[issue.path.join(".") || "body"] ??= issue.message;
    throw new HttpError(400, Object.values(fields)[0], { fields });
  }
  req.body = result.data;
  next();
};
