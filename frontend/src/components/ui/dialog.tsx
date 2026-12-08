import { X } from 'lucide-react'
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

interface DialogContextValue {
  open: boolean
  setOpen: (next: boolean) => void
  titleId: string
  descriptionId: string
  hasDescription: boolean
  setHasDescription: (has: boolean) => void
}

const DialogContext = createContext<DialogContextValue | null>(null)

function useDialogContext(): DialogContextValue {
  const ctx = useContext(DialogContext)
  if (!ctx) {
    throw new Error('Dialog components must be used within <Dialog>')
  }
  return ctx
}

export interface DialogProps {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  children: ReactNode
}

export function Dialog({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  children,
}: DialogProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen)
  const [hasDescription, setHasDescription] = useState(false)
  const titleId = useId()
  const descriptionId = useId()

  const isControlled = controlledOpen !== undefined
  const open = isControlled ? controlledOpen : uncontrolledOpen

  const setOpen = (next: boolean) => {
    if (!isControlled) {
      setUncontrolledOpen(next)
    }
    onOpenChange?.(next)
  }

  return (
    <DialogContext.Provider
      value={{ open, setOpen, titleId, descriptionId, hasDescription, setHasDescription }}
    >
      {children}
    </DialogContext.Provider>
  )
}

export type DialogTriggerProps = ComponentProps<'button'>

export function DialogTrigger({
  children,
  className,
  onClick,
  type = 'button',
  ...props
}: DialogTriggerProps) {
  const { setOpen } = useDialogContext()
  return (
    <button
      type={type}
      className={className}
      onClick={(e) => {
        onClick?.(e)
        setOpen(true)
      }}
      {...props}
    >
      {children}
    </button>
  )
}

export interface DialogContentProps extends ComponentProps<'dialog'> {
  children: ReactNode
  closeOnOutsideClick?: boolean
  closeOnEscape?: boolean
  showCloseButton?: boolean
}

export function DialogContent({
  children,
  className,
  closeOnOutsideClick = true,
  closeOnEscape = true,
  showCloseButton = true,
  ...props
}: DialogContentProps) {
  const { t } = useTranslation('common')
  const { open, setOpen, titleId, descriptionId, hasDescription } = useDialogContext()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideRef = useRef(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) {
      return
    }

    if (open && !dialog.open) {
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) {
      return
    }

    const handleClose = () => {
      // reset returnValue so stale values do not persist across opens
      dialog.returnValue = ''
      setOpen(false)
    }

    dialog.addEventListener('close', handleClose)
    return () => {
      dialog.removeEventListener('close', handleClose)
    }
  }, [setOpen])

  const isOutsideDialogBounds = (e: PointerEvent<HTMLDialogElement>, el: HTMLDialogElement) => {
    const rect = el.getBoundingClientRect()
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={hasDescription ? descriptionId : undefined}
      onCancel={(e) => {
        if (!closeOnEscape) {
          e.preventDefault()
        }
        props.onCancel?.(e)
      }}
      onPointerDown={(e) => {
        e.stopPropagation()
        if (!closeOnOutsideClick || !dialogRef.current) {
          return
        }
        pressedOutsideRef.current = isOutsideDialogBounds(e, dialogRef.current)
      }}
      onPointerUp={(e) => {
        e.stopPropagation()
        if (!closeOnOutsideClick || !dialogRef.current) {
          return
        }
        // require both press and release outside so text-selection drags do not dismiss
        if (pressedOutsideRef.current && isOutsideDialogBounds(e, dialogRef.current)) {
          setOpen(false)
        }
        pressedOutsideRef.current = false
      }}
      className={cn(
        'm-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-lg border border-border bg-card p-6 text-card-foreground shadow-lg backdrop:bg-scrim open:animate-in open:fade-in-0 open:zoom-in-95 duration-150 ease-out',
        className,
      )}
      {...props}
    >
      <div className="relative flex min-h-0 flex-1 flex-col gap-4">
        {showCloseButton ? (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t('actions.closeDialog')}
            className="absolute -top-1 -right-1 z-10 inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer pointer-coarse:h-11 pointer-coarse:w-11"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
        {children}
      </div>
    </dialog>
  )
}

export function DialogHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('flex flex-col gap-1.5 pr-8 pointer-coarse:pr-12 text-left', className)}
      {...props}
    />
  )
}

export function DialogFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  )
}

export function DialogTitle({ className, ...props }: ComponentProps<'h2'>) {
  const { titleId } = useDialogContext()
  return (
    <h2
      id={titleId}
      className={cn('text-lg font-semibold leading-none tracking-tight', className)}
      {...props}
    />
  )
}

export function DialogDescription({ className, ...props }: ComponentProps<'p'>) {
  const { descriptionId, setHasDescription } = useDialogContext()
  useEffect(() => {
    setHasDescription(true)
    return () => setHasDescription(false)
  }, [setHasDescription])
  return (
    <p id={descriptionId} className={cn('text-sm text-muted-foreground', className)} {...props} />
  )
}

export type DialogCloseProps = ComponentProps<'button'>

export function DialogClose({
  children,
  className,
  onClick,
  type = 'button',
  ...props
}: DialogCloseProps) {
  const { setOpen } = useDialogContext()
  return (
    <button
      type={type}
      className={className}
      onClick={(e) => {
        onClick?.(e)
        setOpen(false)
      }}
      {...props}
    >
      {children}
    </button>
  )
}
