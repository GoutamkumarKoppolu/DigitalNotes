// F-WS-05: a shape or text can link to another page. Stored as an app-relative URL, which
// Excalidraw treats as a local link; our onLinkOpen handler opens the page in place.

const PAGE_LINK =
  /^\/\?page=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/

export const pageLink = (pageId: string) => `/?page=${pageId}`

export const parsePageLink = (link: string | null | undefined): string | null =>
  PAGE_LINK.exec(link ?? '')?.[1] ?? null

/** The page.json `links` list (spec §9.2) for a set of elements. */
export function pageLinksOf(
  elements: readonly {
    id: string
    link?: string | null
    isDeleted?: boolean
  }[],
) {
  return elements.flatMap((e) => {
    const target = e.isDeleted ? null : parsePageLink(e.link)
    return target ? [{ elementId: e.id, targetPageId: target }] : []
  })
}
