"use client"

import { useEffect, useMemo, useState } from 'react'
import { Download, Filter, Search } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { adminFetchJson } from '@/lib/adminApi'

type ChatMessage = {
  direction?: 'user' | 'bot' | 'agent' | 'system' | string
  message?: string
  at?: string
}

type ChatListItem = {
  chatId: string
  updatedAt?: string
  status?: string
  lastSeenAt?: string | null
  optIn?: boolean | null
  lastMessage?: ChatMessage | null
}

const fallbackHistory = [
  {
    id: '1',
    sender: 'John Doe',
    message: 'Hello, can you help me?',
    type: 'incoming',
    timestamp: '2024-03-24 10:30',
    status: 'delivered',
  },
  {
    id: '2',
    sender: 'Bot',
    message: 'Sure! What do you need help with?',
    type: 'outgoing',
    timestamp: '2024-03-24 10:31',
    status: 'delivered',
  },
  {
    id: '3',
    sender: 'Jane Smith',
    message: 'I need information about pricing',
    type: 'incoming',
    timestamp: '2024-03-24 10:45',
    status: 'delivered',
  },
  {
    id: '4',
    sender: 'Bot',
    message: 'Check our pricing page for more details',
    type: 'outgoing',
    timestamp: '2024-03-24 10:46',
    status: 'failed',
  },
  {
    id: '5',
    sender: 'Mike Wilson',
    message: 'Thanks for the help!',
    type: 'incoming',
    timestamp: '2024-03-24 11:00',
    status: 'read',
  },
  {
    id: '6',
    sender: 'Bot',
    message: 'You are welcome!',
    type: 'outgoing',
    timestamp: '2024-03-24 11:01',
    status: 'delivered',
  },
]

export default function HistoryPage() {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<ChatListItem[] | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const res = await adminFetchJson<ChatListItem[]>('/admin/chats?limit=200')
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

  const rows = useMemo(() => {
    if (!items) return fallbackHistory

    const mapped = items
      .filter((c) => c && c.lastMessage && c.lastMessage.message)
      .map((c, idx) => {
        const dir = c.lastMessage && c.lastMessage.direction ? c.lastMessage.direction : 'system'
        const isIncoming = dir === 'user'

        const updatedAt = c.updatedAt ? new Date(c.updatedAt) : null
        const timestamp = updatedAt && !Number.isNaN(updatedAt.getTime())
          ? `${updatedAt.toISOString().slice(0, 10)} ${updatedAt.toTimeString().slice(0, 5)}`
          : ''

        const lastSeen = c.lastSeenAt ? new Date(c.lastSeenAt) : null
        const lastSeenStr = lastSeen && !Number.isNaN(lastSeen.getTime())
          ? `${lastSeen.toISOString().slice(0, 10)} ${lastSeen.toTimeString().slice(0, 5)}`
          : ''

        return {
          id: `${idx}-${c.chatId}`,
          sender: isIncoming ? c.chatId : 'Bot',
          message: c.lastMessage && c.lastMessage.message ? c.lastMessage.message : '',
          type: isIncoming ? 'incoming' : 'outgoing',
          timestamp,
          chatId: c.chatId,
          chatStatus: c.status || 'UNKNOWN',
          optIn: typeof c.optIn === 'boolean' ? c.optIn : null,
          lastSeenAt: lastSeenStr,
        }
      })

    const q = query.trim().toLowerCase()
    if (!q) return mapped
    return mapped.filter((m) =>
      (m.sender || '').toLowerCase().includes(q) ||
      (m.message || '').toLowerCase().includes(q)
    )
  }, [items, query])

  const stats = useMemo(() => {
    const total = rows.length
    const bot = rows.filter((r: any) => (r.chatStatus || '').toUpperCase() === 'BOT').length
    const human = rows.filter((r: any) => (r.chatStatus || '').toUpperCase() === 'HUMAN').length
    const optedOut = rows.filter((r: any) => r.optIn === false).length
    return { total, bot, human, optedOut }
  }, [rows])

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">History</h1>
          <p className="text-muted-foreground mt-2">View message history and logs</p>
        </div>
        <Button className="gap-2" variant="outline">
          <Download className="h-4 w-4" />
          Export
        </Button>
      </div>

      <Card className="p-6">
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search messages..."
                className="pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <Button variant="outline" className="gap-2">
              <Filter className="h-4 w-4" />
              Filter
            </Button>
          </div>

          <div className="flex gap-2 flex-wrap">
            <Badge variant="secondary">Today</Badge>
            <Badge variant="outline">Incoming</Badge>
            <Badge variant="outline">Outgoing</Badge>
          </div>

          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Chat</TableHead>
                  <TableHead>Message</TableHead>
                  <TableHead>Direction</TableHead>
                  <TableHead>Updated</TableHead>
                  <TableHead>Chat Status</TableHead>
                  <TableHead>Opt-In</TableHead>
                  <TableHead>Last Seen</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((msg) => (
                  <TableRow key={msg.id}>
                    <TableCell className="font-medium">{(msg as any).chatId || msg.sender}</TableCell>
                    <TableCell className="text-muted-foreground max-w-xs truncate">
                      {msg.message}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          msg.type === 'incoming'
                            ? 'default'
                            : 'secondary'
                        }
                      >
                        {msg.type}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {msg.timestamp}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          ((msg as any).chatStatus || '').toUpperCase() === 'HUMAN'
                            ? 'secondary'
                            : 'default'
                        }
                      >
                        {(msg as any).chatStatus || 'UNKNOWN'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {(msg as any).optIn == null ? '—' : (msg as any).optIn ? 'yes' : 'no'}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {(msg as any).lastSeenAt || '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </Card>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Total Chats</p>
          <p className="text-2xl font-bold mt-2">{stats.total.toLocaleString()}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">BOT</p>
          <p className="text-2xl font-bold mt-2">{stats.bot.toLocaleString()}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">HUMAN</p>
          <p className="text-2xl font-bold mt-2">{stats.human.toLocaleString()}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Opted Out</p>
          <p className="text-2xl font-bold mt-2">{stats.optedOut.toLocaleString()}</p>
        </Card>
      </div>
    </div>
  )
}
