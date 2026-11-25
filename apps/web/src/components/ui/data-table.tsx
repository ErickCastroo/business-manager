import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type OnChangeFn,
  type PaginationState,
} from '@tanstack/react-table';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { SelectField } from '@/components/ui/select-field';
import { Skeleton } from '@/components/ui/skeleton';

const pageSizeOptions = [10, 25, 50, 100].map((size) => ({
  value: String(size),
  label: String(size),
}));
const tableFrame = 'overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm';
const numberFormatter = new Intl.NumberFormat('es-MX');

type TableStatus =
  | { type: 'loading'; message: string }
  | {
      type: 'error';
      message: string;
      requestId?: string | undefined;
      onRetry?: (() => void) | undefined;
      retrying?: boolean;
    }
  | { type: 'ready'; isFetching: boolean };

type TablePagination = {
  value: PaginationState;
  onChange: OnChangeFn<PaginationState>;
  total: number;
  isChangingPage: boolean;
};

type DataTableProps<TData> = {
  label: string;
  columns: ColumnDef<TData>[];
  rows: TData[];
  getRowId: (row: TData) => string;
  status: TableStatus;
  emptyMessage: string;
  pagination: TablePagination;
};

export function DataTable<TData>({
  label,
  columns,
  rows,
  getRowId,
  status,
  emptyMessage,
  pagination,
}: DataTableProps<TData>) {
  // The table instance is consumed directly because its methods read mutable state.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    columns,
    data: rows,
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    rowCount: pagination.total,
    onPaginationChange: pagination.onChange,
    state: { pagination: pagination.value },
  });

  if (status.type === 'error') {
    return (
      <div className={tableFrame}>
        <div className="p-5">
          <ErrorState
            message={status.message}
            requestId={status.requestId}
            onRetry={status.onRetry}
            retrying={status.retrying}
          />
        </div>
      </div>
    );
  }

  if (status.type === 'loading') {
    return (
      <div className={tableFrame}>
        <p className="border-b px-4 py-3 text-sm text-muted-foreground" role="status">
          {status.message}
        </p>
        <div aria-hidden="true" className="space-y-3 p-4">
          {Array.from({ length: 3 }, (_, index) => (
            <div className="grid grid-cols-3 items-center gap-4" key={index}>
              <Skeleton className="h-5 w-5/6 motion-reduce:animate-none" />
              <Skeleton className="h-4 w-2/3 motion-reduce:animate-none" />
              <Skeleton className="h-4 w-1/2 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const { pageIndex, pageSize } = pagination.value;
  const visibleRows = table.getRowModel().rows;
  const first = pageIndex * pageSize + 1;
  const last = first + visibleRows.length - 1;
  const range =
    visibleRows.length > 0
      ? `${numberFormatter.format(first)}–${numberFormatter.format(last)} de ${numberFormatter.format(pagination.total)}`
      : `${numberFormatter.format(pagination.total)} registros`;

  return (
    <section className={tableFrame} aria-label={label}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 p-4">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {pagination.isChangingPage ? 'Cargando página…' : range}
        </p>
        <div className="w-32">
          <SelectField
            label="Filas por página"
            options={pageSizeOptions}
            value={String(pageSize)}
            disabled={pagination.isChangingPage}
            onValueChange={(value) =>
              table.setPagination({ pageIndex: 0, pageSize: Number(value) })
            }
          />
        </div>
      </div>
      <div className="overflow-x-auto border-y border-slate-200">
        <table
          aria-label={label}
          aria-busy={status.isFetching}
          className="w-full text-left text-sm"
        >
          <thead className="bg-slate-50 text-xs font-medium text-slate-600">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th
                    key={header.id}
                    colSpan={header.colSpan}
                    scope={header.colSpan > 1 ? 'colgroup' : 'col'}
                    className="px-3 py-3 sm:px-4"
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr key={row.id} className="border-t border-slate-100 text-slate-700">
                {row.getVisibleCells().map((cell) => (
                  <td className="px-3 py-3 sm:px-4" key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
            {visibleRows.length === 0 && (
              <tr>
                <td
                  colSpan={table.getVisibleLeafColumns().length}
                  className="px-4 py-10 text-center text-muted-foreground"
                >
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <nav aria-label="Paginación" className="flex items-center justify-end gap-2 px-4 py-3">
        <Button
          aria-label="Página anterior"
          size="icon-sm"
          variant="outline"
          disabled={pagination.isChangingPage || !table.getCanPreviousPage()}
          onClick={() => table.previousPage()}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <span className="text-sm text-slate-700">
          Página {pageIndex + 1} de {Math.max(1, table.getPageCount())}
        </span>
        <Button
          aria-label="Página siguiente"
          size="icon-sm"
          variant="outline"
          disabled={pagination.isChangingPage || !table.getCanNextPage()}
          onClick={() => table.nextPage()}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </nav>
    </section>
  );
}
