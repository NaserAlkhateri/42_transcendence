import { LegalPage } from './LegalPage'
import { PRIVACY_POLICY } from './privacy'
import { TERMS_OF_SERVICE } from './terms'

export function PrivacyPolicyPage() {
  return <LegalPage document={PRIVACY_POLICY} otherPage={{ to: '/terms', label: 'legal.readTerms' }} />
}

export function TermsOfServicePage() {
  return <LegalPage document={TERMS_OF_SERVICE} otherPage={{ to: '/privacy', label: 'legal.readPrivacy' }} />
}
