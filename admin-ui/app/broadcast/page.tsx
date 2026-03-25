"use client"

import { useEffect, useMemo, useState } from 'react'
import { Plus, Edit2, Trash2, Clock, CheckCircle } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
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

type BroadcastItem = {
  id: string
  title: string
  body: string
  status: string
  recipientList?: unknown
  scheduledAt?: string | null
  sentCount?: number
  failedCount?: number
  createdAt?: string
  completedAt?: string | null
  updatedAt?: string
}

const fallbackBroadcasts = [
  {
    id: '1',
    title: 'Product Launch Announcement',
    message: 'Check out our new product features!',
    status: 'sent',
    recipients: 1234,
    sent: 1234,
    date: '2024-03-24',
  },
  {
    id: '2',
    title: 'Special Offer',
    message: 'Limited time offer: 50% off!',
    status: 'scheduled',
    recipients: 2500,
    sent: 0,
    date: '2024-03-26',
  },
  {
    id: '3',
    title: 'System Maintenance',
    message: 'Scheduled maintenance on Sunday',
    status: 'scheduled',
    recipients: 1000,
    sent: 0,
    date: '2024-03-25',
  },
  {
    id: '4',
    title: 'Thank You Message',
    message: 'Thank you for being our customer!',
    status: 'sent',
    recipients: 5000,
    sent: 4998,
    date: '2024-03-20',
  },
]

export default function BroadcastPage() {
  const [items, setItems] = useState<BroadcastItem[] | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const res = await adminFetchJson<BroadcastItem[]>('/admin/broadcast')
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

  const broadcasts = useMemo(() => {
    if (!items) return fallbackBroadcasts

    return items.map((b) => {
      const sent = typeof b.sentCount === 'number' ? b.sentCount : 0
      const failed = typeof b.failedCount === 'number' ? b.failedCount : 0

      let recipients: number | null = sent + failed
      let target: string = ''
      if (Array.isArray(b.recipientList)) {
        recipients = b.recipientList.length
        target = `${b.recipientList.length}`
      } else if (typeof b.recipientList === 'string') {
        recipients = null
        target = b.recipientList
      } else if (b.recipientList != null) {
        recipients = null
        target = 'custom'
      }

      const toDate = (value?: string | null) => {
        if (!value) return ''
        const d = new Date(value)
        return !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : ''
      }

      const statusRaw = (b.status || '').toLowerCase()
      const status = statusRaw || 'unknown'

      return {
        id: b.id,
        title: b.title,
        message: b.body,
        status,
        target,
        recipients,
        sent,
        failed,
        scheduledAt: toDate(b.scheduledAt || null),
        createdAt: toDate(b.createdAt || ''),
        completedAt: toDate(b.completedAt || null),
        updatedAt: toDate(b.updatedAt || ''),
      }
    })
  }, [items])

  const summary = useMemo(() => {
    const total = broadcasts.length
    const scheduled = broadcasts.filter((b) => ['queued', 'scheduled', 'in_progress'].includes(b.status)).length
    const sentTotal = broadcasts.reduce((acc, b) => acc + (typeof (b as any).sent === 'number' ? (b as any).sent : 0), 0)
    const recipientsTotal = broadcasts.reduce((acc, b) => acc + (typeof (b as any).recipients === 'number' ? ((b as any).recipients as number) : 0), 0)
    const successRate = recipientsTotal > 0 ? ((sentTotal / recipientsTotal) * 100) : 0
    return { total, scheduled, successRate }
  }, [broadcasts])

  return (
    <div className="space-y-8 p-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Broadcast</h1>
          <p className="text-muted-foreground mt-2">Send messages to multiple users</p>
        </div>
        <Button className="gap-2">
          <Plus className="h-4 w-4" />
          Create Broadcast
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="p-6">
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Total Broadcasts</p>
            <p className="text-3xl font-bold">{summary.total}</p>
            <p className="text-xs text-muted-foreground">+3 this month</p>
          </div>
        </Card>
        <Card className="p-6">
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Scheduled</p>
            <p className="text-3xl font-bold">{summary.scheduled}</p>
            <p className="text-xs text-muted-foreground">Next: in 2 hours</p>
          </div>
        </Card>
        <Card className="p-6">
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Success Rate</p>
            <p className="text-3xl font-bold">{summary.successRate.toFixed(1)}%</p>
            <p className="text-xs text-muted-foreground">Average delivery</p>
          </div>
        </Card>
      </div>

      <Card className="p-6">
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">Broadcast History</h2>

          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Message</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Sent</TableHead>
                  <TableHead>Failed</TableHead>
                  <TableHead>Scheduled</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="w-24">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {broadcasts.map((broadcast) => (
                  <TableRow key={broadcast.id}>
                    <TableCell className="font-medium">{broadcast.title}</TableCell>
                    <TableCell className="text-muted-foreground max-w-xs truncate">
                      {broadcast.message}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          broadcast.status === 'completed'
                            ? 'default'
                            : 'secondary'
                        }
                        className="gap-1"
                      >
                        {broadcast.status === 'completed' ? (
                          <CheckCircle className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {broadcast.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {(broadcast as any).target || (typeof (broadcast as any).recipients === 'number' ? String((broadcast as any).recipients) : '—')}
                    </TableCell>
                    <TableCell>
                      {(broadcast as any).sent}
                      {typeof (broadcast as any).recipients === 'number' ? `/${(broadcast as any).recipients}` : ''}
                    </TableCell>
                    <TableCell>{(broadcast as any).failed}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {(broadcast as any).scheduledAt || '—'}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {(broadcast as any).createdAt || '—'}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        {['queued', 'scheduled', 'in_progress'].includes(broadcast.status) && (
                          <Button variant="ghost" size="sm">
                            <Edit2 className="h-4 w-4" />
                          </Button>
                        )}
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
