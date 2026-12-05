import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import type { AnyDocConfig, IDocBase } from './types'

/** Lưu chứng từ: tạo (POST → mở chi tiết) hoặc sửa Draft (PUT). Dùng chung cho mọi form chứng từ. */
export function useDocSave<T extends IDocBase>(config: AnyDocConfig<T>, doc?: T) {
  const navigate = useNavigate()
  const create = config.resource.useCreate!()
  const update = config.resource.useUpdate!()
  const save = async (body: unknown): Promise<T> => {
    if (doc) {
      const r = await update.mutateAsync({ id: doc.id, body })
      toast.success(`Đã lưu ${r.name}`)
      return r
    }
    const r = await create.mutateAsync(body)
    toast.success(`Đã tạo ${r.name}`)
    navigate(`${config.path}/${r.id}`, { replace: true })
    return r
  }
  return { save, pending: create.isPending || update.isPending, error: create.error ?? update.error }
}
