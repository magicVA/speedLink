# Project Speed ⚡

> Platform link-in-bio berperforma tinggi dengan arsitektur Edge-native — TTFB < 100ms.

---

## ✅ Fitur yang Sudah Diimplementasi

| Kategori | Fitur |
|---|---|
| **Auth** | Registrasi & Login Email (Better Auth), Session di Turso |
| **Auth** | Google OAuth (opsional, toggle via env vars) |
| **Profil** | Custom handle `/{username}` — URL unik per kreator |
| **Profil** | Bio, Display Name, Avatar, Tema halaman (4 tema) |
| **Links** | CRUD tautan — Tambah, Edit, Hapus, Toggle aktif |
| **Links** | Drag-and-drop reorder (JavaScript Drag API) |
| **Pixels 🎯** | SSR Injection Meta Pixel (Facebook) — disuntikkan di `<head>` |
| **Pixels 🎯** | SSR Injection Google Analytics (GA4 + Universal) — `<head>` |
| **Pixels 🎯** | Validasi + sanitasi ketat server-side (anti-XSS) |
| **SEO** | JSON-LD `ProfilePage + Person` (Schema.org) — auto-generated |
| **SEO** | Open Graph tags (og:title, og:image, og:description) |
| **SEO** | Twitter Card meta tags |
| **SEO** | Canonical URL, custom SEO title & description |
| **Analytics** | Async click tracking (`/api/track`) — non-blocking |
| **Analytics** | Dashboard statistik: total klik, top 5 link |
| **Analytics** | IP hashing SHA-256 (privacy-safe) |
| **Caching** | Upstash Redis Cache-Aside (TTL 1 jam) — graceful fallback |
| **Keamanan** | Input sanitization semua field |
| **Keamanan** | Row-Level Querying (setiap query with `user_id`) |
| **Keamanan** | `secureHeaders()` middleware |

---

## 🗂️ Struktur Entry URIs

| Path | Method | Deskripsi |
|---|---|---|
| `/` | GET | Landing page |
| `/register` | GET/POST | Form registrasi |
| `/login` | GET | Form login |
| `/api/auth/*` | ALL | Better Auth handler |
| `/logout` | POST | Logout |
| `/dashboard` | GET | Dashboard overview |
| `/dashboard/profile` | POST | Update profil + pixel + SEO |
| `/dashboard/links` | POST | Tambah link baru |
| `/dashboard/links/:id/update` | POST | Edit link |
| `/dashboard/links/:id/delete` | POST | Hapus link |
| `/dashboard/links/reorder` | POST | Reorder drag-drop (JSON) |
| `/:username` | GET | Halaman profil publik (SSR + cache) |
| `/api/track` | POST | Async click tracking |
| `/static/*` | GET | Static assets (CSS, JS) |

---

## 🗃️ Skema Data (Turso libSQL)

### Tabel `user` — Better Auth native
| Kolom | Tipe | Keterangan |
|---|---|---|
| id | TEXT PK | ID unik |
| email | TEXT UNIQUE | Email akun |
| name | TEXT | Nama user |
| email_verified | INTEGER | Status verifikasi |

### Tabel `profiles`
| Kolom | Tipe | Keterangan |
|---|---|---|
| username | TEXT UNIQUE | Handle publik (URL) |
| display_name | TEXT | Nama tampilan |
| bio | TEXT | Deskripsi singkat |
| avatar_url | TEXT | URL foto profil (UploadThing) |
| meta_pixel_id | TEXT | ID Meta Pixel (sanitised) |
| ga_id | TEXT | ID Google Analytics (sanitised) |
| theme | TEXT | Tema halaman (default/dark/minimal/warm) |
| seo_title | TEXT | SEO title custom |
| seo_description | TEXT | SEO description custom |

### Tabel `links`
| Kolom | Tipe | Keterangan |
|---|---|---|
| url | TEXT | URL tujuan |
| title | TEXT | Label link |
| icon | TEXT | Emoji ikon |
| sort_order | INTEGER | Urutan tampil |
| is_active | INTEGER | Toggle tampil/sembunyi |

### Tabel `clicks`
| Kolom | Tipe | Keterangan |
|---|---|---|
| link_id | TEXT FK | Link yang diklik |
| user_id | TEXT | Pemilik link |
| timestamp | INTEGER | Unix timestamp |
| visitor_ip_hash | TEXT | SHA-256 hash IP (16 char) |
| referer | TEXT | Referer URL |

---

## 🚀 Cara Setup

### 1. Buat Turso Database
```bash
turso db create project-speed
turso db show project-speed --url  # copy URL
turso db tokens create project-speed  # copy token
```

### 2. Isi `.dev.vars`
```bash
TURSO_DATABASE_URL=libsql://project-speed-xxx.turso.io
TURSO_AUTH_TOKEN=your-token
BETTER_AUTH_SECRET=your-32-char-random-secret
BETTER_AUTH_URL=http://localhost:3000

# Opsional
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
```

### 3. Jalankan Migrasi
```bash
npx wrangler d1 migrations apply project-speed-production --local
# atau untuk Turso:
# Script migrasi ada di: migrations/0001_initial_schema.sql
```

### 4. Jalankan Dev Server
```bash
npm run build
pm2 start ecosystem.config.cjs
```

---

## 🏗️ Stack Teknologi

| Teknologi | Versi | Peran |
|---|---|---|
| **Hono** | v4 | Web framework (SSR + API routes) |
| **Better Auth** | v1.2 | Authentication |
| **Turso (libSQL)** | v0.14 | Database utama |
| **Upstash Redis** | v1.34 | Edge caching (Cache-Aside) |
| **Vite** | v6 | Build tool |
| **Wrangler** | v4 | Cloudflare Pages CLI |
| **Zod** | v3 | Schema validation |

---

## 🚧 Fitur Belum Diimplementasi

- [ ] **UploadThing** — Avatar upload (perlu API key)
- [ ] **Email verification** — Kirim email konfirmasi
- [ ] **Link click chart** — Grafik klik per hari/minggu
- [ ] **Custom domain** — Map domain sendiri ke profil
- [ ] **QR Code** — Generate QR untuk profil
- [ ] **Analytics per link** — Breakdown klik per link dengan timeline
- [ ] **Theme preview** — Preview live sebelum simpan

---

## 📋 Rekomendasi Next Steps

1. **Connect Turso** — Isi `.dev.vars` dengan credentials nyata
2. **Deploy ke Cloudflare Pages** — `npm run deploy`
3. **Setup Google OAuth** — Tambah Client ID di Google Console
4. **Setup Upstash Redis** — Aktifkan caching di console.upstash.com
5. **Tambah UploadThing** — Untuk fitur avatar upload
6. **Custom domain** — Pointing domain ke Cloudflare Pages

---

## 🔒 Keamanan

- Semua input di-sanitize server-side sebelum masuk DB
- `meta_pixel_id` — hanya digit numerik (regex: `/^\d{1,20}$/`)
- `ga_id` — strict format: `G-XXXXX` atau `UA-XXXXX-X`
- Setiap query DB menggunakan `user_id` filter (Row-Level Security)
- IP pengunjung di-hash SHA-256 (tidak pernah disimpan plain)
- `secureHeaders()` middleware aktif untuk semua routes

---

**Platform:** Cloudflare Pages + Hono + Turso | **Status:** 🔄 Development (DB credentials needed)
