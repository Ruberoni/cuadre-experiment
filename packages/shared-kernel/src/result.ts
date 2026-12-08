export type Ok<T> = {
  readonly ok: true;
  readonly value: T;
};

export type Err<E extends string> = {
  readonly ok: false;
  readonly error: E;
};

export type Result<T, E extends string> = Ok<T> | Err<E>;

export type ValidationIssue<F extends string = string, C extends string = string> = {
  readonly field: F;
  readonly code: C;
};

export type ValidationFailure<F extends string = string, C extends string = string> = {
  readonly ok: false;
  readonly error: "VALIDATION_ERROR";
  readonly issues: readonly ValidationIssue<F, C>[];
};

export function ok<T>(value: T): Ok<T> {
  return { ok: true, value };
}

export function err<E extends string>(error: E): Err<E> {
  return { ok: false, error };
}

export function invalid<F extends string, C extends string>(
  issues: readonly ValidationIssue<F, C>[],
): ValidationFailure<F, C> {
  return {
    ok: false,
    error: "VALIDATION_ERROR",
    issues,
  };
}

export function isOk<T, E extends string>(
  result: Result<T, E> | ValidationFailure<string, string>,
): result is Ok<T> {
  return result.ok;
}

export function isErr<T, E extends string>(result: Result<T, E>): result is Err<E> {
  return !result.ok;
}
