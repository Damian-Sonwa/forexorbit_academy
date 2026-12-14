/**
 * Page metadata for public pages (docs/audits/FOREXORBIT_COMPREHENSIVE_SEO_AUDIT_AND_IMPLEMENTATION.md).
 *
 * One title, description, canonical URL, Open Graph and X/Twitter card per page, plus optional
 * JSON-LD. Every tag has a `key`, so it replaces the site-wide default from pages/_app.tsx instead
 * of being added next to it. URLs always use the production origin (lib/seo.js), whatever host
 * served the page.
 *
 * `path` is the page's canonical path (no query string). `noindex` pages get no canonical: they are
 * not meant to be search results.
 */
import Head from 'next/head';
import { DEFAULT_OG_IMAGE, NOINDEX_PAGES, PAGE_SEO, SITE_NAME, absoluteUrl, canonicalUrl, jsonLdScript, ldGraph } from '@/lib/seo';

type SeoProps = {
  title: string;
  description: string;
  path: string;
  /** Absolute https URL or a site path; the shared brand image when missing. */
  image?: string | null;
  imageAlt?: string;
  type?: 'website' | 'article';
  noindex?: boolean;
  /** schema.org nodes; wrapped in one @graph. */
  jsonLd?: Array<Record<string, unknown> | null | false | undefined>;
};

export default function Seo({ title, description, path, image, imageAlt, type = 'website', noindex = false, jsonLd }: SeoProps) {
  const url = canonicalUrl(path);
  const ownImage = absoluteUrl(image || '');
  const img = ownImage || absoluteUrl(DEFAULT_OG_IMAGE);
  const nodes = (jsonLd || []).filter(Boolean) as Array<Record<string, unknown>>;
  return (
    <Head>
      <title key="title">{title}</title>
      <meta key="description" name="description" content={description} />
      <meta key="robots" name="robots" content={noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'} />
      {!noindex && <link key="canonical" rel="canonical" href={url} />}
      <meta key="og:site_name" property="og:site_name" content={SITE_NAME} />
      <meta key="og:locale" property="og:locale" content="en_GB" />
      <meta key="og:type" property="og:type" content={type} />
      <meta key="og:title" property="og:title" content={title} />
      <meta key="og:description" property="og:description" content={description} />
      <meta key="og:url" property="og:url" content={url} />
      {img && <meta key="og:image" property="og:image" content={img} />}
      {img && !ownImage && <meta key="og:image:width" property="og:image:width" content="1200" />}
      {img && !ownImage && <meta key="og:image:height" property="og:image:height" content="630" />}
      {img && <meta key="og:image:alt" property="og:image:alt" content={imageAlt || title} />}
      <meta key="twitter:card" name="twitter:card" content="summary_large_image" />
      <meta key="twitter:title" name="twitter:title" content={title} />
      <meta key="twitter:description" name="twitter:description" content={description} />
      {img && <meta key="twitter:image" name="twitter:image" content={img} />}
      {nodes.length > 0 && (
        <script key="ld-json" type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(ldGraph(...nodes)) }} />
      )}
    </Head>
  );
}

/** Metadata for a static public page from lib/seo.js PAGE_SEO. */
export function PageSeo({ path, jsonLd, noindex }: { path: string; jsonLd?: SeoProps['jsonLd']; noindex?: boolean }) {
  const meta = (PAGE_SEO as Record<string, { title: string; description: string }>)[path];
  if (!meta) return null;
  return <Seo title={meta.title} description={meta.description} path={path} jsonLd={jsonLd} noindex={noindex ?? (NOINDEX_PAGES as readonly string[]).includes(path)} />;
}
