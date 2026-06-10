// ============================================================
// Project Speed — Dashboard JS
// Handles: section switching, toast, drag-drop reorder, modal
// ============================================================

// ── Section Navigation ────────────────────────────────────
const sectionTitles = {
  overview: 'Overview',
  links: 'Kelola Link',
  profile: 'Profil & Tampilan',
  pixels: 'Marketing Pixels',
  seo: 'SEO & JSON-LD',
}

function showSection(name) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'))
  document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'))

  const target = document.getElementById('section-' + name)
  if (target) target.classList.add('active')

  const navLink = document.querySelector(`[onclick="showSection('${name}')"]`)
  if (navLink) navLink.classList.add('active')

  const title = document.getElementById('page-title')
  if (title) title.textContent = sectionTitles[name] || name

  // Close sidebar on mobile
  if (window.innerWidth < 768) {
    document.getElementById('sidebar')?.classList.remove('open')
  }

  // Update hash
  history.replaceState(null, '', '#section-' + name)
}

// Restore section from hash
window.addEventListener('DOMContentLoaded', () => {
  const hash = location.hash.replace('#section-', '')
  if (hash && sectionTitles[hash]) {
    showSection(hash)
  }

  // Show saved toast from URL param
  const params = new URLSearchParams(location.search)
  if (params.get('saved')) {
    showToast('✅ Perubahan berhasil disimpan!', 'success')
    history.replaceState({}, '', location.pathname + location.hash)
  }
  if (params.get('error')) {
    showToast('❌ Terjadi kesalahan: ' + params.get('error'), 'error')
    history.replaceState({}, '', location.pathname + location.hash)
  }
})

// ── Toast Notification ────────────────────────────────────
function showToast(message, type = 'success') {
  const toast = document.getElementById('toast')
  if (!toast) return
  toast.textContent = message
  toast.className = 'toast ' + type
  setTimeout(() => { toast.classList.add('hidden') }, 3000)
}

// ── Edit Link Modal ───────────────────────────────────────
function editLink(id, url, title, icon, isActive) {
  const modal = document.getElementById('edit-modal')
  const form = document.getElementById('edit-form')
  if (!modal || !form) return

  form.action = `/dashboard/links/${id}/update`
  document.getElementById('edit-url').value = url
  document.getElementById('edit-title').value = title
  document.getElementById('edit-icon').value = icon
  document.getElementById('edit-active').checked = !!isActive

  modal.classList.remove('hidden')
  document.body.style.overflow = 'hidden'
}

function closeEditModal() {
  const modal = document.getElementById('edit-modal')
  if (modal) modal.classList.add('hidden')
  document.body.style.overflow = ''
}

// Close modal on Escape
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeEditModal()
})

// ── Drag-and-Drop Link Reorder ────────────────────────────
(function initDragDrop() {
  const list = document.getElementById('link-list')
  if (!list) return

  let dragSrc = null

  list.addEventListener('dragstart', (e) => {
    dragSrc = e.target.closest('.link-item')
    if (!dragSrc) return
    dragSrc.classList.add('dragging')
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', dragSrc.dataset.id)
  })

  list.addEventListener('dragend', (e) => {
    const item = e.target.closest('.link-item')
    if (item) item.classList.remove('dragging')
    list.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'))
    dragSrc = null
    saveOrder()
  })

  list.addEventListener('dragover', (e) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const target = e.target.closest('.link-item')
    if (target && target !== dragSrc) {
      list.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'))
      target.classList.add('drag-over')
    }
  })

  list.addEventListener('drop', (e) => {
    e.preventDefault()
    const target = e.target.closest('.link-item')
    if (target && dragSrc && target !== dragSrc) {
      const items = [...list.querySelectorAll('.link-item')]
      const fromIdx = items.indexOf(dragSrc)
      const toIdx = items.indexOf(target)
      if (fromIdx < toIdx) {
        target.after(dragSrc)
      } else {
        target.before(dragSrc)
      }
    }
  })

  function saveOrder() {
    const order = [...list.querySelectorAll('.link-item')].map(el => el.dataset.id)
    fetch('/dashboard/links/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order }),
    })
    .then(r => r.json())
    .then(data => {
      if (data.ok) showToast('✅ Urutan berhasil disimpan!', 'success')
    })
    .catch(() => showToast('❌ Gagal menyimpan urutan', 'error'))
  }
})()

// ── Username input live validation ───────────────────────
(function initUsernameValidation() {
  const usernameInput = document.getElementById('username')
  if (!usernameInput) return

  usernameInput.addEventListener('input', (e) => {
    const val = e.target.value
    // Auto-lowercase and remove invalid chars
    e.target.value = val.toLowerCase().replace(/[^a-z0-9_-]/g, '')
  })
})()
