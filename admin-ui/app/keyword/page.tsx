"use client"

import { useEffect, useMemo, useState } from 'react'
import { Plus, Edit2, Trash2, Search } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { adminFetchJson } from '@/lib/adminApi'

type KeywordReply = {
  id: string
  keyword: string
  response: string
  matchType: string
  priority?: number
  active?: boolean
  createdAt?: string
}

const fallbackKeywords = [
  {
    id: '1',
    keyword: 'hello',
    response: 'Hello! How can I help you?',
    type: 'greeting',
    count: 234,
  },
  {
    id: '2',
    keyword: 'help',
    response: 'I can help you with...',
    type: 'support',
    count: 156,
  },
  {
    id: '3',
    keyword: 'price',
    response: 'Our pricing is...',
    type: 'information',
    count: 89,
  },
  {
    id: '4',
    keyword: 'thank you',
    response: 'You are welcome!',
    type: 'greeting',
    count: 124,
  },
  {
    id: '5',
    keyword: 'status',
    response: 'Your status is...',
    type: 'information',
    count: 67,
  },
]

export default function KeywordPage() {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<KeywordReply[] | null>(null)

  useEffect(() => {
    let cancelled = false
    const t = window.setTimeout(async () => {
      try {
        const q = query.trim()
        const url = q ? `/admin/keywords?q=${encodeURIComponent(q)}` : '/admin/keywords'
        const res = await adminFetchJson<KeywordReply[]>(url)
        if (cancelled) return
        setItems(Array.isArray(res) ? res : [])
      } catch {
        // Keep fallback UI on errors.
      }
    }, 250)

    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [query])

  const rows = useMemo(() => {
    if (!items) return fallbackKeywords

    return items.map((kw) => ({
      id: kw.id,
      keyword: kw.keyword,
      response: kw.response,
      type: kw.matchType,
      priority: typeof kw.priority === 'number' ? kw.priority : 0,
      active: kw.active !== false,
      createdAt: kw.createdAt || '',
    }))
  }, [items])

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Keywords</h1>
          <p className="text-muted-foreground mt-2">Manage keywords and their responses</p>
        </div>
        <Button className="gap-2">
          <Plus className="h-4 w-4" />
          Add Keyword
        </Button>
      </div>

      <Card className="p-6">
        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search keywords..."
              className="pl-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Keyword</TableHead>
                  <TableHead>Response</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Active</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="w-24">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((kw) => (
                  <TableRow key={kw.id}>
                    <TableCell className="font-medium">{kw.keyword}</TableCell>
                    <TableCell className="text-muted-foreground max-w-xs truncate">
                      {kw.response}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{kw.type}</Badge>
                    </TableCell>
                    <TableCell>{'priority' in kw ? kw.priority : kw.count}</TableCell>
                    <TableCell>
                      {'active' in kw ? (
                        <Badge variant={kw.active ? 'default' : 'secondary'}>
                          {kw.active ? 'true' : 'false'}
                        </Badge>
                      ) : (
                        <Badge variant="secondary">—</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {'createdAt' in kw && kw.createdAt
                        ? new Date(kw.createdAt).toISOString().slice(0, 10)
                        : '—'}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button variant="ghost" size="sm">
                          <Edit2 className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="sm">
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </Card>
    </div>
  )
}
