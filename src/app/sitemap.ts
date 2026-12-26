import type { MetadataRoute } from 'next'

import { listArticles } from '@/lib/blog'
import { SITE_URL } from '@/lib/site'

/** The pages search engines should know. Everything else is behind the login. */
export default function sitemap(): MetadataRoute.Sitemap {
  const articles = listArticles().filter((article) => !article.draft)
  return [
    { url: `${SITE_URL}/` },
    { url: `${SITE_URL}/privacy` },
    { url: `${SITE_URL}/terms` },
    ...(articles.length > 0 ? [{ url: `${SITE_URL}/blog` }] : []),
    ...articles.map((article) => ({
      url: `${SITE_URL}/blog/${article.slug}`,
      lastModified: article.updated ?? article.date,
    })),
  ]
}
