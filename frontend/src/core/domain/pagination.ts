export interface Page<T> {
  readonly items: readonly T[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

export function pageCount(p: Pick<Page<unknown>, 'total' | 'pageSize'>): number {
  return Math.max(1, Math.ceil(p.total / Math.max(1, p.pageSize)));
}

export function paginate<T>(items: readonly T[], page: number, pageSize: number): Page<T> {
  const safePage = Math.max(1, page);
  const start = (safePage - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), total: items.length, page: safePage, pageSize };
}
