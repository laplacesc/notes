import type { APIRoute } from 'astro'
import { createFeed } from '@/feed'

export const GET: APIRoute = async () => new Response((await createFeed('atom')).atom1(), {
  headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' },
})
