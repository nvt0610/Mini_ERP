import { FileQuestion, ShieldX, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { isRouteErrorResponse, Link, useRouteError } from 'react-router'
import { isApiError } from '@/api/errors'
import { Button } from '@/components/ui/button'

function ErrorScreen({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <div className="bg-muted text-muted-foreground rounded-full p-4">{icon}</div>
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-muted-foreground max-w-md text-sm">{text}</p>
      <div className="mt-2 flex gap-2">
        {action}
        <Button asChild variant="outline">
          <Link to="/">Về trang chủ</Link>
        </Button>
      </div>
    </div>
  )
}

export function Forbidden() {
  return (
    <ErrorScreen
      icon={<ShieldX className="size-8" />}
      title="Bạn không có quyền"
      text="Tài khoản của bạn không được xem trang này. Liên hệ quản trị nếu cần thêm quyền."
    />
  )
}

export function NotFound() {
  return (
    <ErrorScreen
      icon={<FileQuestion className="size-8" />}
      title="Không tìm thấy"
      text="Trang hoặc chứng từ bạn tìm không tồn tại hoặc đã bị xoá."
    />
  )
}

/** errorElement của route: lỗi một trang không làm trắng cả app. */
export function RouteError() {
  const err = useRouteError()
  if (isRouteErrorResponse(err) && err.status === 404) return <NotFound />
  if (isApiError(err) && err.status === 404) return <NotFound />
  if (isApiError(err) && err.status === 403) return <Forbidden />
  return (
    <ErrorScreen
      icon={<TriangleAlert className="size-8" />}
      title="Có lỗi xảy ra"
      text={isApiError(err) ? err.message : 'Trang gặp lỗi không mong muốn. Thử tải lại.'}
      action={<Button onClick={() => window.location.reload()}>Tải lại</Button>}
    />
  )
}
