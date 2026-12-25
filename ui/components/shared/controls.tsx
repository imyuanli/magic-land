import type { ComponentProps, ReactElement, ReactNode } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
} from '@/components/ui/alert-dialog'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

export function SheetCard({ children, className, ...props }: ComponentProps<typeof Card>) {
  return (
    <Card className={cn('card gap-0 py-0', className)} {...props}>
      <CardContent className="px-4 py-3">{children}</CardContent>
    </Card>
  )
}
export function Segments({
  items,
  value,
  onChange,
  label,
}: {
  items: string[]
  value: string
  onChange: (key: string) => void
  label: string
}) {
  return (
    <Tabs value={value} onValueChange={onChange}>
      <TabsList aria-label={label} className="w-full">
        {items.map((key) => (
          <TabsTrigger value={key} key={key}>
            {key}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
export function Choice({
  value,
  items,
  onChange,
  label,
  disabled,
}: {
  value: string
  items: Record<string, string>
  onChange: (v: string) => void
  label: string
  disabled?: boolean
}) {
  return (
    <Select disabled={disabled} value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        position="popper"
        collisionBoundary={document.querySelector('.surface')}
        collisionPadding={12}
      >
        <SelectGroup>
          {Object.entries(items).map(([id, title]) => (
            <SelectItem key={id} value={id}>
              {title}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
export function Confirm({
  children,
  title,
  detail,
  action = '删除',
  onConfirm,
}: {
  children: ReactElement
  title: string
  detail?: ReactNode
  action?: string
  onConfirm: () => void
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{detail ?? '此操作无法撤销。'}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel value="cancel">取消</AlertDialogCancel>
          <AlertDialogAction value="clear" variant="destructive" onClick={onConfirm}>
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
