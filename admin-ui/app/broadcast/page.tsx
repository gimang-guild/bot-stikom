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

      let recipients = sent + failed
      if (Array.isArray(b.recipientList)) {
        recipients = b.recipientList.length
      }

      const dateSource = b.scheduledAt || b.createdAt || ''
      const date = dateSource ? new Date(dateSource) : null
      const dateStr = date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : ''

      const status = (b.status || '').toLowerCase() === 'completed' ? 'sent' : 'scheduled'

      return {
        id: b.id,
        title: b.title,
        message: b.body,
        status,
        recipients,
        sent,
        date: dateStr,
      }
    })
  }, [items])

  const summary = useMemo(() => {
    const total = broadcasts.length
    const scheduled = broadcasts.filter((b) => b.status === 'scheduled').length
    const sentTotal = broadcasts.reduce((acc, b) => acc + (typeof b.sent === 'number' ? b.sent : 0), 0)
    const recipientsTotal = broadcasts.reduce((acc, b) => acc + (typeof b.recipients === 'number' ? b.recipients : 0), 0)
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
                  <TableHead>Recipients</TableHead>
                  <TableHead>Date</TableHead>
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
                          broadcast.status === 'sent'
                            ? 'default'
                            : 'secondary'
                        }
                        className="gap-1"
                      >
                        {broadcast.status === 'sent' ? (
                          <CheckCircle className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {broadcast.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {broadcast.sent}/{broadcast.recipients}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {broadcast.date}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        {broadcast.status === 'scheduled' && (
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
