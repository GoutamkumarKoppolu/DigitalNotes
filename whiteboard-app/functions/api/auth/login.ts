import { login, type Env } from '../../../server/auth'

export const onRequestGet = (ctx: { request: Request; env: Env }) => login(ctx)
