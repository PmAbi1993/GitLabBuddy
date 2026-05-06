export interface PaginationOptions {
  perPage?: number;
  maxPages?: number;
}

export async function collectPages<T>(
  fetchPage: (page: number, perPage: number) => Promise<T[]>,
  options: PaginationOptions = {}
): Promise<T[]> {
  const perPage = options.perPage ?? 100;
  const maxPages = options.maxPages ?? 20;
  const allItems: T[] = [];

  for (let page = 1; page <= maxPages; page += 1) {
    const items = await fetchPage(page, perPage);
    allItems.push(...items);

    if (items.length < perPage) {
      break;
    }
  }

  return allItems;
}
