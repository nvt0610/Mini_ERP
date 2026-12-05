import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { client, unwrap } from '@/api/client'
import { useAuth } from '@/auth/auth-context'
import { ToneBadge } from '@/components/erp/Tone'
import { PageHeader } from '@/components/erp/PageHeader'
import { ErrorAlert, FieldGrid, Section } from '@/components/erp/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ROLE } from '@/lib/labels'

const schema = z
  .object({
    current_password: z.string().min(1, 'Nhập mật khẩu hiện tại'),
    new_password: z.string().min(8, 'Mật khẩu mới tối thiểu 8 ký tự'),
    confirm: z.string(),
  })
  .refine((v) => v.new_password === v.confirm, { path: ['confirm'], message: 'Nhập lại không khớp' })
type Values = z.infer<typeof schema>

export function AccountPage() {
  const { user, forget } = useAuth()
  const navigate = useNavigate()
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { current_password: '', new_password: '', confirm: '' } })
  const change = useMutation({
    mutationFn: (v: Values) =>
      unwrap(
        client.POST('/api/auth/change-password', {
          body: { current_password: v.current_password, new_password: v.new_password },
        }),
      ),
    onSuccess: () => {
      // Backend thu hồi mọi phiên → đăng nhập lại.
      toast.success('Đã đổi mật khẩu. Đăng nhập lại bằng mật khẩu mới.')
      forget()
      navigate('/login', { replace: true })
    },
  })
  if (!user) return null
  const errs = form.formState.errors

  return (
    <div className="max-w-3xl space-y-(--gap)">
      <PageHeader title="Tài khoản của tôi" />
      <Section title="Thông tin">
        <FieldGrid
          fields={[
            { label: 'Họ tên', value: user.full_name },
            { label: 'Email', value: user.email },
            {
              label: 'Vai trò',
              value: (
                <span className="flex flex-wrap gap-1">
                  {user.roles.map((r) => (
                    <ToneBadge key={r} tone="info">
                      {ROLE[r]}
                    </ToneBadge>
                  ))}
                </span>
              ),
            },
          ]}
        />
        <p className="text-muted-foreground mt-3 text-xs">Muốn đổi họ tên hoặc vai trò: liên hệ quản trị.</p>
      </Section>
      <Section title="Đổi mật khẩu">
        <form onSubmit={form.handleSubmit((v) => change.mutate(v))} className="max-w-sm space-y-4" noValidate>
          <ErrorAlert error={change.error} />
          {(
            [
              ['current_password', 'Mật khẩu hiện tại', 'current-password'],
              ['new_password', 'Mật khẩu mới', 'new-password'],
              ['confirm', 'Nhập lại mật khẩu mới', 'new-password'],
            ] as const
          ).map(([name, label, ac]) => (
            <div key={name} className="space-y-1.5">
              <Label htmlFor={name}>{label}</Label>
              <Input id={name} type="password" autoComplete={ac} {...form.register(name)} aria-invalid={!!errs[name]} />
              {errs[name] && <p className="text-destructive text-xs">{errs[name]?.message}</p>}
            </div>
          ))}
          <Button type="submit" disabled={change.isPending}>
            {change.isPending ? 'Đang đổi…' : 'Đổi mật khẩu'}
          </Button>
          <p className="text-muted-foreground text-xs">Đổi xong, mọi phiên đăng nhập (kể cả máy khác) sẽ bị đăng xuất.</p>
        </form>
      </Section>
    </div>
  )
}
