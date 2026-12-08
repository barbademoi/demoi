import OnboardingProgress from './OnboardingProgress'
import { LogoBarberMeta } from '@/components/marca/BarberMeta'

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="flex justify-center">
            <LogoBarberMeta altura={38} />
          </h1>
          <p className="text-text-muted text-xs font-sans mt-1">Configuração inicial</p>
        </div>
        <OnboardingProgress />
        {children}
      </div>
    </main>
  )
}
