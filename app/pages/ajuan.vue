<script setup lang="ts">
// Halaman petugas bank: daftar ajuan dokumen underlying dari nasabah.
const { api } = useApi()
const { user } = useAuth()
const route = useRoute()
const openPdf = useOpenPdf()

// khusus petugas; nasabah punya halaman Dokumen saya
watchEffect(() => {
  if (user.value && !user.value.is_admin) navigateTo('/riwayat', { replace: true })
})

type Tab = 'review' | 'approved' | 'rejected' | 'cancelled' | 'all'
const router = useRouter()
// Tab, halaman, urutan, pencarian, dan tanggal disimpan di alamat halaman (?tab=…&page=…).
// Dengan begitu tombol kembali dari halaman detail membawa petugas ke tempat yang sama, bukan ke awal.
const qs = route.query
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const TABS: Tab[] = ['review', 'approved', 'rejected', 'cancelled', 'all']
const tab = ref<Tab>(TABS.includes(str(qs.tab) as Tab) ? (str(qs.tab) as Tab) : 'review')
const q = ref(str(qs.q))
const from = ref(str(qs.from))
const to = ref(str(qs.to))
const sort = ref<'newest' | 'risk' | 'green'>(['risk', 'green'].includes(str(qs.sort)) ? (str(qs.sort) as 'risk' | 'green') : 'newest')
const page = ref(Math.max(1, Number(str(qs.page)) || 1))
const rows = ref<any[]>([])
const meta = ref<any>(null)
const summary = ref<any>(null)
const loading = ref(false)
const error = ref('')
let t: ReturnType<typeof setTimeout> | null = null

const tabs: { key: Tab; label: string; count: () => number | null }[] = [
  { key: 'review', label: 'Perlu ditinjau', count: () => summary.value?.review ?? null },
  { key: 'approved', label: 'Disetujui', count: () => summary.value?.approved ?? null },
  { key: 'rejected', label: 'Ditolak', count: () => summary.value?.rejected ?? null },
  { key: 'cancelled', label: 'Dibatalkan', count: () => summary.value?.cancelled ?? null },
  { key: 'all', label: 'Semua', count: () => summary.value?.total ?? null },
]

async function load() {
  loading.value = true
  error.value = ''
  const p = new URLSearchParams({ page: String(page.value), tab: tab.value })
  if (tab.value === 'review') p.set('sort', sort.value)
  if (q.value) p.set('q', q.value)
  if (from.value) p.set('from', from.value)
  if (to.value) p.set('to', to.value)
  // simpan keadaan di alamat halaman (replace: tidak menambah riwayat browser)
  const query: Record<string, string> = { tab: tab.value }
  if (page.value > 1) query.page = String(page.value)
  if (tab.value === 'review' && sort.value !== 'newest') query.sort = sort.value
  if (q.value) query.q = q.value
  if (from.value) query.from = from.value
  if (to.value) query.to = to.value
  router.replace({ query })

  try {
    const r = await api(`/history?${p}`)
    rows.value = r.data
    meta.value = r.meta
    summary.value = r.summary ?? summary.value
    restoreScroll()
  } catch (e: any) {
    const st = e?.status ?? e?.statusCode ?? e?.response?.status
    const msg = e?.data?.message
    error.value = 'Daftar ajuan gagal dimuat.' + (st ? ` (kode ${st})` : '') + (msg ? ` ${String(msg).slice(0, 200)}` : '')
  } finally {
    loading.value = false
  }
}

// Posisi gulir disimpan saat membuka detail dan dipulihkan setelah daftar termuat lagi.
const scrollKey = () => `ajuan-scroll:${route.fullPath}`
let scrollRestored = false
function restoreScroll() {
  if (scrollRestored) return
  scrollRestored = true
  try {
    const y = sessionStorage.getItem(scrollKey())
    if (y !== null) {
      sessionStorage.removeItem(scrollKey())
      setTimeout(() => window.scrollTo(0, Number(y)), 60)
    }
  } catch {}
}
onBeforeRouteLeave(() => {
  try { sessionStorage.setItem(scrollKey(), String(window.scrollY)) } catch {}
})

function pick(k: Tab) {
  tab.value = k
  page.value = 1
  load()
}
function reset() {
  q.value = from.value = to.value = ''
}

// hapus (khusus ajuan yang belum dikonfirmasi)
const target = ref<any | null>(null)
const deleting = ref(false)
const deleteError = ref('')
const flash = ref('')
let flashTimer: ReturnType<typeof setTimeout> | null = null

async function doDelete() {
  if (!target.value || deleting.value) return
  const doc = target.value
  deleting.value = true
  deleteError.value = ''
  try {
    await api(`/documents/${doc.id}`, { method: 'DELETE' })
    target.value = null
    if (rows.value.length === 1 && page.value > 1) page.value--
    await load()
    flash.value = `Ajuan #${doc.id} (${doc.original_name}) sudah dihapus.`
    if (flashTimer) clearTimeout(flashTimer)
    flashTimer = setTimeout(() => (flash.value = ''), 5000)
  } catch (e: any) {
    deleteError.value = e?.data?.message ?? 'Ajuan gagal dihapus. Coba lagi.'
  } finally {
    deleting.value = false
  }
}

const decision = (d: any) =>
  d.confirmed_at ? 'Disetujui' : d.rejected_at ? 'Ditolak' : d.cancelled_at ? 'Dibatalkan nasabah' : d.status === 'failed' ? 'Gagal dibaca' : 'Menunggu keputusan'

watch(sort, () => { page.value = 1; load() })
watch([from, to], () => { page.value = 1; load() })
watch(q, () => {
  if (t) clearTimeout(t)
  t = setTimeout(() => { page.value = 1; load() }, 350)
})
onMounted(load)
onBeforeUnmount(() => {
  if (t) clearTimeout(t)
  if (flashTimer) clearTimeout(flashTimer)
})
</script>

<template>
  <AppHeader />

  <ConfirmDialog
    :open="!!target"
    title="Hapus ajuan ini?"
    message="Apakah Anda yakin akan menghapus ajuan ini? Tindakan ini tidak dapat dibatalkan."
    :detail="target ? `${target.original_name} · #${target.id}` : ''"
    confirm-label="Ya, hapus"
    cancel-label="Tidak"
    :busy="deleting"
    :error="deleteError"
    @confirm="doDelete"
    @cancel="() => { if (!deleting) target = null }"
  />

  <main class="page">
    <div>
      <h1 style="margin: 0 0 4px">Daftar ajuan dokumen underlying</h1>
      <p class="muted" style="margin: 0">Ajuan dari nasabah. Urutkan sesuai kebutuhan: terbaru, merah dulu, atau hijau dulu.</p>
    </div>

    <section v-if="summary" class="cards" aria-label="Ringkasan">
      <button type="button" class="stat" :class="{ on: tab === 'review' }" @click="pick('review')">
        <span class="n">{{ summary.review }}</span><span class="l">Perlu ditinjau</span>
      </button>
      <div class="stat red"><span class="n">{{ summary.review_red }}</span><span class="l">Merah</span></div>
      <div class="stat yellow"><span class="n">{{ summary.review_yellow }}</span><span class="l">Kuning</span></div>
      <div class="stat green"><span class="n">{{ summary.review_green }}</span><span class="l">Hijau</span></div>
    </section>

    <nav class="tabs" role="tablist" aria-label="Status ajuan">
      <button v-for="x in tabs" :key="x.key" type="button" role="tab" :aria-selected="tab === x.key" :class="{ on: tab === x.key }" @click="pick(x.key)">
        {{ x.label }}<span v-if="x.count() !== null" class="cnt">{{ x.count() }}</span>
      </button>
    </nav>

    <form class="card filters" @submit.prevent="load">
      <div class="wide">
        <label for="q">Cari</label>
        <input id="q" v-model="q" type="search" placeholder="Nama berkas, nomor invoice, penerbit, atau nasabah" />
      </div>
      <div>
        <label for="f">Dari tanggal</label>
        <input id="f" v-model="from" type="date" />
      </div>
      <div>
        <label for="t">Sampai tanggal</label>
        <input id="t" v-model="to" type="date" />
      </div>
      <button type="button" class="btn secondary" @click="reset">Atur ulang</button>
    </form>

    <div v-if="tab === 'review'" class="sortbar">
      <label for="srt">Urutkan</label>
      <select id="srt" v-model="sort">
        <option value="newest">Terbaru di atas</option>
        <option value="risk">Paling berisiko di atas (merah dulu)</option>
        <option value="green">Paling aman di atas (hijau dulu)</option>
      </select>
    </div>

    <div v-if="error" class="error" role="alert">{{ error }}</div>
    <div v-if="flash" class="flash" role="status">{{ flash }}</div>

    <section class="card list">
      <p class="muted" style="margin: 0">
        <template v-if="loading">Memuat…</template>
        <template v-else-if="meta">{{ meta.total }} ajuan</template>
      </p>

      <p v-if="!loading && !rows.length" class="muted">
        {{ tab === 'review' ? 'Tidak ada ajuan yang perlu ditinjau.' : 'Tidak ada ajuan pada tab ini.' }}
      </p>

      <article v-for="d in rows" :key="d.id" class="row">
        <div class="main">
          <strong>{{ d.nasabah?.name ?? '-' }}</strong>
          <span class="muted">{{ d.original_name }}</span>
          <span class="muted">#{{ d.id }} · {{ fmtDateTime(d.uploaded_at) }}</span>
        </div>
        <div class="inv">
          <span>{{ d.fields?.doc_number ?? '-' }}</span>
          <span class="muted">Penerbit: {{ d.fields?.sender ?? '-' }}</span>
          <span v-if="d.buyer?.name" class="muted">Pembeli: {{ d.buyer.name }}</span>
        </div>
        <div class="amt">
          <span>{{ money(d.request?.requested_amount, d.request?.requested_currency ?? d.invoice?.currency) }}</span>
          <span class="muted">{{ d.purpose ?? 'permintaan' }}</span>
        </div>
        <div class="state">
          <span v-if="d.risk" class="chip" :class="d.risk.status">{{ statusShort[d.risk.status] }}</span>
          <span v-else class="chip red">Gagal</span>
          <span class="dec">{{ decision(d) }}</span>
        </div>
        <div class="act">
          <button type="button" class="btn secondary" style="height: 36px" @click="openPdf(d.id)">PDF</button>
          <button v-if="!d.confirmed_at" type="button" class="btn danger" style="height: 36px" @click="deleteError = ''; target = d">Hapus</button>
          <span v-else class="slot" />
          <NuxtLink :to="`/documents/${d.id}`" class="lnk">{{ !d.confirmed_at && !d.rejected_at && !d.cancelled_at ? 'Tinjau' : 'Detail' }}</NuxtLink>
        </div>
      </article>

      <div v-if="meta && meta.last_page > 1" class="pager">
        <button class="btn secondary" :disabled="page <= 1 || loading" @click="page--; load()">← Sebelumnya</button>
        <span class="muted">Halaman {{ meta.current_page }} dari {{ meta.last_page }}</span>
        <button class="btn secondary" :disabled="page >= meta.last_page || loading" @click="page++; load()">Berikutnya →</button>
      </div>
    </section>
  </main>
</template>

<style scoped>
.page { max-width: 1100px; margin: 32px auto; padding: 0 16px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; }

.cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.stat { display: flex; flex-direction: column; gap: 2px; padding: 14px 16px; border: 1px solid #D9DEE7; border-radius: 12px; background: #fff; text-align: left; font: inherit; }
button.stat { cursor: pointer; }
.stat.on { border-color: #1D3FBF; box-shadow: 0 0 0 2px #E8EEFF; }
.stat .n { font-size: 26px; font-weight: 700; line-height: 1.1; }
.stat .l { font-size: 13px; color: #4B5563; }
.stat.red { background: #FDE2E2; border-color: #FDE2E2; color: #7F1D1D; }
.stat.yellow { background: #FFF1CC; border-color: #FFF1CC; color: #6B3F06; }
.stat.green { background: #E3F4EA; border-color: #E3F4EA; color: #14532D; }
.stat.red .l, .stat.yellow .l, .stat.green .l { color: inherit; }

.tabs { display: flex; gap: 4px; flex-wrap: wrap; border-bottom: 1px solid #D9DEE7; }
.tabs button { background: none; border: 0; border-bottom: 3px solid transparent; padding: 10px 14px; font: inherit; font-weight: 600; color: #4B5563; cursor: pointer; display: inline-flex; gap: 8px; align-items: center; }
.tabs button.on { color: #1D3FBF; border-bottom-color: #1D3FBF; }
.cnt { font-size: 12px; padding: 1px 8px; border-radius: 999px; background: #EEF1F6; color: #4B5563; }

.sortbar { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; }
.sortbar label { margin: 0; font-weight: 600; }
.sortbar select { width: auto; min-width: 220px; }
.filters { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 1fr) minmax(0, 1fr) auto; gap: 12px; align-items: end; }
.filters > div { min-width: 0; }

.flash { padding: 10px 14px; border-radius: 10px; background: #E3F4EA; color: #14532D; font-size: 14px; font-weight: 600; }

.list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
.row { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1.7fr) minmax(0, 1.1fr) minmax(0, 1.2fr) 260px; gap: 16px; align-items: center; padding: 14px 4px; border-top: 1px solid #E5E9F0; }
.row > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 14px; }
.row .main strong, .row .main span, .row .inv span, .row .amt span { overflow: hidden; text-overflow: ellipsis; }
.row .state { align-items: center; text-align: center; gap: 6px; }
.dec { font-size: 12px; color: #4B5563; }
.act { flex-direction: row !important; align-items: center; justify-content: flex-end; gap: 10px !important; }
.lnk { font-weight: 600; display: inline-block; width: 56px; text-align: right; }
.slot { display: inline-block; width: 66px; }

.chip { font-size: 12px; font-weight: 700; padding: 3px 10px; border-radius: 999px; }
.chip.green { background: #E3F4EA; color: #14532D; }
.chip.yellow { background: #FFF1CC; color: #6B3F06; }
.chip.red { background: #FDE2E2; color: #7F1D1D; }

.pager { display: flex; justify-content: space-between; align-items: center; padding-top: 12px; border-top: 1px solid #E5E9F0; }

@media (max-width: 900px) {
  .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .filters .wide { grid-column: 1 / -1; }
  .row { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .row .state { align-items: flex-start; text-align: left; flex-direction: row; }
  .act { justify-content: flex-start; flex-wrap: wrap; }
  .lnk, .slot { width: auto; }
}
</style>
