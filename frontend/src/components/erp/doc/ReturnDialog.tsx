import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { invalidateResource, postPath } from '@/api/resource'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { dec, isQtyStr } from '@/lib/decimal'
import { Qty } from '../format'
import { ErrorAlert } from '../states'
import type { AnyDocConfig, IDocBase } from './types'

interface IReturnLine {
  id: string
  qty: string
  returned_qty?: string
  item: { item_code: string; item_name: string }
}


/** Trả hàng PR/DN: chọn số lượng trả từng dòng → backend tạo phiếu trả Draft. */
export function ReturnDialog<T extends IDocBase>({
  config,
  doc,
  open,
  onOpenChange,
}: {
  config: AnyDocConfig<T>
  doc: T
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const lines = ((doc as unknown as { items: IReturnLine[] }).items ?? []).map((l) => ({
    ...l,
    left: dec(l.qty).minus(dec(l.returned_qty)),
  }))
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(lines.map((l) => [l.id, l.left.gt(0) ? l.left.toString() : '0'])),
  )
  const navigate = useNavigate()
  const qc = useQueryClient()

  const invalid = lines.filter((l) => {
    const v = (qty[l.id] ?? '').trim()
    return !isQtyStr(v) || dec(v).gt(l.left)
  })
  const chosen = lines.filter((l) => dec(qty[l.id]).gt(0))

  const make = useMutation({
    mutationFn: () =>
      postPath<{ id: string; name: string }>(`${config.resource.base}/${doc.id}/make-return`, {
        items: chosen.map((l) => ({ return_against_item_id: l.id, qty: qty[l.id].trim() })),
      }),
    onSuccess: async (ret) => {
      await invalidateResource(qc, config.resource.key)
      toast.success(`Đã tạo phiếu trả nháp ${ret.name} — kiểm tra rồi Submit`)
      onOpenChange(false)
      navigate(`${config.path}/${ret.id}`)
    },
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Trả hàng cho {doc.name}</DialogTitle>
          <DialogDescription>Nhập số lượng trả cho từng dòng (0 = không trả). Phiếu trả được tạo ở dạng nháp.</DialogDescription>
        </DialogHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Mặt hàng</TableHead>
              <TableHead className="text-right">Còn trả được</TableHead>
              <TableHead className="w-32 text-right">Trả</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l) => (
              <TableRow key={l.id}>
                <TableCell>
                  <div className="font-medium">{l.item.item_name}</div>
                  <div className="text-muted-foreground text-xs">{l.item.item_code}</div>
                </TableCell>
                <TableCell className="text-right">
                  <Qty value={l.left.toString()} />
                </TableCell>
                <TableCell>
                  <Input
                    className="num text-right"
                    inputMode="decimal"
                    disabled={!l.left.gt(0)}
                    aria-invalid={invalid.includes(l)}
                    value={qty[l.id] ?? ''}
                    onChange={(e) => setQty((s) => ({ ...s, [l.id]: e.target.value }))}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {invalid.length > 0 && (
          <p className="text-tone-danger-fg text-xs">Số lượng trả phải là số ≥ 0 (tối đa 3 chữ số lẻ) và không vượt số còn trả được.</p>
        )}
        <ErrorAlert error={make.error} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
          <Button disabled={make.isPending || invalid.length > 0 || chosen.length === 0} onClick={() => make.mutate()}>
            {make.isPending ? 'Đang tạo…' : 'Tạo phiếu trả'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
