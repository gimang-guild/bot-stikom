'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { getAdminIdentity, isAdminRole } from '@/lib/adminIdentity'

const ALLOWED_NON_ADMIN_PATHS = new Set<string>(['/dashboard', '/training-data', '/history'])

function normalizePath(pathname: string) {
  let p = String(pathname || '')
  if (!p) return ''
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1)
  return p
}

export function RoleGuard() {
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    const p = normalizePath(pathname || '')
    if (!p || p === '/' || p.startsWith('/login')) return

    const ident = getAdminIdentity()
    const role = ident && ident.role ? String(ident.role) : null
    if (!role) return

    if (!isAdminRole(role)) {
      if (!ALLOWED_NON_ADMIN_PATHS.has(p)) {
        router.replace('/dashboard')
      }
    }
  }, [pathname, router])

  return null
}
