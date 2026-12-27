import type { MetadataRoute } from 'next'

import { listArticles } from '@/lib/blog'
import { PROMPT_CATEGORIES, PUBLIC_PROMPTS_PATH } from '@/lib/prompts/categories'
import { SITE_URL } from '@/lib/site'

/** The pages search engines should know. Everything else is behind the login. */
export default function sitemap(): MetadataRoute.Sitemap {
  const articles = listArticles().filter((article) => !article.draft)
  return [
    { url: `${SITE_URL}/` },
    { url: `${SITE_URL}/privacy` },
    { url: `${SITE_URL}/terms` },
    { url: `${SITE_URL}${PUBLIC_PROMPTS_PATH}` },
    ...PROMPT_CATEGORIES.map(({ slug }) => ({ url: `${SITE_URL}${PUBLIC_PROMPTS_PATH}/${slug}` })),
    ...(articles.length > 0 ? [{ url: `${SITE_URL}/blog` }] : []),
    ...articles.map((article) => ({
      url: `${SITE_URL}/blog/${article.slug}`,
      lastModified: article.updated ?? article.date,
    })),
  ]
}
