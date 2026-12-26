// Ana marka logosu (b-HR). Dosya public/brand altında; şeffaf arka plan, açık ve koyu temada çalışır.
export function BrandLogo({ height = 40, className }: { height?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brand/b-hr-logo.png?v=6" alt="b-HR" height={height} className={className} style={{ height, width: 'auto' }} />;
}
