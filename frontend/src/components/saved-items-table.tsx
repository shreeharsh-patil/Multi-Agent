'use client'

import { useMemo, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DataTable, type DataColumn } from '@/components/flawik/data-table'
import { RelativeTime } from '@/components/flawik/relative-time'
import { parseServerDate } from '@/lib/dates'

export interface SavedItem {
  id: string
  title: string
  createdAt: string
}

interface SavedItemsTableProps {
  items: SavedItem[]
  /** What one item is called, such as "report". */
  noun: string
  loading: boolean
  onOpen: (id: string) => void
  onDelete: (id: string) => Promise<void>
}

export function SavedItemsTable({ items, noun, loading, onOpen, onDelete }: SavedItemsTableProps) {
  const [pending, setPending] = useState<SavedItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const columns = useMemo<DataColumn<SavedItem>[]>(() => [
    {
      key: 'title',
      header: 'Title',
      sortValue: (item) => item.title,
      cell: (item) => (
        <button type="button" onClick={() => onOpen(item.id)} className="block w-full truncate rounded text-left font-medium text-foreground group-hover:underline">
          {item.title}
        </button>
      ),
    },
    {
      key: 'created',
      header: 'Created',
      className: 'w-24 px-0 sm:w-40 sm:px-4',
      sortValue: (item) => parseServerDate(item.createdAt)?.getTime() ?? 0,
      cell: (item) => <RelativeTime value={item.createdAt} />,
    },
  ], [onOpen])

  return (
    <>
      <DataTable
        rows={items}
        columns={columns}
        rowId={(item) => item.id}
        rowLabel={(item) => item.title}
        searchLabel={`Search ${noun}s`}
        initialSort={{ key: 'created', direction: 'desc' }}
        loading={loading}
        rowActions={(item) => (
          <button type="button" onClick={() => setPending(item)} aria-label={`Delete ${item.title}`} title="Delete" className="grid h-9 w-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive">
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      />
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && !deleting && setPending(null)}
        title={`Delete this ${noun}?`}
        description={`"${pending?.title ?? ''}" will be removed. This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
        onConfirm={async () => {
          if (!pending) return
          setDeleting(true)
          await onDelete(pending.id)
          setDeleting(false)
          setPending(null)
        }}
      />
    </>
  )
}
