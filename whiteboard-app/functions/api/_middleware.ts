import { withSecurityHeaders } from '../../server/auth'

// Security headers on every /api response; nothing about requests is logged (SEC-16).
export const onRequest = (ctx: {
  request: Request
  next: () => Promise<Response>
}) => withSecurityHeaders(() => ctx.next(), new URL(ctx.request.url).pathname)
