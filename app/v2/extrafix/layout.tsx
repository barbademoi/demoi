import CascaApp from '../tarefix/CascaApp'

/** EXTRAFIX dentro do BarberMeta 2.0 (/v2/extrafix/*). */
export default function LayoutExtrafixV2({ children }: { children: React.ReactNode }) {
  return <CascaApp app="extrafix">{children}</CascaApp>
}
