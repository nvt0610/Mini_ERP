import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import { isApiError } from '@/api/errors'
import { useAuth } from '@/auth/auth-context'
import { ErrorAlert } from '@/components/erp/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ROLE } from '@/lib/labels'

const schema = z.object({
  email: z.email('Email không hợp lệ'),
  password: z.string().min(1, 'Nhập mật khẩu'),
})
type Values = z.infer<typeof schema>

// Tài khoản demo (backend: prisma/seed-demo.ts). Mật khẩu chỉ điền sẵn khi build demo có VITE_DEMO_PASSWORD.
const DEMO = [
  ...(import.meta.env.VITE_DEMO_ADMIN_EMAIL ? [{ email: import.meta.env.VITE_DEMO_ADMIN_EMAIL, role: ROLE.ADMIN }] : []),
  { email: 'kho@minierp.local', role: ROLE.STOCK },
  { email: 'banhang@minierp.local', role: ROLE.SALES },
  { email: 'muahang@minierp.local', role: ROLE.PURCHASE },
  { email: 'kho.muahang@minierp.local', role: `${ROLE.STOCK} + ${ROLE.PURCHASE}` },
]

/** Chỉ cho phép quay về đường dẫn nội bộ (tránh open redirect qua ?next=). */
function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/'
}

export function LoginPage() {
  const { status, login } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [error, setError] = useState<unknown>(null)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })

  if (status === 'authenticated') return <Navigate to={next} replace />

  const onSubmit = form.handleSubmit(async (v) => {
    setError(null)
    try {
      await login(v.email, v.password)
      navigate(next, { replace: true })
    } catch (e) {
      // 401: sai email/mật khẩu hoặc bị khoá — backend cố ý trả cùng một thông báo.
      setError(isApiError(e) && e.status === 401 ? new Error('Email hoặc mật khẩu không đúng') : e)
    }
  })

  const errs = form.formState.errors
  return (
    <Card>
      <CardHeader>
        <CardTitle>Đăng nhập</CardTitle>
        <CardDescription>Dùng tài khoản do quản trị cấp.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <ErrorAlert error={error} />
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="username" autoFocus {...form.register('email')} aria-invalid={!!errs.email} />
            {errs.email && <p className="text-destructive text-xs">{errs.email.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Mật khẩu</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              {...form.register('password')}
              aria-invalid={!!errs.password}
            />
            {errs.password && <p className="text-destructive text-xs">{errs.password.message}</p>}
          </div>
          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </Button>
        </form>

        {import.meta.env.VITE_DEMO_MODE === 'true' && (
          <div className="mt-6 border-t pt-4">
            <p className="text-muted-foreground mb-2 text-xs font-medium uppercase">Tài khoản demo</p>
            <div className="grid gap-1.5">
              {DEMO.map((d) => (
                <button
                  key={d.email}
                  type="button"
                  className="hover:bg-accent flex items-center justify-between rounded-md border px-3 py-1.5 text-left text-sm"
                  onClick={() => {
                    form.setValue('email', d.email)
                    if (import.meta.env.VITE_DEMO_PASSWORD) form.setValue('password', import.meta.env.VITE_DEMO_PASSWORD)
                  }}
                >
                  <span className="truncate">{d.email}</span>
                  <span className="text-muted-foreground ml-2 shrink-0 text-xs">{d.role}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
