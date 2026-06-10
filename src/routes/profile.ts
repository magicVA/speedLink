import { Hono } from 'hono'
import { getDb } from '../lib/db'
import { getCachedProfile, setCachedProfile } from '../lib/cache'
import { generateId, hashIp } from '../lib/id'

const profile = new Hono()

// ── GET /:username — Public profile page ──────────────────
profile.get('/:username', async (c) => {
  const username = c.req.param('username').toLowerCase()

  const env = c.env as Record<string, string | undefined>

  // 1. Check Redis cache first (Cache-Aside strategy)
  const cached = await getCachedProfile(username, env)
  if (cached) {
    return c.html(cached, 200, {
      'X-Cache': 'HIT',
      'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
    })
  }

  // 2. Query Turso
  const db = getDb(env)
  const profileRes = await db.execute({
    sql: 'SELECT * FROM profiles WHERE username = ?',
    args: [username],
  })

  if (profileRes.rows.length === 0) {
    return c.html(notFoundPage(username), 404)
  }

  const p = profileRes.rows[0]

  // Fetch active links
  const linksRes = await db.execute({
    sql: 'SELECT * FROM links WHERE user_id = ? AND is_active = 1 ORDER BY sort_order ASC',
    args: [p.user_id],
  })
  const links = linksRes.rows

  // 3. Render HTML with SSR pixel injection
  const html = renderProfilePage(p, links, env)

  // 4. Store in Redis cache
  await setCachedProfile(username, html, env)

  return c.html(html, 200, {
    'X-Cache': 'MISS',
    'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
  })
})

// ── POST /api/track — Async click tracking ─────────────
profile.post('/api/track', async (c) => {
  try {
    const { linkId, userId } = await c.req.json<{ linkId: string; userId: string }>()
    if (!linkId || !userId) return c.json({ ok: false }, 400)

    const ip = c.req.header('cf-connecting-ip')
      ?? c.req.header('x-forwarded-for')?.split(',')[0].trim()
      ?? 'unknown'
    const ipHash = await hashIp(ip)
    const referer = c.req.header('referer') ?? ''
    const ua = c.req.header('user-agent') ?? ''
    const uaHint = ua.slice(0, 100)

    const env = c.env as Record<string, string | undefined>
    const db = getDb(env)
    const id = generateId()

    // Non-blocking — we return before DB write completes using waitUntil if available
    const writePromise = db.execute({
      sql: 'INSERT INTO clicks (id, link_id, user_id, visitor_ip_hash, referer, user_agent_hint) VALUES (?, ?, ?, ?, ?, ?)',
      args: [id, linkId, userId, ipHash, referer, uaHint],
    })

    // Cloudflare Workers waitUntil pattern
    if (c.executionCtx?.waitUntil) {
      c.executionCtx.waitUntil(writePromise)
    } else {
      await writePromise
    }

    return c.json({ ok: true })
  } catch (e) {
    console.error('Track error:', e)
    return c.json({ ok: false }, 500)
  }
})

// ── Profile page renderer ─────────────────────────────────
function renderProfilePage(p: any, links: any[], env?: Record<string, string | undefined>): string {
  const displayName = esc(String(p.display_name || p.username || ''))
  const username = esc(String(p.username || ''))
  const bio = esc(String(p.bio || ''))
  const avatarUrl = p.avatar_url ? esc(String(p.avatar_url)) : null
  const theme = String(p.theme || 'default')
  const metaPixelId = String(p.meta_pixel_id || '')
  const gaId = String(p.ga_id || '')
  const seoTitle = esc(String(p.seo_title || displayName || username))
  const seoDesc = esc(String(p.seo_description || bio || `Links de ${displayName}`))

  // Base URL
  const baseUrl = env?.BETTER_AUTH_URL ?? process.env.BETTER_AUTH_URL ?? 'https://speed.link'
  const pageUrl = `${baseUrl}/${username}`

  // ── JSON-LD (Schema.org: ProfilePage + Person) ─────────
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    'dateModified': new Date().toISOString(),
    'mainEntity': {
      '@type': 'Person',
      'name': displayName || username,
      'description': String(p.bio || ''),
      'url': pageUrl,
      'image': p.avatar_url ? String(p.avatar_url) : undefined,
      'identifier': username,
      'sameAs': links
        .filter((l: any) => String(l.url).match(/^https?:\/\//))
        .map((l: any) => String(l.url))
        .slice(0, 10),
    },
  }

  // ── SSR Meta Pixel injection (server-side, sanitised IDs) ──
  const metaPixelScript = metaPixelId ? `
  <!-- Meta Pixel -->
  <script>
  !function(f,b,e,v,n,t,s)
  {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};
  if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
  n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];
  s.parentNode.insertBefore(t,s)}(window, document,'script',
  'https://connect.facebook.net/en_US/fbevents.js');
  fbq('init', '${metaPixelId}');
  fbq('track', 'PageView');
  </script>
  <noscript><img height="1" width="1" style="display:none"
  src="https://www.facebook.com/tr?id=${metaPixelId}&ev=PageView&noscript=1"/></noscript>` : ''

  // ── SSR Google Analytics injection ─────────────────────
  const gaScript = gaId ? `
  <!-- Google Analytics -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=${gaId}"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', '${gaId}', { 'anonymize_ip': true });
  </script>` : ''

  // ── Theme CSS vars ──────────────────────────────────────
  const themes: Record<string, string> = {
    default: `--bg:#f5f3ff;--card:#fff;--accent:#6366f1;--text:#1e1b4b;--subtext:#6b7280;--link-bg:#fff;--link-border:#e0e7ff;--link-hover:#6366f1;--link-text:#1e1b4b`,
    dark: `--bg:#0f172a;--card:#1e293b;--accent:#818cf8;--text:#f1f5f9;--subtext:#94a3b8;--link-bg:#1e293b;--link-border:#334155;--link-hover:#818cf8;--link-text:#f1f5f9`,
    minimal: `--bg:#ffffff;--card:#f9fafb;--accent:#111827;--text:#111827;--subtext:#6b7280;--link-bg:#f3f4f6;--link-border:#e5e7eb;--link-hover:#111827;--link-text:#111827`,
    warm: `--bg:#fff7ed;--card:#fff;--accent:#ea580c;--text:#431407;--subtext:#92400e;--link-bg:#fff;--link-border:#fed7aa;--link-hover:#ea580c;--link-text:#431407`,
  }
  const themeVars = themes[theme] ?? themes.default

  return `<!DOCTYPE html>
<html lang="id" prefix="og: https://ogp.me/ns#">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${seoTitle}</title>
  <meta name="description" content="${seoDesc}">
  <meta name="robots" content="index, follow">
  <link rel="canonical" href="${pageUrl}">

  <!-- Open Graph -->
  <meta property="og:type" content="profile">
  <meta property="og:title" content="${seoTitle}">
  <meta property="og:description" content="${seoDesc}">
  <meta property="og:url" content="${pageUrl}">
  ${avatarUrl ? `<meta property="og:image" content="${avatarUrl}">` : ''}
  <meta property="og:site_name" content="Project Speed">
  <meta property="profile:username" content="${username}">

  <!-- Twitter Card -->
  <meta name="twitter:card" content="${avatarUrl ? 'summary_large_image' : 'summary'}">
  <meta name="twitter:title" content="${seoTitle}">
  <meta name="twitter:description" content="${seoDesc}">
  ${avatarUrl ? `<meta name="twitter:image" content="${avatarUrl}">` : ''}

  <!-- JSON-LD Structured Data -->
  <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>

  <!-- SSR Marketing Pixels (injected server-side for accuracy) -->
  ${metaPixelScript}
  ${gaScript}

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">

  <style>
    :root { ${themeVars} }
    *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Inter',sans-serif;background:var(--bg);color:var(--text);min-height:100vh;display:flex;align-items:flex-start;justify-content:center;padding:40px 16px}
    .profile{width:100%;max-width:480px;margin:0 auto}
    .profile-header{text-align:center;margin-bottom:32px}
    .avatar{width:90px;height:90px;border-radius:50%;margin:0 auto 16px;border:3px solid var(--accent);object-fit:cover;display:block}
    .avatar-placeholder{width:90px;height:90px;border-radius:50%;margin:0 auto 16px;background:var(--accent);display:flex;align-items:center;justify-content:center;font-size:36px;font-weight:700;color:#fff}
    h1.profile-name{font-size:1.5rem;font-weight:700;color:var(--text);margin-bottom:6px}
    .profile-bio{font-size:0.95rem;color:var(--subtext);line-height:1.5;max-width:360px;margin:0 auto}
    .links{display:flex;flex-direction:column;gap:12px}
    .link-item{display:flex;align-items:center;gap:12px;background:var(--link-bg);border:1.5px solid var(--link-border);border-radius:14px;padding:14px 20px;text-decoration:none;color:var(--link-text);font-weight:500;font-size:0.95rem;transition:all 0.18s ease;cursor:pointer}
    .link-item:hover{border-color:var(--link-hover);color:var(--link-hover);transform:translateY(-2px);box-shadow:0 4px 20px rgba(99,102,241,.12)}
    .link-icon{font-size:1.25rem;min-width:28px;text-align:center}
    .link-title{flex:1}
    .link-arrow{opacity:.4;font-size:0.85rem}
    .footer{text-align:center;margin-top:40px;font-size:0.78rem;color:var(--subtext)}
    .footer a{color:var(--accent);text-decoration:none}
    @media(prefers-color-scheme:dark){body{-webkit-font-smoothing:antialiased}}
  </style>
</head>
<body>
  <main class="profile" itemscope itemtype="https://schema.org/ProfilePage">
    <header class="profile-header">
      ${avatarUrl
        ? `<img src="${avatarUrl}" alt="${displayName}" class="avatar" loading="lazy" itemprop="image">`
        : `<div class="avatar-placeholder" aria-label="${displayName}">${(displayName || username || 'U')[0].toUpperCase()}</div>`
      }
      <h1 class="profile-name" itemprop="name">${displayName || '@' + username}</h1>
      ${bio ? `<p class="profile-bio" itemprop="description">${bio}</p>` : ''}
    </header>

    <nav class="links" aria-label="Links">
      ${links.map((link: any) => `
      <a class="link-item"
         href="${esc(String(link.url))}"
         data-link-id="${link.id}"
         data-user-id="${link.user_id}"
         onclick="trackClick(event, this)"
         rel="noopener noreferrer"
         itemprop="url">
        <span class="link-icon" aria-hidden="true">${esc(String(link.icon || '🔗'))}</span>
        <span class="link-title">${esc(String(link.title))}</span>
        <span class="link-arrow" aria-hidden="true">↗</span>
      </a>`).join('')}
    </nav>

    <footer class="footer">
      <p>Dibuat dengan <a href="/" rel="noopener">Project Speed</a> ⚡</p>
    </footer>
  </main>

  <script>
    function trackClick(e, el) {
      const linkId = el.dataset.linkId;
      const userId = el.dataset.userId;
      if (!linkId || !userId) return;
      // Non-blocking async tracking
      fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ linkId, userId }),
        keepalive: true, // works even if page unloads
      }).catch(() => {});
    }
  </script>
</body>
</html>`
}

function notFoundPage(username: string): string {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Profil tidak ditemukan — Project Speed</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f5f3ff;color:#1e1b4b;text-align:center}
    h1{font-size:4rem;margin-bottom:8px}
    p{color:#6b7280;margin-bottom:24px}
    a{background:#6366f1;color:#fff;padding:12px 28px;border-radius:10px;text-decoration:none;font-weight:600}
  </style>
</head>
<body>
  <div>
    <h1>🔍</h1>
    <h2>@${esc(username)} tidak ditemukan</h2>
    <p>Profil ini belum terdaftar di Project Speed.</p>
    <a href="/">Buat profil Anda</a>
  </div>
</body>
</html>`
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export default profile
