// Shared test setup. Page tests render the whole app (lazy routes, auth probe, API stubs). Running ~20 files
// in parallel can push those first renders past Testing Library's default 1 s wait, so allow 5 s: a passing
// test still finishes as soon as the element appears.
import { configure } from '@testing-library/react'
import { beforeEach } from 'vitest'

import { applyDocumentLanguage, setCurrentLanguage } from './i18n/core'

configure({ asyncUtilTimeout: 5000 })

// Every test starts in English (HA-03): no saved language, no ?lang= left over, <html lang="en" dir="ltr">.
beforeEach(() => {
  try {
    if (typeof window !== 'undefined') window.localStorage?.clear()
  } catch {
    // storage unavailable in this environment
  }
  setCurrentLanguage('en')
  applyDocumentLanguage('en')
})
