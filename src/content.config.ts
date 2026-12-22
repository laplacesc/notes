import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { z } from 'astro/zod'

const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.md' }),
  schema: z.object({
    title: z.string().max(60),
    description: z.string().max(200).optional(),
    publishDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    tags: z
      .array(z.string())
      .default([])
      .transform(tags => [...new Set(tags.map(tag => tag.toLowerCase()))]),
    draft: z.boolean().default(false),
    pin: z.boolean().default(false),
    comment: z.boolean().default(true),
  }),
})

export const collections = { blog }
