'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { getAdminIdentity, isAdminRole } from '@/lib/adminIdentity'

const ALLOWED_NON_ADMIN_PATHS = new Set<string>(['/dashboard', '/training-data'])

export function RoleGuard() {
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    const p = String(pathname || '')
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
