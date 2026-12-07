import { refresh, type Env } from '../../../server/auth'

export const onRequestPost = (ctx: { request: Request; env: Env }) =>
  refresh(ctx)
