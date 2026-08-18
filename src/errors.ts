export class QuotaRouterError extends Error {
  constructor(readonly code: string, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'QuotaRouterError'
  }
}
