// Client-side checks mirror backend/app/schemas/auth.py. The backend stays authoritative.

import { t } from '../i18n/core'

export const PASSWORD_MIN_LENGTH = 10
export const PASSWORD_MAX_LENGTH = 128
export const NAME_MAX_LENGTH = 120
export const EMAIL_MAX_LENGTH = 320

export type FieldErrors<K extends string> = Partial<Record<K, string>>

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateEmail(email: string): string | undefined {
  const value = email.trim()
  if (!value) return t('validation.emailRequired')
  if (value.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(value)) return t('validation.emailInvalid')
  return undefined
}

export function validateNewPassword(password: string): string | undefined {
  if (password.length < PASSWORD_MIN_LENGTH) return t('validation.atLeast', { count: PASSWORD_MIN_LENGTH })
  if (password.length > PASSWORD_MAX_LENGTH) return t('validation.atMost', { count: PASSWORD_MAX_LENGTH })
  return undefined
}

export function validateFullName(name: string): string | undefined {
  const value = name.trim()
  if (!value) return t('validation.nameRequired')
  if (value.length > NAME_MAX_LENGTH) return t('validation.atMost', { count: NAME_MAX_LENGTH })
  return undefined
}

export function validateSignup(input: { email: string; password: string; fullName: string }) {
  const errors: FieldErrors<'email' | 'password' | 'fullName'> = {
    email: validateEmail(input.email),
    password: validateNewPassword(input.password),
    fullName: validateFullName(input.fullName),
  }
  return dropEmpty(errors)
}

export function validateLogin(input: { email: string; password: string }) {
  return dropEmpty<'email' | 'password'>({
    email: validateEmail(input.email),
    password: input.password ? undefined : t('validation.passwordRequired'),
  })
}

export function validatePasswordChange(input: { current: string; next: string; confirm: string }) {
  return dropEmpty<'current' | 'next' | 'confirm'>({
    current: input.current ? undefined : t('validation.currentRequired'),
    next:
      validateNewPassword(input.next) ??
      (input.next === input.current ? t('validation.passwordSame') : undefined),
    confirm: input.confirm === input.next ? undefined : t('validation.passwordMismatch'),
  })
}

function dropEmpty<K extends string>(errors: FieldErrors<K>): FieldErrors<K> {
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message)) as FieldErrors<K>
}
