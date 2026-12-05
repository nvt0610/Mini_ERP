import { Bell } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { useNotifications } from '@/modules/notification/api'

/** Badge số chưa đọc — poll 60s + khi tab được focus lại. */
export function NotificationBell() {
  const { data } = useNotifications({ is_read: false, page_size: 1 }, { poll: true })
  const n = data?.unread_count ?? 0
  return (
    <Button asChild variant="ghost" size="icon" className="relative" aria-label={`Thông báo, ${n} chưa đọc`}>
      <Link to="/notifications">
        <Bell />
        {n > 0 && (
          <span className="bg-destructive absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white">
            {n > 99 ? '99+' : n}
          </span>
        )}
      </Link>
    </Button>
  )
}
