import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { ArchitectureSection } from './components/ArchitectureSection'
import { ContactSection } from './components/ContactSection'
import { DemoCtaSection } from './components/DemoCtaSection'
import { FaqSection } from './components/FaqSection'
import { FeaturesSection } from './components/FeaturesSection'
import { HeroSection } from './components/HeroSection'
import { LandingFooter } from './components/LandingFooter'
import { LandingNavbar } from './components/LandingNavbar'
import { LifecycleSection } from './components/LifecycleSection'
import { RolesSection } from './components/RolesSection'

/** public landing page: composes section components; all copy lives in the `landing` namespace */
export function LandingPage() {
  const { t } = useTranslation('landing')

  useEffect(() => {
    document.title = t('meta.title')
  }, [t])

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <LandingNavbar />
      <main>
        <HeroSection />
        <FeaturesSection />
        <LifecycleSection />
        <RolesSection />
        <ArchitectureSection />
        <FaqSection />
        <DemoCtaSection />
        <ContactSection />
      </main>
      <LandingFooter />
    </div>
  )
}
