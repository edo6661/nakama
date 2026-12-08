import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, Eye, EyeOff, Loader2, LogIn } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/features/auth/hooks/useAuth'
import type { AuthUser } from '@/features/auth/types/auth.types'
import { getRoleLabelKey } from '@/features/auth/utils/roleLabel'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'
import { notify } from '@/lib/notify'

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, zodMessage('emailRequired'))
    .email(zodMessage('email')),
  password: z.string().min(1, zodMessage('passwordRequired')),
})

type LoginFormValues = z.infer<typeof loginSchema>

export interface LoginFormProps {
  onSuccess?: (user: AuthUser) => void
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const { t } = useTranslation('auth')
  const { t: tCommon } = useTranslation('common')
  const { t: tErrors } = useTranslation('errors')
  const { t: tValidation } = useTranslation('validation')
  const { login, isLoggingIn } = useAuth()
  const [showPassword, setShowPassword] = useState(false)
  const [submitError, setSubmitError] = useState<unknown>(null)

  const {
    register,
    handleSubmit,
    trigger,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    mode: 'onBlur',
    defaultValues: {
      email: '',
      password: '',
    },
  })

  useRevalidateOnLanguageChange(errors, trigger)

  const isPending = isSubmitting || isLoggingIn
  const rootErrorMessage =
    submitError !== null ? getApiErrorMessage(submitError, tErrors) : null

  const onSubmit = async (values: LoginFormValues) => {
    setSubmitError(null)
    clearErrors('root')
    try {
      const response = await login(values)
      notify.success('auth:login.success', {
        description: 'auth:login.successDetail',
        descriptionValues: {
          email: response.user.email,
          role: tCommon(
            getRoleLabelKey(response.user.active_role, response.user.is_manager),
          ),
        },
      })
      onSuccess?.(response.user)
    } catch (err) {
      setSubmitError(err)
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      {rootErrorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive-text"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p>{rootErrorMessage}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t('form.forgotPasswordHint')}</p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="login-email">
          {tValidation('fields.email')}{' '}
          <span aria-hidden="true" className="text-destructive-text">
            *
          </span>
        </Label>
        <Input
          id="login-email"
          type="email"
          autoComplete="username"
          spellCheck={false}
          autoCapitalize="none"
          enterKeyHint="next"
          placeholder={t('form.emailPlaceholder')}
          required
          className="pointer-coarse:h-11"
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? 'login-email-error' : undefined}
          {...register('email', {
            onChange: () => {
              if (submitError !== null) setSubmitError(null)
              if (errors.root) clearErrors('root')
            },
          })}
        />
        {errors.email?.message ? (
          <p id="login-email-error" role="alert" className="text-xs text-destructive-text">
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="login-password">
          {tValidation('fields.password')}{' '}
          <span aria-hidden="true" className="text-destructive-text">
            *
          </span>
        </Label>
        <div className="relative">
          <Input
            id="login-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            enterKeyHint="done"
            placeholder={t('form.passwordPlaceholder')}
            required
            className="pr-10 pointer-coarse:h-11 pointer-coarse:pr-11"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? 'login-password-error' : undefined}
            {...register('password', {
              onChange: () => {
                if (submitError !== null) setSubmitError(null)
                if (errors.root) clearErrors('root')
              },
            })}
          />
          <button
            type="button"
            aria-pressed={showPassword}
            aria-label={showPassword ? t('form.hidePassword') : t('form.showPassword')}
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:w-11"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
        {errors.password?.message ? (
          <p id="login-password-error" role="alert" className="text-xs text-destructive-text">
            {errors.password.message}
          </p>
        ) : null}
      </div>

      <Button type="submit" disabled={isPending} className="mt-1 w-full">
        {isPending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t('form.signingIn')}
          </>
        ) : (
          <>
            <LogIn className="h-4 w-4" aria-hidden="true" />
            {t('form.signIn')}
          </>
        )}
      </Button>
    </form>
  )
}
