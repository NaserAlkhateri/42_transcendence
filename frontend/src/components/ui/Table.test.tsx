// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
afterEach(cleanup)
import { Table } from './Table'
it('provides caption, column scopes, rows and empty content', () => {
 const columns = [{key:'name', header:'Name', render:(row: {id:string; name:string}) => row.name}]
 const {rerender} = render(<Table caption="People" columns={columns} rows={[{id:'1', name:'Sara'}]} rowKey={r=>r.id} />)
 expect(screen.getByRole('table', {name:'People'})).toBeInTheDocument()
 expect(screen.getByRole('columnheader', {name:'Name'})).toHaveAttribute('scope','col')
 expect(screen.getByRole('cell', {name:'Sara'})).toBeInTheDocument()
 rerender(<Table caption="People" columns={columns} rows={[]} rowKey={r=>r.id} emptyMessage="No people" />)
 expect(screen.getByText('No people')).toBeInTheDocument()
})
it('marks the sorted column with aria-sort', () => {
 const columns = [
  {key:'name', header:'Name', sort:'ascending' as const, render:(row: {id:string; name:string}) => row.name},
  {key:'id', header:'Id', render:(row: {id:string; name:string}) => row.id},
 ]
 render(<Table caption="People" columns={columns} rows={[{id:'1', name:'Sara'}]} rowKey={r=>r.id} />)
 expect(screen.getByRole('columnheader', {name:'Name'})).toHaveAttribute('aria-sort','ascending')
 expect(screen.getByRole('columnheader', {name:'Id'})).not.toHaveAttribute('aria-sort')
})
it('makes its scroll container the positioning context, so sr-only headers cannot widen the page', () => {
 const columns = [{key:'show', header:<span className="sr-only">Records</span>, render:(row: {id:string}) => row.id}]
 render(<Table caption="People" columns={columns} rows={[{id:'1'}]} rowKey={r=>r.id} />)
 const scroller = screen.getByRole('table', {name:'People'}).parentElement
 expect(scroller).toHaveClass('overflow-x-auto')
 expect(scroller).toHaveClass('relative')
})
it('aligns numeric columns to the inline end with tabular digits and a light header', () => {
 const columns = [
  {key:'name', header:'Name', render:(row: {id:string; km:number}) => row.id},
  {key:'km', header:'Odometer', numeric:true, render:(row: {id:string; km:number}) => `${row.km} km`},
 ]
 render(<Table caption="Readings" columns={columns} rows={[{id:'a', km:88300}]} rowKey={r=>r.id} />)
 expect(screen.getByRole('table', {name:'Readings'})).toHaveClass('tabular-nums')
 expect(screen.getByRole('columnheader', {name:'Odometer'})).toHaveClass('text-end')
 expect(screen.getByRole('columnheader', {name:'Name'})).toHaveClass('text-start')
 expect(screen.getByRole('cell', {name:'88300 km'})).toHaveClass('text-end', 'whitespace-nowrap')
 expect(screen.getByRole('columnheader', {name:'Name'}).closest('thead')).toHaveClass('bg-ink-50', 'text-ink-600')
})
