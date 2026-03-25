'use client'

import { useEffect, useMemo, useState } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { Send, Phone, MoreVertical } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { adminFetchJson } from '@/lib/adminApi'

type ChatMessage = {
  direction?: 'user' | 'bot' | 'agent' | 'system' | string
  message?: string
  at?: string
}

type LiveChatItem = {
  chatId: string
  status?: string
  lastSeenAt?: string
  optIn?: boolean | null
  lastMessage?: ChatMessage | null
}

type UiChat = {
  id: string
  name: string
  status: 'online' | 'away' | 'offline'
  chatStatus?: string
  optIn?: boolean | null
  lastMsg: string
  time: string
}

function computePresence(lastSeenAt?: string): 'online' | 'away' | 'offline' {
  if (!lastSeenAt) return 'offline'
  const d = new Date(lastSeenAt)
  if (Number.isNaN(d.getTime())) return 'offline'
  const minutes = (Date.now() - d.getTime()) / (1000 * 60)
  if (minutes <= 10) return 'online'
  if (minutes <= 60) return 'away'
  return 'offline'
}

export default function LiveChatPage() {
  const [rawChats, setRawChats] = useState<LiveChatItem[] | null>(null)
  const chats = useMemo<UiChat[]>(() => {
    if (!rawChats) {
      return [
        { id: '1', name: 'John Doe', status: 'online', lastMsg: 'Thanks for the help!', time: '2m ago' },
        { id: '2', name: 'Jane Smith', status: 'online', lastMsg: 'When will it be ready?', time: '5m ago' },
        { id: '3', name: 'Mike Wilson', status: 'away', lastMsg: 'See you tomorrow', time: '1h ago' },
        { id: '4', name: 'Sarah Johnson', status: 'offline', lastMsg: 'Got it, thanks', time: '3h ago' },
      ]
    }

    return rawChats.map((c) => {
      const lastSeen = c.lastSeenAt ? new Date(c.lastSeenAt) : null
      const time = lastSeen && !Number.isNaN(lastSeen.getTime())
        ? formatDistanceToNow(lastSeen, { addSuffix: true })
        : ''

      return {
        id: c.chatId,
        name: c.chatId,
        status: computePresence(c.lastSeenAt),
        chatStatus: c.status,
        optIn: typeof c.optIn === 'boolean' ? c.optIn : null,
        lastMsg: c.lastMessage && c.lastMessage.message ? c.lastMessage.message : '',
        time,
      }
    })
  }, [rawChats])

  const [selectedChat, setSelectedChat] = useState<UiChat>(chats[0])
  const [inputValue, setInputValue] = useState('')
  const [rawMessages, setRawMessages] = useState<ChatMessage[] | null>(null)

  useEffect(() => {
    let cancelled = false

    async function loadChats() {
      try {
        const res = await adminFetchJson<LiveChatItem[]>('/admin/live-chats')
        if (cancelled) return
        setRawChats(Array.isArray(res) ? res : [])
      } catch {
        // Keep fallback UI.
      }
    }

    loadChats()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    // Keep selected chat stable when loading real data.
    if (!rawChats) return
    if (rawChats.length === 0) return

    const exists = chats.some((c) => c.id === selectedChat.id)
    if (!exists) setSelectedChat(chats[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawChats, chats])

  useEffect(() => {
    let cancelled = false

    async function loadMessages() {
      if (!selectedChat || !selectedChat.id) return

      try {
        const res = await adminFetchJson<ChatMessage[]>(`/admin/live-chats/${encodeURIComponent(selectedChat.id)}/messages`)
        if (cancelled) return
        setRawMessages(Array.isArray(res) ? res : [])
      } catch {
        // Keep fallback UI.
      }
    }

    loadMessages()
    return () => {
      cancelled = true
    }
  }, [selectedChat])

  const messages = useMemo(() => {
    if (!rawMessages) {
      return [
        { id: '1', sender: 'user', name: 'John Doe', message: 'Hi, do you have this product in stock?', time: '10:30' },
        { id: '2', sender: 'bot', message: 'Yes, we do! Which color would you like?', time: '10:31' },
        { id: '3', sender: 'user', name: 'John Doe', message: 'I prefer blue', time: '10:32' },
        { id: '4', sender: 'bot', message: 'Great! Blue is a popular choice. Let me check availability...', time: '10:33' },
        { id: '5', sender: 'bot', message: 'We have 5 units in stock. Would you like to proceed with the purchase?', time: '10:34' },
        { id: '6', sender: 'user', name: 'John Doe', message: 'Yes please!', time: '10:35' },
      ]
    }

    return rawMessages.map((m, idx) => {
      const at = m.at ? new Date(m.at) : null
      const time = at && !Number.isNaN(at.getTime())
        ? at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : ''

      const sender = m.direction === 'user' ? 'user' : 'bot'

      return {
        id: `${idx}-${m.at || ''}`,
        sender,
        name: selectedChat.name,
        message: m.message || '',
        time,
      }
    })
  }, [rawMessages, selectedChat.name])

  async function handleSend() {
    const text = inputValue.trim()
    if (!text) return

    try {
      await adminFetchJson(`/admin/live-chats/${encodeURIComponent(selectedChat.id)}/reply`, {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      })

      setInputValue('')
      // Refresh message list
      try {
        const res = await adminFetchJson<ChatMessage[]>(`/admin/live-chats/${encodeURIComponent(selectedChat.id)}/messages`)
        setRawMessages(Array.isArray(res) ? res : [])
      } catch {
        // ignore
      }
    } catch {
      // ignore
    }
  }

  return (
    <div className="space-y-8 p-8">
      <div>
        <h1 className="text-3xl font-bold">Live Chat</h1>
        <p className="text-muted-foreground mt-2">Manage live conversations with customers</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 h-[600px]">
        {/* Chat List */}
        <Card className="lg:col-span-1 p-4 flex flex-col">
          <div className="mb-4">
            <Input placeholder="Search chats..." />
          </div>
          <ScrollArea className="flex-1">
            <div className="space-y-2">
              {chats.map((chat) => (
                <button
                  key={chat.id}
                  onClick={() => setSelectedChat(chat)}
                  className={`w-full text-left p-3 rounded-lg transition-colors ${
                    selectedChat.id === chat.id
                      ? 'bg-primary text-primary-foreground'
                      : 'hover:bg-muted'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <p className="font-medium">{chat.name}</p>
                        <div
                          className={`h-2 w-2 rounded-full ${
                            chat.status === 'online'
                              ? 'bg-green-500'
                              : chat.status === 'away'
                                ? 'bg-yellow-500'
                                : 'bg-gray-500'
                          }`}
                        />
                      </div>
                      <p className="text-sm truncate opacity-75">
                        {chat.lastMsg}
                      </p>
                      <p className="text-xs opacity-60">
                        {(chat.chatStatus || 'HUMAN')}{chat.optIn == null ? '' : chat.optIn ? ' • opt-in' : ' • opt-out'}
                      </p>
                      <p className="text-xs opacity-60">{chat.time}</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </ScrollArea>
        </Card>

        {/* Chat Area */}
        <Card className="lg:col-span-3 flex flex-col">
          {/* Chat Header */}
          <div className="border-b border-border p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-semibold">{selectedChat.name}</p>
                  <div
                    className={`h-2 w-2 rounded-full ${
                      selectedChat.status === 'online'
                        ? 'bg-green-500'
                        : selectedChat.status === 'away'
                          ? 'bg-yellow-500'
                          : 'bg-gray-500'
                    }`}
                  />
                </div>
                <p className="text-sm text-muted-foreground capitalize">
                  {selectedChat.status}
                  <span className="ml-2">
                    {(selectedChat.chatStatus || 'HUMAN')}
                    {selectedChat.optIn == null ? '' : selectedChat.optIn ? ' • opt-in' : ' • opt-out'}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm">
                <Phone className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="sm">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Messages */}
          <ScrollArea className="flex-1 p-4">
            <div className="space-y-4">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.sender === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    className={`max-w-xs px-4 py-2 rounded-lg ${
                      msg.sender === 'user'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {msg.sender === 'user' && (
                      <p className="text-xs font-semibold mb-1">
                        {msg.name}
                      </p>
                    )}
                    <p className="text-sm">{msg.message}</p>
                    <p className="text-xs opacity-70 mt-1">{msg.time}</p>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>

          {/* Input */}
          <div className="border-t border-border p-4">
            <div className="flex gap-2">
              <Input
                placeholder="Type a message..."
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
              />
              <Button className="gap-2" onClick={handleSend} disabled={!inputValue.trim()}>
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
