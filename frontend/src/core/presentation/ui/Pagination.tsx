import { ChevronLeft, ChevronRight } from 'lucide-react';
import { pageCount, type Page } from '@/core/domain';
import { Button } from './Button';

export function Pagination({
  page,
  onChange,
}: {
  page: Pick<Page<unknown>, 'page' | 'pageSize' | 'total'>;
  onChange: (p: number) => void;
}) {
  const pages = pageCount(page);
  return (
    <nav className="flex items-center justify-between gap-3 text-xs text-muted" aria-label="Pagination">
      <span className="num">
        {page.total} résultat{page.total > 1 ? 's' : ''} · page {page.page}/{pages}
      </span>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={page.page <= 1}
          onClick={() => onChange(page.page - 1)}
          aria-label="Page précédente"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page.page >= pages}
          onClick={() => onChange(page.page + 1)}
          aria-label="Page suivante"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </nav>
  );
}
