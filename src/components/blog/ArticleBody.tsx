import Image from 'next/image'
import Link from 'next/link'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

import { articleImage } from '@/lib/blog'
import styles from './blog.module.css'

/**
 * An article's Markdown as page content.
 *
 * Not `MarkdownView`: that one is for what users write, so it lowers every
 * heading, marks links `nofollow` and only loads images from elsewhere. Here
 * the author is trusted, and headings and links should count for search
 * engines.
 */
export function ArticleBody({ slug, body }: { slug: string; body: string }) {
  return (
    <div className={styles.prose}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          // The page title is the only h1.
          h1: ({ children }) => <h2>{children}</h2>,
          p: ({ node, children }) => {
            // Markdown puts an image in a paragraph, which cannot hold a figure.
            const parts = node?.children.filter(
              (child) => !(child.type === 'text' && !child.value.trim())
            )
            const onlyImages =
              !!parts?.length && parts.every((child) => child.type === 'element' && child.tagName === 'img')
            return onlyImages ? <>{children}</> : <p>{children}</p>
          },
          a: ({ href = '', children }) =>
            /^https?:/i.test(href) ? (
              <a href={href} target="_blank" rel="noopener">
                {children}
              </a>
            ) : (
              <Link href={href}>{children}</Link>
            ),
          img: ({ src, alt, title }) => {
            const image = articleImage(slug, String(src ?? ''))
            return (
              <figure>
                <Image {...image} alt={alt ?? ''} sizes="(min-width: 760px) 700px, 92vw" />
                {title && <figcaption>{title}</figcaption>}
              </figure>
            )
          },
        }}
      >
        {body}
      </ReactMarkdown>
    </div>
  )
}
