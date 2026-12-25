'use client';

import { useEffect, useRef, useState } from 'react';
import type ApexCharts from 'apexcharts';
import type { ApexOptions } from 'apexcharts';

type ApexChartProps = {
  // Seçenekler üretilirken tema renklerini kullanabilmek için bir fonksiyon alır.
  build: (dark: boolean) => ApexOptions;
  height?: number;
  label: string;
};

// ApexCharts'ı tarayıcıda yükler (SSR dışı) ve tema değişince yeniden çizer.
export function ApexChart({ build, height = 280, label }: ApexChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const sync = () => setDark(document.documentElement.getAttribute('data-bs-theme') === 'dark');
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-bs-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let chart: ApexCharts | undefined;
    let cancelled = false;
    (async () => {
      const { default: ApexCharts } = await import('apexcharts');
      if (cancelled || !ref.current) return;
      const options = build(dark);
      chart = new ApexCharts(ref.current, { ...options, chart: { ...options.chart, height, toolbar: { show: false }, fontFamily: 'inherit' } });
      await chart.render();
    })();
    return () => {
      cancelled = true;
      chart?.destroy();
    };
  }, [build, dark, height]);

  return <div ref={ref} role="img" aria-label={label} />;
}
