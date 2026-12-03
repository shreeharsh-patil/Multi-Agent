import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { arrangeRows, type DataColumn } from '@/components/flawik/data-table'
import { splitByExtension } from '@/components/flawik/dropzone'
import { SegmentedControl } from '@/components/flawik/segmented-control'
import { Sources, citationToSource } from '@/components/flawik/sources'
import { StreamLog } from '@/components/flawik/stream-log'

interface Row { name: string; size: number }
const rows: Row[] = [{ name: 'b10.pdf', size: 5 }, { name: 'b2.pdf', size: 30 }, { name: 'Alpha.txt', size: 12 }]
const columns: DataColumn<Row>[] = [
  { key: 'name', header: 'Name', cell: (row) => row.name, sortValue: (row) => row.name },
  { key: 'size', header: 'Size', cell: (row) => row.size, sortValue: (row) => row.size },
]
const names = (sort: Parameters<typeof arrangeRows<Row>>[2], query = '') =>
  arrangeRows(rows, columns, sort, query, (row) => row.name).map((row) => row.name)

describe('data table', () => {
  it('sorts names naturally and numbers by value', () => {
    expect(names({ key: 'name', direction: 'asc' })).toEqual(['Alpha.txt', 'b2.pdf', 'b10.pdf'])
    expect(names({ key: 'size', direction: 'desc' })).toEqual(['b2.pdf', 'Alpha.txt', 'b10.pdf'])
  })

  it('searches without changing the original rows', () => {
    expect(names(undefined, ' PDF ')).toEqual(['b10.pdf', 'b2.pdf'])
    expect(rows[0]?.name).toBe('b10.pdf')
  })
})

describe('dropzone', () => {
  it('separates files by extension, ignoring case', () => {
    const { accepted, rejected } = splitByExtension([new File([''], 'A.PDF'), new File([''], 'run.exe')], ['.pdf'])
    expect(accepted.map((file) => file.name)).toEqual(['A.PDF'])
    expect(rejected.map((file) => file.name)).toEqual(['run.exe'])
  })
})

describe('segmented control', () => {
  it('exposes one checked, focusable option', () => {
    const html = renderToStaticMarkup(
      <SegmentedControl label="View" value="b" onChange={() => undefined} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />,
    )
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1)
    expect(html.match(/tabindex="0"/g)).toHaveLength(1)
  })
})

describe('sources', () => {
  it('links web pages and library files, and survives a bad address', () => {
    expect(citationToSource({ url: 'https://www.example.com/a', file_name: 'A' })).toMatchObject({ title: 'A', origin: 'example.com' })
    expect(citationToSource({ document_id: 'x 1', file_name: 'plan.pdf', page_number: 3 })).toMatchObject({ href: '/documents?document=x%201', origin: 'Page 3' })
    expect(citationToSource({ url: 'not a url' }).title).toBe('Document')
  })

  it('shows nothing without sources', () => {
    expect(renderToStaticMarkup(<Sources sources={[]} />)).toBe('')
  })
})

describe('stream log', () => {
  it('names each state for screen readers', () => {
    const html = renderToStaticMarkup(<StreamLog steps={[{ id: '1', label: 'Read', status: 'done' }, { id: '2', label: 'Write', status: 'failed' }]} />)
    expect(html).toContain('aria-label="Done"')
    expect(html).toContain('aria-label="Failed"')
  })
})
