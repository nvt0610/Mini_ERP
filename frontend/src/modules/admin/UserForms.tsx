import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { ArrowLeft, Save } from 'lucide-react'
import { Controller, useForm, type Control } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { client, unwrap } from '@/api/client'
import type { Role, S } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { Field } from '@/components/erp/doc/DocForm'
import { PageHeader } from '@/components/erp/PageHeader'
import { ErrorAlert, Section } from '@/components/erp/states'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { ROLE } from '@/lib/labels'
import { users } from './api'

const ROLES = Object.keys(ROLE) as Role[]
const ROLE_HINT: Record<Role, string> = {
  ADMIN: 'Toàn quyền, quản lý người dùng',
  STOCK: 'Kho: phiếu kho, tồn kho, danh mục hàng',
  SALES: 'Bán hàng: đơn bán, xuất hàng, hoá đơn bán, phiếu thu',
  PURCHASE: 'Mua hàng: đơn mua, nhập hàng, hoá đơn mua, phiếu chi',
}
const roles = z.array(z.enum(ROLES as [Role, ...Role[]])).min(1, 'Chọn ít nhất 1 vai trò')
const password = z.string().min(8, 'Tối thiểu 8 ký tự').max(128)

function RolesField({ control, error, lockAdmin }: { control: Control<{ roles: Role[] }>; error?: string; lockAdmin?: boolean }) {
  return (
    <Field label="Vai trò" error={error}>
      <Controller
        control={control}
        name="roles"
        render={({ field }) => (
          <div className="grid gap-2 sm:grid-cols-2">
            {ROLES.map((r) => {
              const on = field.value.includes(r)
              const locked = lockAdmin && r === 'ADMIN'
              return (
                <label key={r} className="hover:bg-accent/50 flex cursor-pointer items-start gap-2 rounded-md border p-2.5">
                  <Checkbox
                    checked={on}
                    disabled={locked}
                    onCheckedChange={(c) => field.onChange(c ? [...field.value, r] : field.value.filter((x) => x !== r))}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block text-sm font-medium">{ROLE[r]}</span>
                    <span className="text-muted-foreground block text-xs">
                      {locked ? 'Không tự gỡ quyền quản trị của chính mình' : ROLE_HINT[r]}
                    </span>
                  </span>
                </label>
              )
            })}
          </div>
        )}
      />
    </Field>
  )
}

const createSchema = z.object({
  email: z.email('Email không hợp lệ'),
  full_name: z.string().trim().min(1, 'Nhập họ tên').max(200),
  password,
  roles,
})
type CreateValues = z.infer<typeof createSchema>

/** P26 — thêm người dùng. */
export function UserCreatePage() {
  const navigate = useNavigate()
  const create = users.useCreate()
  const form = useForm<CreateValues>({
    resolver: zodResolver(createSchema),
    defaultValues: { email: '', full_name: '', password: '', roles: [] },
  })
  const e = form.formState.errors
  const onSubmit = form.handleSubmit(async (v) => {
    const u = await create.mutateAsync({ ...v, email: v.email.trim().toLowerCase() }).catch(() => null)
    if (!u) return
    toast.success(`Đã tạo ${u.email}`)
    navigate(`/admin/users/${u.id}`, { replace: true })
  })
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-(--gap)">
      <PageHeader
        title="Thêm người dùng"
        actions={
          <Button asChild variant="outline">
            <Link to="/admin/users">
              <ArrowLeft /> Danh sách
            </Link>
          </Button>
        }
      />
      <Section>
        <div className="grid max-w-2xl gap-(--gap)">
          <div className="grid gap-(--gap) sm:grid-cols-2">
            <Field label="Email" error={e.email?.message}>
              <Input type="email" autoComplete="off" {...form.register('email')} />
            </Field>
            <Field label="Họ tên" error={e.full_name?.message}>
              <Input {...form.register('full_name')} />
            </Field>
          </div>
          <Field label="Mật khẩu ban đầu" error={e.password?.message} hint="Tối thiểu 8 ký tự. Gửi riêng cho người dùng, nhắc họ đổi sau khi đăng nhập.">
            <Input type="password" autoComplete="new-password" {...form.register('password')} />
          </Field>
          <RolesField control={form.control as never} error={e.roles?.message} />
        </div>
      </Section>
      <ErrorAlert error={create.error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => navigate(-1)}>
          Huỷ
        </Button>
        <Button type="submit" disabled={create.isPending}>
          <Save /> {create.isPending ? 'Đang tạo…' : 'Tạo người dùng'}
        </Button>
      </div>
    </form>
  )
}

const editSchema = z.object({ full_name: z.string().trim().min(1, 'Nhập họ tên').max(200), roles, enabled: z.boolean() })
type EditValues = z.infer<typeof editSchema>

/** Sửa họ tên, vai trò, khoá/mở. Backend thu hồi phiên khi đổi role/khoá. */
export function UserEditDialog({ user, open, onOpenChange }: { user: S['UserView']; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { user: me } = useAuth()
  const update = users.useUpdate()
  const form = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    defaultValues: { full_name: user.full_name, roles: user.roles, enabled: user.enabled },
  })
  const e = form.formState.errors
  const self = me?.id === user.id
  const onSubmit = form.handleSubmit(async (v) => {
    const r = await update.mutateAsync({ id: user.id, body: v }).catch(() => null)
    if (!r) return
    toast.success('Đã lưu người dùng')
    onOpenChange(false)
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>Sửa {user.email}</DialogTitle>
            <DialogDescription>Đổi vai trò hoặc khoá tài khoản sẽ đăng xuất người dùng khỏi mọi phiên.</DialogDescription>
          </DialogHeader>
          <Field label="Họ tên" error={e.full_name?.message}>
            <Input {...form.register('full_name')} />
          </Field>
          <RolesField control={form.control as never} error={e.roles?.message} lockAdmin={self && user.roles.includes('ADMIN')} />
          <Controller
            control={form.control}
            name="enabled"
            render={({ field }) => (
              <div className="flex items-center gap-3">
                <Switch id="enabled" checked={field.value} onCheckedChange={field.onChange} disabled={self} />
                <Label htmlFor="enabled">{field.value ? 'Đang hoạt động' : 'Đã khoá'}</Label>
                {self && <span className="text-muted-foreground text-xs">(không tự khoá chính mình)</span>}
              </div>
            )}
          />
          <ErrorAlert error={update.error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Huỷ
            </Button>
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? 'Đang lưu…' : 'Lưu'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const pwSchema = z.object({ password, confirm: z.string() }).refine((v) => v.password === v.confirm, {
  path: ['confirm'],
  message: 'Nhập lại không khớp',
})

/** ADMIN đặt lại mật khẩu (PUT /users/:id/password). */
export function SetPasswordDialog({ user, open, onOpenChange }: { user: S['UserView']; open: boolean; onOpenChange: (o: boolean) => void }) {
  const form = useForm<z.infer<typeof pwSchema>>({ resolver: zodResolver(pwSchema), defaultValues: { password: '', confirm: '' } })
  const set = useMutation({
    mutationFn: (pw: string) =>
      unwrap(client.PUT('/api/users/{id}/password', { params: { path: { id: user.id } }, body: { password: pw } })),
    onSuccess: () => {
      toast.success(`Đã đặt lại mật khẩu cho ${user.email}`)
      form.reset()
      onOpenChange(false)
    },
  })
  const e = form.formState.errors
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={form.handleSubmit((v) => set.mutate(v.password))} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>Đặt lại mật khẩu</DialogTitle>
            <DialogDescription>{user.email} sẽ bị đăng xuất khỏi mọi phiên.</DialogDescription>
          </DialogHeader>
          <Field label="Mật khẩu mới" error={e.password?.message}>
            <Input type="password" autoComplete="new-password" {...form.register('password')} />
          </Field>
          <Field label="Nhập lại" error={e.confirm?.message}>
            <Input type="password" autoComplete="new-password" {...form.register('confirm')} />
          </Field>
          <ErrorAlert error={set.error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Huỷ
            </Button>
            <Button type="submit" disabled={set.isPending}>
              {set.isPending ? 'Đang lưu…' : 'Đặt mật khẩu'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
