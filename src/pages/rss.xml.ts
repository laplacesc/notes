import type { APIRoute } from 'astro'
import { createFeed } from '@/feed'

export const GET: APIRoute = async () => new Response((await createFeed('rss')).rss2(), {
  headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
})
