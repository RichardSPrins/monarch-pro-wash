/**
 * Blog listing queries, built on the EmDash collection API.
 *
 * Everything here is pushed down to the database rather than done in memory:
 *
 *   limit / offset   real pagination, so page three fetches one page of rows
 *   where            category filtering, server side
 *   orderBy          featured first, then newest
 *   status           published only, explicitly
 *   cacheHint        returned to the route so it can set cache headers
 *
 * The loader does not return a total row count. That is deliberate on its part
 * (CollectionResult documents `hasMore` as existing "so numbered archive routes
 * can render a next page link without computing a total count"), so the UI
 * offers Previous/Next plus the current page rather than a 1..N page list.
 * Rendering the full list would cost a COUNT on every request to save a click.
 */
import { getEmDashCollection, getTaxonomyTerms } from "emdash";

/** One lead card plus two rows of three on page one. */
export const POSTS_PER_PAGE = 7;

/** Featured first, then newest. This is what makes the CMS Featured toggle work. */
const ORDER = { featured: "desc", date: "desc" } as const;

export interface PostCard {
  slug: string;
  title: string;
  description?: string;
  date: Date;
  cover?: string;
  coverAlt?: string;
  /** Display label of the post's first category term, e.g. "How-To". */
  category?: string;
  /** URL slug of that term, e.g. "how-to". Archives are keyed on this. */
  categorySlug?: string;
  author?: string;
  featured?: boolean;
}

/** A category as the chips and the sidebar widget need it. */
export interface CategoryTerm {
  slug: string;
  label: string;
}

function firstTerm(d: any): { slug: string; label: string } | undefined {
  const t = d?.terms?.category;
  return Array.isArray(t) && t.length ? { slug: t[0].slug, label: t[0].label } : undefined;
}

function toCard(e: any): PostCard {
  const d = e.data ?? {};
  return {
    slug: d.slug ?? e.id,
    title: d.title,
    description: d.description ?? undefined,
    date: new Date(d.date ?? 0),
    cover: d.cover ?? undefined,
    coverAlt: d.cover_alt ?? undefined,
    // Terms are folded into the content query by the loader and land on
    // `data.terms`, keyed by taxonomy name. A post has one category in
    // practice; take the first rather than pretending otherwise.
    category: firstTerm(d)?.label,
    categorySlug: firstTerm(d)?.slug,
    author: d.author ?? "Richard Prins",
    featured: Boolean(d.featured),
  };
}

/** Thin wrapper so every query in this file shares the same defaults. */
async function query(filter: Record<string, unknown>) {
  const res = await getEmDashCollection("posts" as any, {
    status: "published",
    orderBy: ORDER,
    ...filter,
  } as any);
  if (res.error) console.error("[blog] query", filter, res.error);
  return res;
}

export interface PageOptions {
  page: number;
  /** Category TERM SLUG, filtered in the database via a taxonomy JOIN. */
  category?: string;
}

/**
 * One page of posts.
 *
 * On page one of the unfiltered archive the first row is lifted out as the
 * lead card, so nothing renders twice. Category pages skip the lead, because a
 * large card plus two siblings reads oddly on a short list.
 */
export async function getPage({ page, category }: PageOptions) {
  const { entries, hasMore, cacheHint } = await query({
    limit: POSTS_PER_PAGE,
    offset: (page - 1) * POSTS_PER_PAGE,
    // `category` here is the TAXONOMY, not a column. The loader detects
    // taxonomy names and filters via JOIN, on a different path from column
    // filters, so this does not hit the collision that once forced the posts
    // field to be renamed `topic`: the where-builder resolves FIELD metadata by
    // slug, and `services.category` is a reference field, so a column filter
    // named `category` inherited the wrong type and matched zero rows.
    ...(category ? { where: { category } } : {}),
  });

  const cards = (entries ?? []).map(toCard);
  const useLead = page === 1 && !category;

  return {
    lead: useLead ? (cards[0] ?? null) : null,
    posts: useLead ? cards.slice(1) : cards,
    hasMore: Boolean(hasMore),
    page,
    category,
    isEmpty: cards.length === 0,
    cacheHint,
  };
}

/**
 * The category chips, straight from the taxonomy.
 *
 * This used to read a bounded page of posts and reduce distinct `topic`
 * strings, with a note to promote it to a real taxonomy one day. That day came:
 * the terms are now first-class, so the list is complete regardless of how many
 * posts exist, the CMS sidebar widget reads the same source, and an editor
 * assigns categories through the normal EmDash UI instead of retyping a string.
 */
export async function getCategories(): Promise<CategoryTerm[]> {
  const terms = await getTaxonomyTerms("category");
  return terms
    .map((t: any) => ({ slug: String(t.slug), label: String(t.label) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Most recent posts for the "Recent Articles" strips. Also a bounded query. */
export async function recentPosts(limit = 3, excludeSlug?: string) {
  const { entries } = await query({ limit: excludeSlug ? limit + 1 : limit });
  return (entries ?? [])
    .map(toCard)
    .filter((p) => p.slug !== excludeSlug)
    .slice(0, limit);
}

/**
 * Related posts for a single article: same category first, then recent.
 * Two bounded queries rather than one unbounded fetch-and-filter.
 *
 * `category` is a term SLUG, matching what getPage expects.
 */
export async function relatedPosts(slug: string, category?: string, limit = 3) {
  const picked: PostCard[] = [];
  const take = (cards: PostCard[]) => {
    for (const c of cards) {
      if (picked.length >= limit) break;
      if (c.slug === slug || picked.some((p) => p.slug === c.slug)) continue;
      picked.push(c);
    }
  };

  if (category) {
    const { entries } = await query({ limit: limit + 1, where: { category } });
    take((entries ?? []).map(toCard));
  }
  if (picked.length < limit) {
    const { entries } = await query({ limit: limit + 1 + picked.length });
    take((entries ?? []).map(toCard));
  }
  return picked;
}
