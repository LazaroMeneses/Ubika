export type AppErrorCode =
  | 'CONFIGURATION_MISSING'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'INTEGRATION_PENDING'
  | 'NETWORK_ERROR'
  | 'UNEXPECTED_ERROR';

export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly status?: number;
  public readonly details?: unknown;

  constructor(
    code: AppErrorCode,
    message: string,
    options?: { status?: number; details?: unknown; cause?: unknown },
  ) {
    super(message, { cause: options?.cause });
    this.name = 'AppError';
    this.code = code;
    this.status = options?.status;
    this.details = options?.details;
  }
}

export function toAppError(error: unknown, fallbackMessage = 'Ocurrió un error inesperado.'): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (error instanceof Error) {
    return new AppError('UNEXPECTED_ERROR', error.message || fallbackMessage, {
      cause: error,
    });
  }

  return new AppError('UNEXPECTED_ERROR', fallbackMessage, { details: error });
}
