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

const fallbackMenuItems = [
  {
    id: '1',
    title: 'Products',
    description: 'View our product catalog',
    submenu: 5,
    status: 'active',
  },
  {
    id: '2',
    title: 'Support',
    description: 'Get help and support',
    submenu: 3,
    status: 'active',
  },
  {
    id: '3',
    title: 'About Us',
    description: 'Learn about our company',
    submenu: 0,
    status: 'active',
  },
  {
    id: '4',
    title: 'Contact',
    description: 'Contact information',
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

  const menuItems = useMemo(() => {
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
      description: it.key,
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
                    <p className="text-sm text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                </div>
                {item.submenu > 0 && (
                  <div className="mt-3 ml-0">
                    <Badge variant="outline">
                      {item.submenu} sub-items
                    </Badge>
                  </div>
                )}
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
