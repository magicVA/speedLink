import { Hono } from 'hono'
import { getAuth } from '../lib/auth'
import { getDb } from '../lib/db'
import { generateId } from '../lib/id'
import { sanitizeUsername } from '../lib/sanitize'

const auth = new Hono()

// Better Auth handler — catches /api/auth/*
auth.all('/api/auth/*', async (c) => {
  const env = c.env as Record<string, string | undefined>
  const a = getAuth(env)
  return a.handler(c.req.raw)
})

// ── Login page ────────────────────────────────────────────────
auth.get('/login', (c) => {
  const env = c.env as Record<string, string | undefined>
  const error = c.req.query('error')
  const googleEnabled = !!(env?.GOOGLE_CLIENT_ID && env?.GOOGLE_CLIENT_SECRET)
  return c.html(loginPage(error, googleEnabled))
})

// ── Register page ─────────────────────────────────────────────
auth.get('/register', (c) => {
  const error = c.req.query('error')
  return c.html(registerPage(error))
})

// ── Handle register form submission ──────────────────────────
auth.post('/register', async (c) => {
  const body = await c.req.parseBody()
  const name = String(body.name ?? '').trim()
  const email = String(body.email ?? '').trim().toLowerCase()
  const password = String(body.password ?? '')
  const username = sanitizeUsername(String(body.username ?? '').trim())

  if (!name || !email || !password || !username) {
    return c.redirect('/register?error=missing_fields')
  }
  if (password.length < 8) {
    return c.redirect('/register?error=password_too_short')
  }
  if (username.length < 3) {
    return c.redirect('/register?error=username_too_short')
  }

  try {
    const env = c.env as Record<string, string | undefined>
    const db = getDb(env)
    // Check username availability
    const existing = await db.execute({
      sql: 'SELECT id FROM profiles WHERE username = ?',
      args: [username],
    })
    if (existing.rows.length > 0) {
      return c.redirect('/register?error=username_taken')
    }

    // Register via Better Auth
    const a = getAuth(env)
    const result = await a.api.signUpEmail({
      body: { email, password, name },
    })

    if (!result?.user?.id) {
      return c.redirect('/register?error=email_taken')
    }

    // Create profile
    const profileId = generateId()
    await db.execute({
      sql: `INSERT INTO profiles (id, user_id, username, display_name)
            VALUES (?, ?, ?, ?)`,
      args: [profileId, result.user.id, username, name],
    })

    // Auto-login after register
    const signInResult = await a.api.signInEmail({
      body: { email, password },
    })

    // Forward the Set-Cookie header from Better Auth
    const setCookie = signInResult?.headers?.get?.('set-cookie') ??
      (signInResult as any)?.response?.headers?.get?.('set-cookie')
    if (setCookie) {
      c.header('set-cookie', setCookie)
    }
    return c.redirect('/dashboard')
  } catch (e: any) {
    console.error('Register error:', e)
    return c.redirect('/register?error=server_error')
  }
})

// ── Logout ────────────────────────────────────────────────────
auth.post('/logout', async (c) => {
  const env = c.env as Record<string, string | undefined>
  const a = getAuth(env)
  await a.api.signOut({ headers: c.req.raw.headers })
  return c.redirect('/login')
})

// ── HTML Templates ────────────────────────────────────────────
function loginPage(error?: string, googleEnabled = false) {
  const errorMsg = error ? errorMessages[error] ?? 'Terjadi kesalahan.' : ''
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Login — Project Speed</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/static/style.css">
</head>
<body class="auth-body">
  <div class="auth-card">
    <div class="auth-logo">
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
        <circle cx="20" cy="20" r="20" fill="#6366f1"/>
        <path d="M12 22l6-10 4 6 3-4 5 8H12z" fill="white"/>
      </svg>
      <h1>Project Speed</h1>
    </div>
    <h2>Masuk ke akun Anda</h2>
    ${errorMsg ? `<div class="alert alert-error">${errorMsg}</div>` : ''}
    <form method="POST" action="/api/auth/sign-in/email" class="auth-form">
      <div class="form-group">
        <label for="email">Email</label>
        <input type="email" id="email" name="email" placeholder="anda@email.com" required autocomplete="email">
      </div>
      <div class="form-group">
        <label for="password">Password</label>
        <input type="password" id="password" name="password" placeholder="••••••••" required autocomplete="current-password">
        <input type="hidden" name="callbackURL" value="/dashboard">
      </div>
      <button type="submit" class="btn btn-primary btn-block">Masuk</button>
    </form>
    ${googleEnabled ? `
    <div class="divider"><span>atau</span></div>
    <a href="/api/auth/sign-in/google" class="btn btn-google btn-block">
      <svg width="18" height="18" viewBox="0 0 18 18"><path fill="#4285F4" d="M17.64 9.2a10.34 10.34 0 0 0-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.91a8.78 8.78 0 0 0 2.69-6.62z"/><path fill="#34A853" d="M9 18a8.59 8.59 0 0 0 5.96-2.18l-2.91-2.26A5.43 5.43 0 0 1 9 14.5a5.41 5.41 0 0 1-5.09-3.73H.94v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.91 10.77A5.45 5.45 0 0 1 3.63 9a5.45 5.45 0 0 1 .28-1.77V4.9H.94A9 9 0 0 0 0 9a9 9 0 0 0 .94 4.1l2.97-2.33z"/><path fill="#EA4335" d="M9 3.58a4.86 4.86 0 0 1 3.44 1.35l2.58-2.58A8.64 8.64 0 0 0 9 0 9 9 0 0 0 .94 4.9l2.97 2.33A5.41 5.41 0 0 1 9 3.58z"/></svg>
      Lanjut dengan Google
    </a>` : ''}
    <p class="auth-footer">Belum punya akun? <a href="/register">Daftar sekarang</a></p>
  </div>
</body>
</html>`
}

function registerPage(error?: string) {
  const errorMsg = error ? errorMessages[error] ?? 'Terjadi kesalahan.' : ''
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Daftar — Project Speed</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/static/style.css">
</head>
<body class="auth-body">
  <div class="auth-card">
    <div class="auth-logo">
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
        <circle cx="20" cy="20" r="20" fill="#6366f1"/>
        <path d="M12 22l6-10 4 6 3-4 5 8H12z" fill="white"/>
      </svg>
      <h1>Project Speed</h1>
    </div>
    <h2>Buat akun baru</h2>
    ${errorMsg ? `<div class="alert alert-error">${errorMsg}</div>` : ''}
    <form method="POST" action="/register" class="auth-form">
      <div class="form-group">
        <label for="name">Nama Lengkap</label>
        <input type="text" id="name" name="name" placeholder="Nama Anda" required>
      </div>
      <div class="form-group">
        <label for="username">Username (URL publik Anda)</label>
        <div class="input-prefix">
          <span>speed.link/</span>
          <input type="text" id="username" name="username" placeholder="username" required minlength="3" maxlength="30" pattern="[a-zA-Z0-9_-]+" autocomplete="off">
        </div>
      </div>
      <div class="form-group">
        <label for="email">Email</label>
        <input type="email" id="email" name="email" placeholder="anda@email.com" required autocomplete="email">
      </div>
      <div class="form-group">
        <label for="password">Password</label>
        <input type="password" id="password" name="password" placeholder="Min. 8 karakter" required minlength="8" autocomplete="new-password">
      </div>
      <button type="submit" class="btn btn-primary btn-block">Buat Akun</button>
    </form>
    <p class="auth-footer">Sudah punya akun? <a href="/login">Masuk</a></p>
  </div>
</body>
</html>`
}

const errorMessages: Record<string, string> = {
  missing_fields: 'Semua field wajib diisi.',
  password_too_short: 'Password minimal 8 karakter.',
  username_too_short: 'Username minimal 3 karakter.',
  username_taken: 'Username ini sudah digunakan, coba yang lain.',
  email_taken: 'Email ini sudah terdaftar.',
  server_error: 'Terjadi kesalahan server. Coba lagi.',
  invalid_credentials: 'Email atau password salah.',
}

export default auth
