import { Hono } from 'hono'
import { requireAuth } from '../middleware/auth'
import { getDb } from '../lib/db'
import { generateId } from '../lib/id'
import { sanitizeUrl, sanitizeText, sanitizeMetaPixelId, sanitizeGaId, sanitizeUsername } from '../lib/sanitize'
import { invalidateProfile } from '../lib/cache'

type Env = { Variables: { userId: string; userEmail: string; userName: string } }

const dashboard = new Hono<Env>()

dashboard.use('*', requireAuth)

// ── GET /dashboard ─────────────────────────────────────────
dashboard.get('/', async (c) => {
  const userId = c.get('userId')
  const env = c.env as Bindings
  const db = getDb(env)
  const [profileRes, linksRes, statsRes] = await Promise.all([
    db.execute({ sql: 'SELECT * FROM profiles WHERE user_id = ?', args: [userId] }),
    db.execute({ sql: 'SELECT * FROM links WHERE user_id = ? ORDER BY sort_order ASC', args: [userId] }),
    db.execute({
      sql: `SELECT l.id, l.title, COUNT(cl.id) as click_count
            FROM links l LEFT JOIN clicks cl ON cl.link_id = l.id
            WHERE l.user_id = ?
            GROUP BY l.id ORDER BY click_count DESC LIMIT 5`,
      args: [userId],
    }),
  ])

  const profile = profileRes.rows[0]
  const links = linksRes.rows
  const topLinks = statsRes.rows

  // Total clicks
  const totalClicksRes = await db.execute({
    sql: 'SELECT COUNT(*) as total FROM clicks WHERE user_id = ?',
    args: [userId],
  })
  const totalClicks = Number(totalClicksRes.rows[0]?.total ?? 0)

  return c.html(dashboardPage({
    profile,
    links,
    topLinks,
    totalClicks,
    userName: c.get('userName'),
    userEmail: c.get('userEmail'),
  }))
})

// ── POST /dashboard/profile ────────────────────────────────
dashboard.post('/profile', async (c) => {
  const userId = c.get('userId')
  const env = c.env as Bindings
  const db = getDb(env)
  const body = await c.req.parseBody()
  const displayName = sanitizeText(String(body.display_name ?? ''), 100)
  const bio = sanitizeText(String(body.bio ?? ''), 300)
  const metaPixelId = sanitizeMetaPixelId(String(body.meta_pixel_id ?? ''))
  const gaId = sanitizeGaId(String(body.ga_id ?? ''))
  const seoTitle = sanitizeText(String(body.seo_title ?? ''), 70)
  const seoDescription = sanitizeText(String(body.seo_description ?? ''), 160)
  const theme = ['default', 'dark', 'minimal', 'warm'].includes(String(body.theme))
    ? String(body.theme) : 'default'

  // Get current username to invalidate cache
  const profileRes = await db.execute({ sql: 'SELECT username FROM profiles WHERE user_id = ?', args: [userId] })
  const username = String(profileRes.rows[0]?.username ?? '')

  await db.execute({
    sql: `UPDATE profiles SET
            display_name = ?, bio = ?, meta_pixel_id = ?, ga_id = ?,
            seo_title = ?, seo_description = ?, theme = ?,
            updated_at = unixepoch()
          WHERE user_id = ?`,
    args: [displayName, bio, metaPixelId, gaId, seoTitle, seoDescription, theme, userId],
  })

  if (username) await invalidateProfile(username, env)
  return c.redirect('/dashboard?saved=1')
})

// ── POST /dashboard/links ──────────────────────────────────
dashboard.post('/links', async (c) => {
  const userId = c.get('userId')
  const env = c.env as Bindings
  const db = getDb(env)
  const body = await c.req.parseBody()

  const url = sanitizeUrl(String(body.url ?? ''))
  const title = sanitizeText(String(body.title ?? ''), 100)
  const icon = sanitizeText(String(body.icon ?? ''), 50)

  if (!url || !title) return c.redirect('/dashboard?error=invalid_link')

  // Next sort order
  const orderRes = await db.execute({
    sql: 'SELECT MAX(sort_order) as max_order FROM links WHERE user_id = ?',
    args: [userId],
  })
  const nextOrder = Number(orderRes.rows[0]?.max_order ?? -1) + 1

  const id = generateId()
  await db.execute({
    sql: 'INSERT INTO links (id, user_id, url, title, icon, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
    args: [id, userId, url, title, icon, nextOrder],
  })

  // Invalidate cache
  const profileRes = await db.execute({ sql: 'SELECT username FROM profiles WHERE user_id = ?', args: [userId] })
  const username = String(profileRes.rows[0]?.username ?? '')
  if (username) await invalidateProfile(username, env)

  return c.redirect('/dashboard?saved=1')
})

// ── POST /dashboard/links/:id/update ─────────────────────
dashboard.post('/links/:id/update', async (c) => {
  const userId = c.get('userId')
  const linkId = c.req.param('id')
  const env = c.env as Bindings
  const db = getDb(env)
  const body = await c.req.parseBody()

  const url = sanitizeUrl(String(body.url ?? ''))
  const title = sanitizeText(String(body.title ?? ''), 100)
  const icon = sanitizeText(String(body.icon ?? ''), 50)
  const isActive = body.is_active === 'on' ? 1 : 0

  await db.execute({
    sql: `UPDATE links SET url = ?, title = ?, icon = ?, is_active = ?, updated_at = unixepoch()
          WHERE id = ? AND user_id = ?`,
    args: [url, title, icon, isActive, linkId, userId],
  })

  const profileRes = await db.execute({ sql: 'SELECT username FROM profiles WHERE user_id = ?', args: [userId] })
  const username = String(profileRes.rows[0]?.username ?? '')
  if (username) await invalidateProfile(username, env)

  return c.redirect('/dashboard?saved=1')
})

// ── POST /dashboard/links/:id/delete ─────────────────────
dashboard.post('/links/:id/delete', async (c) => {
  const userId = c.get('userId')
  const linkId = c.req.param('id')
  const env = c.env as Bindings
  const db = getDb(env)
  await db.execute({ sql: 'DELETE FROM links WHERE id = ? AND user_id = ?', args: [linkId, userId] })

  const profileRes = await db.execute({ sql: 'SELECT username FROM profiles WHERE user_id = ?', args: [userId] })
  const username = String(profileRes.rows[0]?.username ?? '')
  if (username) await invalidateProfile(username, env)

  return c.redirect('/dashboard?saved=1')
})

// ── POST /dashboard/links/reorder ─────────────────────────
dashboard.post('/links/reorder', async (c) => {
  const userId = c.get('userId')
  const env = c.env as Bindings
  const db = getDb(env)
  const { order } = await c.req.json<{ order: string[] }>()

  for (let i = 0; i < order.length; i++) {
    await db.execute({
      sql: 'UPDATE links SET sort_order = ? WHERE id = ? AND user_id = ?',
      args: [i, order[i], userId],
    })
  }

  const profileRes = await db.execute({ sql: 'SELECT username FROM profiles WHERE user_id = ?', args: [userId] })
  const username = String(profileRes.rows[0]?.username ?? '')
  if (username) await invalidateProfile(username, env)

  return c.json({ ok: true })
})

// ── HTML ───────────────────────────────────────────────────
function dashboardPage({ profile, links, topLinks, totalClicks, userName, userEmail }: any) {
  const p = profile ?? {}
  const saved = false // handled client-side via URL param
  const username = p.username ?? ''
  const metaPixelId = p.meta_pixel_id ?? ''
  const gaId = p.ga_id ?? ''

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Dashboard — Project Speed</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/static/style.css">
</head>
<body class="dashboard-body">

<!-- Sidebar -->
<nav class="sidebar" id="sidebar">
  <div class="sidebar-logo">
    <svg width="32" height="32" viewBox="0 0 40 40" fill="none">
      <circle cx="20" cy="20" r="20" fill="#6366f1"/>
      <path d="M12 22l6-10 4 6 3-4 5 8H12z" fill="white"/>
    </svg>
    <span>Project Speed</span>
  </div>
  <div class="sidebar-user">
    <div class="avatar-sm">${(userName || 'U')[0].toUpperCase()}</div>
    <div>
      <div class="sidebar-user-name">${escHtml(userName)}</div>
      <div class="sidebar-user-email">${escHtml(userEmail)}</div>
    </div>
  </div>
  <ul class="sidebar-nav">
    <li><a href="#section-overview" class="nav-link active" onclick="showSection('overview')">📊 Overview</a></li>
    <li><a href="#section-links" class="nav-link" onclick="showSection('links')">🔗 Kelola Link</a></li>
    <li><a href="#section-profile" class="nav-link" onclick="showSection('profile')">👤 Profil & Tampilan</a></li>
    <li><a href="#section-pixels" class="nav-link" onclick="showSection('pixels')">📈 Marketing Pixels</a></li>
    <li><a href="#section-seo" class="nav-link" onclick="showSection('seo')">🔍 SEO & JSON-LD</a></li>
  </ul>
  <div class="sidebar-footer">
    ${username ? `<a href="/${username}" target="_blank" class="btn btn-outline btn-sm btn-block">👁 Lihat Halaman Publik</a>` : ''}
    <form method="POST" action="/logout" style="margin-top:8px">
      <button type="submit" class="btn btn-ghost btn-sm btn-block">Keluar</button>
    </form>
  </div>
</nav>

<!-- Main Content -->
<main class="dashboard-main">
  <div class="dashboard-header">
    <button class="sidebar-toggle" onclick="document.getElementById('sidebar').classList.toggle('open')">☰</button>
    <h1 id="page-title">Overview</h1>
    ${p.username ? `<a href="/${username}" target="_blank" class="btn btn-outline btn-sm">speed.link/${username} ↗</a>` : ''}
  </div>

  <!-- Toast -->
  <div id="toast" class="toast hidden"></div>

  <!-- ─── OVERVIEW ─────────────────────────────────────── -->
  <section id="section-overview" class="section active">
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon">🖱️</div>
        <div class="stat-value">${totalClicks.toLocaleString()}</div>
        <div class="stat-label">Total Klik</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon">🔗</div>
        <div class="stat-value">${links.length}</div>
        <div class="stat-label">Total Link</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon">${metaPixelId ? '✅' : '❌'}</div>
        <div class="stat-value" style="font-size:1rem">${metaPixelId ? 'Aktif' : 'Belum diset'}</div>
        <div class="stat-label">Meta Pixel</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon">${gaId ? '✅' : '❌'}</div>
        <div class="stat-value" style="font-size:1rem">${gaId ? 'Aktif' : 'Belum diset'}</div>
        <div class="stat-label">Google Analytics</div>
      </div>
    </div>

    <div class="card mt-6">
      <div class="card-header">
        <h3>Top 5 Link</h3>
      </div>
      <div class="card-body">
        ${topLinks.length === 0 ? '<p class="text-muted">Belum ada data klik.</p>' : `
        <table class="table">
          <thead><tr><th>Judul</th><th class="text-right">Klik</th></tr></thead>
          <tbody>
            ${topLinks.map((l: any) => `
            <tr>
              <td>${escHtml(String(l.title))}</td>
              <td class="text-right"><span class="badge">${l.click_count}</span></td>
            </tr>`).join('')}
          </tbody>
        </table>`}
      </div>
    </div>
  </section>

  <!-- ─── LINKS ─────────────────────────────────────────── -->
  <section id="section-links" class="section hidden">
    <div class="card">
      <div class="card-header">
        <h3>Tambah Link Baru</h3>
      </div>
      <div class="card-body">
        <form method="POST" action="/dashboard/links" class="form-inline">
          <div class="form-row">
            <div class="form-group flex-2">
              <label>URL</label>
              <input type="url" name="url" placeholder="https://example.com" required>
            </div>
            <div class="form-group flex-2">
              <label>Judul</label>
              <input type="text" name="title" placeholder="Nama link" required maxlength="100">
            </div>
            <div class="form-group flex-1">
              <label>Ikon (emoji)</label>
              <input type="text" name="icon" placeholder="🔗" maxlength="4">
            </div>
          </div>
          <button type="submit" class="btn btn-primary">+ Tambah</button>
        </form>
      </div>
    </div>

    <div class="card mt-4">
      <div class="card-header">
        <h3>Daftar Link</h3>
        <span class="text-muted text-sm">Drag untuk mengurutkan</span>
      </div>
      <div class="card-body">
        ${links.length === 0 ? '<p class="text-muted">Belum ada link. Tambahkan link pertama Anda di atas.</p>' : ''}
        <ul id="link-list" class="link-list">
          ${(links as any[]).map((link: any) => `
          <li class="link-item" data-id="${link.id}" draggable="true">
            <div class="link-drag-handle">⠿</div>
            <div class="link-info">
              <span class="link-icon">${escHtml(String(link.icon || '🔗'))}</span>
              <div>
                <div class="link-title">${escHtml(String(link.title))}</div>
                <div class="link-url text-muted">${escHtml(String(link.url))}</div>
              </div>
            </div>
            <div class="link-actions">
              <span class="badge ${link.is_active ? 'badge-green' : 'badge-gray'}">${link.is_active ? 'Aktif' : 'Nonaktif'}</span>
              <button class="btn btn-ghost btn-sm" onclick="editLink('${link.id}', '${escAttr(String(link.url))}', '${escAttr(String(link.title))}', '${escAttr(String(link.icon || ''))}', ${link.is_active})">Edit</button>
              <form method="POST" action="/dashboard/links/${link.id}/delete" style="display:inline" onsubmit="return confirm('Hapus link ini?')">
                <button type="submit" class="btn btn-danger-ghost btn-sm">Hapus</button>
              </form>
            </div>
          </li>`).join('')}
        </ul>
      </div>
    </div>
  </section>

  <!-- ─── PROFILE ───────────────────────────────────────── -->
  <section id="section-profile" class="section hidden">
    <div class="card">
      <div class="card-header"><h3>Profil Publik</h3></div>
      <div class="card-body">
        <form method="POST" action="/dashboard/profile">
          <div class="form-group">
            <label>Nama Tampilan</label>
            <input type="text" name="display_name" value="${escHtml(String(p.display_name ?? ''))}" maxlength="100" placeholder="Nama yang ditampilkan di halaman publik">
          </div>
          <div class="form-group">
            <label>Bio</label>
            <textarea name="bio" maxlength="300" rows="3" placeholder="Ceritakan sedikit tentang Anda...">${escHtml(String(p.bio ?? ''))}</textarea>
            <small class="text-muted">Max 300 karakter</small>
          </div>
          <div class="form-group">
            <label>Tema Halaman</label>
            <select name="theme">
              <option value="default" ${p.theme === 'default' ? 'selected' : ''}>Default (Indigo)</option>
              <option value="dark" ${p.theme === 'dark' ? 'selected' : ''}>Dark Mode</option>
              <option value="minimal" ${p.theme === 'minimal' ? 'selected' : ''}>Minimal (Putih)</option>
              <option value="warm" ${p.theme === 'warm' ? 'selected' : ''}>Warm (Orange)</option>
            </select>
          </div>
          <button type="submit" class="btn btn-primary">Simpan Profil</button>
        </form>
      </div>
    </div>
  </section>

  <!-- ─── PIXELS ────────────────────────────────────────── -->
  <section id="section-pixels" class="section hidden">
    <div class="card">
      <div class="card-header">
        <h3>Custom Tracking Pixels</h3>
        <span class="badge badge-purple">USP Pro</span>
      </div>
      <div class="card-body">
        <div class="alert alert-info">
          <strong>🛡️ Keamanan:</strong> Semua ID Pixel divalidasi ketat di server sebelum disuntikkan ke halaman publik Anda. Format yang tidak valid akan otomatis ditolak untuk mencegah XSS.
        </div>
        <form method="POST" action="/dashboard/profile">
          <input type="hidden" name="display_name" value="${escHtml(String(p.display_name ?? ''))}">
          <input type="hidden" name="bio" value="${escHtml(String(p.bio ?? ''))}">
          <input type="hidden" name="theme" value="${escHtml(String(p.theme ?? 'default'))}">
          <input type="hidden" name="seo_title" value="${escHtml(String(p.seo_title ?? ''))}">
          <input type="hidden" name="seo_description" value="${escHtml(String(p.seo_description ?? ''))}">

          <div class="form-group">
            <label>
              <img src="https://static.xx.fbcdn.net/rsrc.php/v3/yN/r/0WjGaHdDHXH.png" width="16" height="16" alt="Meta" style="vertical-align:middle;margin-right:6px">
              Meta Pixel ID
            </label>
            <input type="text" name="meta_pixel_id" value="${escHtml(String(p.meta_pixel_id ?? ''))}" 
              placeholder="Contoh: 1234567890" maxlength="20" pattern="[0-9]*"
              title="Hanya angka — ID numerik dari Meta Events Manager">
            <small class="text-muted">Hanya angka. Temukan di: Meta Business Suite → Events Manager → Pixels</small>
          </div>

          <div class="form-group">
            <label>
              <span style="color:#E37400;margin-right:6px">G</span>
              Google Analytics Measurement ID
            </label>
            <input type="text" name="ga_id" value="${escHtml(String(p.ga_id ?? ''))}"
              placeholder="Contoh: G-XXXXXXXXXX atau UA-XXXXXXX-X" maxlength="30">
            <small class="text-muted">Format: G-XXXXXXXX (GA4) atau UA-XXXXXXXX-X (Universal). Temukan di: Google Analytics → Admin → Property Settings</small>
          </div>

          <button type="submit" class="btn btn-primary">💾 Simpan Pixel Settings</button>
        </form>

        ${(metaPixelId || gaId) ? `
        <div class="alert alert-success mt-4">
          <strong>✅ Pixel Aktif</strong><br>
          ${metaPixelId ? `<div>Meta Pixel: <code>${escHtml(metaPixelId)}</code> — disuntikkan ke &lt;head&gt; halaman publik Anda</div>` : ''}
          ${gaId ? `<div>Google Analytics: <code>${escHtml(gaId)}</code> — disuntikkan ke &lt;head&gt; halaman publik Anda</div>` : ''}
        </div>` : ''}
      </div>
    </div>
  </section>

  <!-- ─── SEO ───────────────────────────────────────────── -->
  <section id="section-seo" class="section hidden">
    <div class="card">
      <div class="card-header"><h3>SEO & JSON-LD</h3></div>
      <div class="card-body">
        <div class="alert alert-info">
          Metadata SEO dan <strong>JSON-LD Schema.org</strong> (Person + ProfilePage) akan disuntikkan otomatis ke halaman publik Anda untuk meningkatkan visibilitas di mesin pencari.
        </div>
        <form method="POST" action="/dashboard/profile">
          <input type="hidden" name="display_name" value="${escHtml(String(p.display_name ?? ''))}">
          <input type="hidden" name="bio" value="${escHtml(String(p.bio ?? ''))}">
          <input type="hidden" name="theme" value="${escHtml(String(p.theme ?? 'default'))}">
          <input type="hidden" name="meta_pixel_id" value="${escHtml(String(p.meta_pixel_id ?? ''))}">
          <input type="hidden" name="ga_id" value="${escHtml(String(p.ga_id ?? ''))}">

          <div class="form-group">
            <label>SEO Title <span class="text-muted">(max 70 karakter)</span></label>
            <input type="text" name="seo_title" value="${escHtml(String(p.seo_title ?? ''))}"
              maxlength="70" placeholder="Nama Anda | Link-in-Bio">
            <small class="text-muted">Biarkan kosong untuk menggunakan display name secara otomatis</small>
          </div>
          <div class="form-group">
            <label>SEO Description <span class="text-muted">(max 160 karakter)</span></label>
            <textarea name="seo_description" maxlength="160" rows="3"
              placeholder="Deskripsi singkat yang akan muncul di hasil pencarian Google...">${escHtml(String(p.seo_description ?? ''))}</textarea>
          </div>
          <button type="submit" class="btn btn-primary">💾 Simpan SEO Settings</button>
        </form>

        <div class="card mt-4" style="background:var(--bg-code);border:1px solid var(--border)">
          <div class="card-header" style="padding:12px 16px;"><h4 style="font-size:0.8rem;font-weight:600;color:var(--text-muted);">PREVIEW JSON-LD (auto-generated)</h4></div>
          <div class="card-body" style="padding:16px;">
            <pre class="code-preview">${generateJsonLdPreview(p, username)}</pre>
          </div>
        </div>
      </div>
    </div>
  </section>
</main>

<!-- Edit Link Modal -->
<div id="edit-modal" class="modal hidden">
  <div class="modal-overlay" onclick="closeEditModal()"></div>
  <div class="modal-content">
    <div class="modal-header">
      <h3>Edit Link</h3>
      <button onclick="closeEditModal()" class="modal-close">✕</button>
    </div>
    <form id="edit-form" method="POST">
      <div class="form-group">
        <label>URL</label>
        <input type="url" id="edit-url" name="url" required>
      </div>
      <div class="form-group">
        <label>Judul</label>
        <input type="text" id="edit-title" name="title" required maxlength="100">
      </div>
      <div class="form-group">
        <label>Ikon (emoji)</label>
        <input type="text" id="edit-icon" name="icon" maxlength="4">
      </div>
      <div class="form-group">
        <label class="checkbox-label">
          <input type="checkbox" id="edit-active" name="is_active">
          <span>Link aktif (tampil di halaman publik)</span>
        </label>
      </div>
      <div class="modal-footer">
        <button type="button" onclick="closeEditModal()" class="btn btn-ghost">Batal</button>
        <button type="submit" class="btn btn-primary">Simpan</button>
      </div>
    </form>
  </div>
</div>

<script src="/static/dashboard.js"></script>
</body>
</html>`
}

function generateJsonLdPreview(profile: any, username: string): string {
  const baseUrl = process.env.BETTER_AUTH_URL ?? 'https://speed.link'
  const preview = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    'mainEntity': {
      '@type': 'Person',
      'name': profile.display_name || profile.username || username,
      'description': profile.bio || profile.seo_description || '',
      'url': `${baseUrl}/${username}`,
      'image': profile.avatar_url || '',
      'sameAs': [],
    },
  }
  return escHtml(JSON.stringify(preview, null, 2))
}

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function escAttr(s: string): string {
  return s.replace(/'/g, "\\'").replace(/"/g, '&quot;').replace(/</g, '').replace(/>/g, '')
}

export default dashboard
