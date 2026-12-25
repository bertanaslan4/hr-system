# HR System (Saha İK)

Monorepo (npm workspaces).

```
apps/api              NestJS API (Drizzle ORM + PostgreSQL)
apps/web              Next.js web paneli (İK, yönetici, patron) — hr-temp teması (Bootstrap 5.3)
apps/mobile           Expo (React Native) çalışan uygulaması (iOS + Android)
packages/design-tokens  Saha Teal renk, yazı, boşluk token'ları (web + mobil ortak)
docker-compose.yml    Yerel PostgreSQL 16 (host portu 5433)
```

## Kurulum

```bash
npm install
npm run db:up        # yerel PostgreSQL (Docker gerekir, localhost:5433)
npm run db:migrate   # şema migrasyonlarını uygula (apps/api/drizzle)
npm run db:seed      # geliştirme verisi (şirket, izin türleri, 2 çalışan); tekrar çalıştırılabilir
npm run dev:api      # API: http://localhost:3000  (GET /health, GET /health/db)
npm run dev:web      # Web: http://localhost:3001
npm run dev:mobile   # Expo: QR kodu ile telefonda aç
```

## Notlar

- Web betiklerinde `--webpack` kullanılıyor: Turbopack, hoisted `@swc/helpers` çözümlemesinde hata verdiği için.
- Web teması: `apps/web/src/styles/theme.css` (hr-temp şablonunun styles.css dosyası). Font ve ikonlar `public/theme/fontawesome` ve Google Fonts üzerinden gelir.
- Veritabanı bağlantısı `DATABASE_URL` ile ayarlanır; verilmezse yerel geliştirme varsayılanı (`localhost:5433`) kullanılır.
- Şema değişince: `npm run db:generate -w apps/api` ile yeni migrasyon üret, sonra `npm run db:migrate`.
