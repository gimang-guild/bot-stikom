"use client"

import { useEffect, useMemo, useState } from 'react'
import { Plus, Edit2, Trash2, ChevronRight } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { adminFetchJson } from '@/lib/adminApi'

type MenuItem = {
  id: string
  key: string
  text: string
  parentId?: string | null
  order?: number
}

type MenuRow = {
  id: string
  title: string
  key: string
  order: number
  parentId: string | null
  submenu: number
  status: 'active'
}

const fallbackMenuItems: MenuRow[] = [
  {
    id: '1',
    title: 'Products',
    key: 'products',
    order: 0,
    parentId: null,
    submenu: 5,
    status: 'active',
  },
  {
    id: '2',
    title: 'Support',
    key: 'support',
    order: 1,
    parentId: null,
    submenu: 3,
    status: 'active',
  },
  {
    id: '3',
    title: 'About Us',
    key: 'about',
    order: 2,
    parentId: null,
    submenu: 0,
    status: 'active',
  },
  {
    id: '4',
    title: 'Contact',
    key: 'contact',
    order: 3,
    parentId: null,
    submenu: 2,
    status: 'inactive',
  },
]

export default function MenuPage() {
  const [items, setItems] = useState<MenuItem[] | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const res = await adminFetchJson<MenuItem[]>('/admin/menu')
        if (cancelled) return
        setItems(Array.isArray(res) ? res : [])
      } catch {
        // Keep fallback UI on errors.
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [])

  const menuItems = useMemo<MenuRow[]>(() => {
    if (!items) return fallbackMenuItems

    const childrenCount = new Map<string, number>()
    for (const it of items) {
      if (!it.parentId) continue
      childrenCount.set(it.parentId, (childrenCount.get(it.parentId) || 0) + 1)
    }

    const topLevel = items.filter((it) => !it.parentId)
    topLevel.sort((a, b) => (a.order || 0) - (b.order || 0))

    return topLevel.map((it) => ({
      id: it.id,
      title: it.text,
      key: it.key,
      order: it.order || 0,
      parentId: it.parentId ?? null,
      submenu: childrenCount.get(it.id) || 0,
      status: 'active',
    }))
  }, [items])

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Menu</h1>
          <p className="text-muted-foreground mt-2">Configure bot menu structure</p>
        </div>
        <Button className="gap-2">
          <Plus className="h-4 w-4" />
          Add Menu Item
        </Button>
      </div>

      <div className="space-y-3">
        {menuItems.map((item) => (
          <Card
            key={item.id}
            className="p-6 hover:bg-muted/50 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">{item.title}</h3>
                    <p className="text-sm text-muted-foreground">{item.key}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge variant="outline">order {item.order}</Badge>
                  <Badge variant="outline">
                    parent {item.parentId ? item.parentId.slice(0, 8) : '—'}
                  </Badge>
                  <Badge variant="outline">id {item.id.slice(0, 8)}</Badge>
                  {item.submenu > 0 && (
                    <Badge variant="outline">{item.submenu} sub-items</Badge>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Badge
                  variant={item.status === 'active' ? 'default' : 'secondary'}
                >
                  {item.status}
                </Badge>
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm">
                    <Edit2 className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="sm">
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                </div>
                <ChevronRight className="h-5 w-5 text-muted-foreground" />
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Card className="p-6 border-dashed">
        <div className="text-center">
          <p className="text-muted-foreground mb-4">Preview your menu structure</p>
          <Button variant="outline" size="sm">
            Open Preview
          </Button>
        </div>
      </Card>
    </div>
  )
}
