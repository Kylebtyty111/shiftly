export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <img
      className={`brand-logo ${className}`}
      src={`${import.meta.env.BASE_URL}branding/shiftly-logo.png`}
      alt="Логотип Shiftly"
      width="56"
      height="56"
    />
  )
}
