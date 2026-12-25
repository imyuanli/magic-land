import type { ComponentProps } from 'react'
import { Calendar } from '@/components/ui/calendar'
import { zhCN } from 'date-fns/locale/zh-CN'

export default function DatePicker(props: ComponentProps<typeof Calendar>) {
  return <Calendar locale={zhCN} {...props} />
}
