import { Hono } from 'hono'
import { logger } from 'hono/logger'
import { cors } from 'hono/cors'
import { secureHeaders } from 'hono/secure-headers'
import { serveStatic } from 'hono/cloudflare-workers'

import authRoutes from './routes/auth'
import dashboardRoutes from './routes/dashboard'
import profileRoutes from './routes/profile'

const app = new Hono()

// ── Global Middleware ─────────────────────────────────────
app.use('*', logger())
app.use('*', secureHeaders())
app.use('/api/*', cors())

// ── Static Assets ─────────────────────────────────────────
app.use('/static/*', serveStatic({ root: './public' }))

// ── Landing Page ───────────────────────────────────────────
app.get('/', (c) => {
  return c.html(landingPage())
})

// ── Auth Routes (/login, /register, /logout, /api/auth/*) ─
app.route('/', authRoutes)

// ── Dashboard (/dashboard, /dashboard/*) ──────────────────
app.route('/dashboard', dashboardRoutes)

// ── Public Profile pages (/:username) — must be LAST ──────
// Skip system routes
app.use('/:username{[a-z0-9_-]+}', async (c, next) => {
  const username = c.req.param('username')
  const reserved = ['login', 'register', 'logout', 'dashboard', 'api', 'static', 'favicon.ico']
  if (reserved.includes(username)) return next()
  return next()
})
app.route('/', profileRoutes)

// ── 404 Fallback ───────────────────────────────────────────
app.notFound((c) => {
  return c.html(`<!DOCTYPE html>
<html lang="id"><head><meta charset="UTF-8"><title>404 — Project Speed</title>
<style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f5f3ff;color:#1e1b4b;text-align:center}a{color:#6366f1}</style>
</head><body><div><h1 style="font-size:5rem">404</h1><p>Halaman tidak ditemukan.</p><a href="/">← Beranda</a></div></body></html>`, 404)
})

// ── Error Handler ──────────────────────────────────────────
app.onError((err, c) => {
  console.error('App error:', err.message)
  const isDbError = err.message.includes('TURSO_DATABASE_URL') || err.message.includes('database')
  if (isDbError) {
    return c.html(`<!DOCTYPE html>
<html lang="id"><head><meta charset="UTF-8"><title>Konfigurasi Diperlukan</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Inter,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f5f3ff;padding:24px}
.card{background:#fff;border-radius:20px;padding:40px;max-width:520px;width:100%;box-shadow:0 10px 30px rgba(99,102,241,.15)}
h2{color:#1e1b4b;margin-bottom:12px;font-size:1.4rem}p{color:#6b7280;margin-bottom:16px;line-height:1.6}
.code{background:#f3f4f6;border-radius:8px;padding:16px;font-family:monospace;font-size:0.85rem;color:#374151;margin-bottom:16px;overflow-x:auto}
a{color:#6366f1;font-weight:600}ul{padding-left:20px;color:#6b7280;line-height:2}
.badge{display:inline-block;background:#e0e7ff;color:#4338ca;padding:4px 12px;border-radius:999px;font-size:0.8rem;font-weight:600;margin-bottom:20px}</style>
</head><body><div class="card">
<span class="badge">⚙️ Setup Diperlukan</span>
<h2>Database Belum Dikonfigurasi</h2>
<p>Project Speed memerlukan koneksi <strong>Turso (libSQL)</strong> untuk berfungsi. Ikuti langkah berikut:</p>
<ul>
  <li>Buat akun di <a href="https://turso.tech" target="_blank">turso.tech</a></li>
  <li>Buat database: <code>turso db create project-speed</code></li>
  <li>Salin credentials ke file <code>.dev.vars</code></li>
  <li>Jalankan migrasi: <code>npm run db:migrate:local</code></li>
</ul>
<br>
<div class="code">TURSO_DATABASE_URL=libsql://your-db.turso.io<br>TURSO_AUTH_TOKEN=your-token<br>BETTER_AUTH_SECRET=min-32-chars</div>
<p><a href="/">← Kembali ke Beranda</a></p>
</div></body></html>`, 503)
  }
  return c.html(`<!DOCTYPE html>
<html lang="id"><head><meta charset="UTF-8"><title>Error</title>
<style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f5f3ff;color:#1e1b4b;text-align:center}a{color:#6366f1}</style>
</head><body><div><h1 style="font-size:3rem">⚠️</h1><h2>Terjadi Kesalahan</h2><p style="color:#6b7280;margin:12px 0">${err.message}</p><a href="/">← Beranda</a></div></body></html>`, 500)
})

function landingPage(): string {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Project Speed — Link-in-Bio Tercepat untuk Kreator</title>
  <meta name="description" content="Platform link-in-bio berperforma tinggi dengan Edge-native architecture, custom tracking pixels, dan analitik profesional.">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/static/style.css">
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "name": "Project Speed",
    "description": "Platform link-in-bio berperforma tinggi dengan edge-native architecture",
    "url": "${process.env.BETTER_AUTH_URL ?? 'https://speed.link'}",
    "potentialAction": {
      "@type": "RegisterAction",
      "target": "${process.env.BETTER_AUTH_URL ?? 'https://speed.link'}/register"
    }
  }
  </script>
</head>
<body class="landing-body">
  <!-- Header -->
  <header class="landing-header">
    <div class="landing-nav">
      <div class="nav-logo">
        <svg width="32" height="32" viewBox="0 0 40 40" fill="none">
          <circle cx="20" cy="20" r="20" fill="#6366f1"/>
          <path d="M12 22l6-10 4 6 3-4 5 8H12z" fill="white"/>
        </svg>
        <span>Project Speed</span>
      </div>
      <div class="nav-actions">
        <a href="/login" class="btn btn-ghost">Masuk</a>
        <a href="/register" class="btn btn-primary">Daftar Gratis</a>
      </div>
    </div>
  </header>

  <!-- Hero -->
  <section class="hero">
    <div class="hero-badge">⚡ Edge-Native · TTFB &lt; 100ms</div>
    <h1 class="hero-title">
      Link-in-Bio Paling<br>
      <span class="gradient-text">Cepat & Profesional</span>
    </h1>
    <p class="hero-subtitle">
      Satu link untuk semua tautan Anda. Dengan <strong>Custom Tracking Pixels</strong>, 
      analitik real-time, dan arsitektur Edge — lebih cepat dari kompetitor.
    </p>
    <div class="hero-actions">
      <a href="/register" class="btn btn-primary btn-lg">Mulai Gratis →</a>
      <a href="/demo" class="btn btn-outline btn-lg">Lihat Demo</a>
    </div>
  </section>

  <!-- Features -->
  <section class="features">
    <div class="features-grid">
      <article class="feature-card">
        <div class="feature-icon">⚡</div>
        <h3>Raw Speed</h3>
        <p>TTFB &lt; 100ms via Edge-caching dengan Upstash Redis. Halaman Anda dimuat instan di seluruh dunia.</p>
      </article>
      <article class="feature-card feature-highlight">
        <div class="feature-badge">USP Utama</div>
        <div class="feature-icon">📊</div>
        <h3>Custom Tracking Pixels</h3>
        <p>Injeksi <strong>Meta Pixel</strong> dan <strong>Google Analytics</strong> ke halaman Anda via SSR — akurasi data lebih tinggi dibanding kompetitor.</p>
      </article>
      <article class="feature-card">
        <div class="feature-icon">🔗</div>
        <h3>Link Management</h3>
        <p>CRUD tautan dengan drag-and-drop ordering. Aktifkan/nonaktifkan link kapan saja.</p>
      </article>
      <article class="feature-card">
        <div class="feature-icon">🔍</div>
        <h3>SEO + JSON-LD</h3>
        <p>Schema.org Person + ProfilePage diinjeksi otomatis. Open Graph dan Twitter Card untuk sharing sempurna.</p>
      </article>
      <article class="feature-card">
        <div class="feature-icon">📈</div>
        <h3>Analitik Real-time</h3>
        <p>Pelacakan klik asinkron (non-blocking). Dashboard statistik performa setiap tautan Anda.</p>
      </article>
      <article class="feature-card">
        <div class="feature-icon">🛡️</div>
        <h3>Keamanan Tinggi</h3>
        <p>Input sanitization ketat, isolasi data antar-user, hash IP untuk privasi pengunjung.</p>
      </article>
    </div>
  </section>

  <!-- CTA -->
  <section class="cta-section">
    <h2>Siap memulai?</h2>
    <p>Buat profil link-in-bio profesional Anda dalam 2 menit.</p>
    <a href="/register" class="btn btn-primary btn-lg">Buat Profil Gratis →</a>
  </section>

  <footer class="landing-footer">
    <p>© 2025 Project Speed · Dibuat dengan ⚡ Hono + Turso + Upstash</p>
  </footer>
</body>
</html>`
}

export default app
