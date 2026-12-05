import { Hammer } from 'lucide-react'
import { PageHeader } from './PageHeader'
import { Section } from './states'

/** Chỗ giữ route cho phần làm ở Phase 2 (form tạo/sửa…), để test điều hướng + quyền ngay. */
export function ComingSoon({ title, note }: { title: string; note?: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Section>
        <div className="text-muted-foreground flex items-center gap-3 text-sm">
          <Hammer className="size-5" />
          {note ?? 'Màn hình này sẽ hoàn thiện ở Phase 2 (docs/todo/frontend-todo.md mục 5).'}
        </div>
      </Section>
    </>
  )
}
