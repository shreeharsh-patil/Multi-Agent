'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export interface DataColumn<T> {
  key: string
  header: string
  cell: (row: T) => ReactNode
  /** Makes the column sortable. */
  sortValue?: (row: T) => string | number
  className?: string
}

export interface SortState {
  key: string
  direction: 'asc' | 'desc'
}

interface DataTableProps<T> {
  rows: T[]
  columns: DataColumn<T>[]
  rowId: (row: T) => string
  rowLabel: (row: T) => string
  searchLabel: string
  searchText?: (row: T) => string
  initialSort?: SortState
  pageSize?: number
  loading?: boolean
  /** Extra controls beside the search box. */
  toolbar?: ReactNode
  rowActions?: (row: T) => ReactNode
  /** Turns on row selection. */
  bulkActions?: (rows: T[], clear: () => void) => ReactNode
  highlightedId?: string | null
}

export function arrangeRows<T>(rows: T[], columns: DataColumn<T>[], sort: SortState | undefined, query: string, searchText: (row: T) => string) {
  const needle = query.trim().toLowerCase()
  const matches = needle ? rows.filter((row) => searchText(row).toLowerCase().includes(needle)) : rows
  const value = columns.find((column) => column.key === sort?.key)?.sortValue
  if (!value || !sort) return matches
  return [...matches].sort((a, b) => {
    const left = value(a)
    const right = value(b)
    const order = typeof left === 'number' && typeof right === 'number'
      ? left - right
      : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: 'base' })
    return sort.direction === 'asc' ? order : -order
  })
}

/** Search, sort, select and page through rows. Adapted from Flawik "Reactive Data Table" (MIT). */
export function DataTable<T>({
  rows, columns, rowId, rowLabel, searchLabel, searchText = rowLabel, initialSort, pageSize = 12,
  loading = false, toolbar, rowActions, bulkActions, highlightedId,
}: DataTableProps<T>) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState(initialSort)
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())

  const arranged = useMemo(() => arrangeRows(rows, columns, sort, query, searchText), [rows, columns, sort, query, searchText])
  const pageCount = Math.max(1, Math.ceil(arranged.length / pageSize))
  const current = Math.min(page, pageCount - 1)
  const visible = arranged.slice(current * pageSize, (current + 1) * pageSize)
  const chosen = rows.filter((row) => selected.has(rowId(row)))
  const allVisibleChosen = visible.length > 0 && visible.every((row) => selected.has(rowId(row)))
  const columnCount = columns.length + (bulkActions ? 1 : 0) + (rowActions ? 1 : 0)

  // Bring a linked row onto the current page, once, when its link is opened.
  const highlightedIndex = highlightedId ? arranged.findIndex((row) => rowId(row) === highlightedId) : -1
  useEffect(() => {
    if (highlightedIndex >= 0) setPage(Math.floor(highlightedIndex / pageSize))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightedId])

  const clear = () => setSelected(new Set())
  const toggle = (ids: string[], on: boolean) => setSelected((previous) => {
    const next = new Set(previous)
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)))
    return next
  })

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row sm:items-center">
        {bulkActions && chosen.length > 0 ? (
          <div className="flex min-h-9 w-full flex-wrap items-center gap-2">
            <span className="mr-auto text-sm font-medium tabular-nums text-foreground">{chosen.length} selected</span>
            <button type="button" onClick={clear} className="h-9 rounded-md px-3 text-[13px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground">Clear</button>
            {bulkActions(chosen, clear)}
          </div>
        ) : (
          <>
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setPage(0)
                }}
                placeholder={searchLabel}
                aria-label={searchLabel}
                className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none sm:text-sm"
              />
            </div>
            {toolbar}
          </>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-left text-sm">
          <thead className="border-b border-border bg-secondary text-[13px] text-muted-foreground">
            <tr>
              {bulkActions && (
                <th className="w-11 py-2 pl-4">
                  <input
                    type="checkbox"
                    checked={allVisibleChosen}
                    onChange={() => toggle(visible.map(rowId), !allVisibleChosen)}
                    aria-label="Select every row on this page"
                    className="block h-4 w-4 accent-primary"
                  />
                </th>
              )}
              {columns.map((column) => {
                const active = sort?.key === column.key
                return (
                  <th key={column.key} aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined} className={cn('px-4 py-2 font-medium', column.className)}>
                    {column.sortValue ? (
                      <button
                        type="button"
                        onClick={() => setSort({ key: column.key, direction: active && sort.direction === 'asc' ? 'desc' : 'asc' })}
                        className={cn('inline-flex items-center gap-1 rounded hover:text-foreground', active && 'text-foreground')}
                      >
                        {column.header}
                        {active && (sort.direction === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                      </button>
                    ) : column.header}
                  </th>
                )
              })}
              {rowActions && <th className="w-14 px-2 py-2 sm:w-24"><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading && rows.length === 0 ? (
              [0, 1, 2, 3].map((row) => (
                <tr key={row}><td colSpan={columnCount} className="px-4 py-3.5"><Skeleton className="h-4 w-2/5" /></td></tr>
              ))
            ) : visible.length === 0 ? (
              <tr><td colSpan={columnCount} className="px-4 py-10 text-center text-muted-foreground">Nothing matches your search.</td></tr>
            ) : visible.map((row) => {
              const id = rowId(row)
              const checked = selected.has(id)
              return (
                <tr key={id} id={`row-${id}`} className={cn('group', highlightedId === id ? 'bg-primary/10' : checked ? 'bg-secondary' : 'hover:bg-secondary')}>
                  {bulkActions && (
                    <td className="py-3 pl-4">
                      <input type="checkbox" checked={checked} onChange={() => toggle([id], !checked)} aria-label={`Select ${rowLabel(row)}`} className="block h-4 w-4 accent-primary" />
                    </td>
                  )}
                  {columns.map((column) => <td key={column.key} className={cn('px-4 py-3', column.className)}>{column.cell(row)}</td>)}
                  {rowActions && <td className="px-2 py-1.5"><div className="flex justify-end">{rowActions(row)}</div></td>}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2 text-[13px] text-muted-foreground">
          <span className="tabular-nums">{arranged.length} items, page {current + 1} of {pageCount}</span>
          <div className="flex gap-1">
            <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="Previous page" className="grid h-8 w-8 place-items-center rounded-md border border-border hover:bg-secondary disabled:opacity-40">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button type="button" disabled={current >= pageCount - 1} onClick={() => setPage(current + 1)} aria-label="Next page" className="grid h-8 w-8 place-items-center rounded-md border border-border hover:bg-secondary disabled:opacity-40">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
