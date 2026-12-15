/**
 * Errors that are safe to surface to a client. Anything else that escapes a
 * handler is logged and reported as a generic 500, so internal details -- SQL
 * text, stack traces, driver messages -- never reach the response body.
 */
export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static badRequest(message: string, code = 'bad_request') {
    return new ApiError(400, code, message);
  }

  static unauthorized(message = 'Authentication required') {
    return new ApiError(401, 'unauthorized', message);
  }

  static forbidden(message = 'You do not have permission to do that') {
    return new ApiError(403, 'forbidden', message);
  }

  /**
   * Also used where 403 would be the literal truth but would confirm that a
   * resource exists. See `requireMembership`.
   */
  static notFound(message = 'Not found') {
    return new ApiError(404, 'not_found', message);
  }

  static conflict(message: string, code = 'conflict') {
    return new ApiError(409, code, message);
  }
}

/** Whether `value` carries a query or its values, as a database error does. */
function carriesQuery(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    ('query' in value || 'params' in value || 'parameters' in value)
  );
}

/**
 * An error as a log line may keep it. A failed query's message, its
 * values and the database's detail can hold whatever was being written,
 * a private message's words included, so for one only its name and the
 * database's error code are kept; anything else is logged as it is.
 */
export function loggableError(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const cause = (error as { cause?: unknown }).cause;
  if (!carriesQuery(error) && !carriesQuery(cause)) return error;
  const code = [error, cause]
    .map((source) => (source as { code?: unknown } | undefined)?.code)
    .find((value) => typeof value === 'string');
  return { name: error.name, type: 'DatabaseError', ...(code ? { code } : {}) };
}
