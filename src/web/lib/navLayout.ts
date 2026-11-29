import { useQuery } from '@tanstack/react-query'
import { get } from './api'
import { useMeta } from './meta'
import { setNavLayout, type CustomListMeta, type NavLayout } from '../swk/nav'

export interface LayoutResponse {
  layout: NavLayout
  lists: (CustomListMeta & { visible_to: string; fields: unknown[] })[]
  can_edit_layout: boolean
  can_manage_lists: boolean
  locked_sections: string[]
  locked_items: string[]
}

/**
 * Loads the company's section layout and custom lists and applies them to the menu.
 * Returns a version number: put it in useMemo dependencies of anything built from the menu.
 */
export function useNavLayout(): number {
  const { me } = useMeta()
  const staff = Boolean(me?.id && !me?.party_id)
  const q = useQuery({ queryKey: ['layout'], enabled: staff, staleTime: 5 * 60_000, queryFn: () => get<LayoutResponse>('/api/layout') })
  if (q.data) setNavLayout(q.data.layout, q.data.lists)
  return q.dataUpdatedAt
}
