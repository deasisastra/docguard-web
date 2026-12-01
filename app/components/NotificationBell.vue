<script setup lang="ts">
// Lonceng notifikasi. Petugas: ajuan baru beserta status sistem. Nasabah: ajuan disetujui atau ditolak.
const { api } = useApi()
const { user } = useAuth()

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const unread = ref(0)
const items = ref<any[]>([])
const err = ref('')
const marked = ref<Set<number>>(new Set())   // yang belum dibaca saat daftar dibuka, tetap disorot sampai ditutup
let timer: ReturnType<typeof setInterval> | null = null

async function fetchList() {
  try {
    const r = await api('/notifications')
    err.value = ''
    unread.value = r.unread ?? 0
    items.value = r.items ?? []
  } catch (e: any) {
    // tidak mengganggu halaman, tetapi alasannya ditampilkan di daftar supaya mudah dilacak
    const st = e?.status ?? e?.statusCode ?? e?.response?.status
    const msg = e?.data?.message
    err.value = 'Notifikasi gagal dimuat' + (st ? ` (kode ${st})` : '') + (msg ? `: ${String(msg).slice(0, 160)}` : '.')
  }
}

async function toggle() {
  open.value = !open.value
  if (!open.value) return
  await fetchList()
  marked.value = new Set(items.value.filter((i) => i.unread).map((i) => i.id))
  if (unread.value > 0) {
    try {
      await api('/notifications/read', { method: 'POST' })
      unread.value = 0
    } catch {}
  }
}

function go(i: any) {
  open.value = false
  navigateTo(`/documents/${i.id}`)
}

function onClick(e: MouseEvent) {
  if (open.value && root.value && !root.value.contains(e.target as Node)) open.value = false
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') open.value = false
}
function tick() {
  if (document.visibilityState === 'visible' && !open.value) fetchList()
}

onMounted(() => {
  fetchList()
  timer = setInterval(tick, 30000)
  document.addEventListener('click', onClick)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  document.removeEventListener('click', onClick)
  document.removeEventListener('keydown', onKey)
})

const label = computed(() => (unread.value > 0 ? `Notifikasi, ${unread.value} belum dibaca` : 'Notifikasi'))
const statusText: Record<string, string> = { red: 'Merah', yellow: 'Kuning', green: 'Hijau' }
</script>

<template>
  <div v-if="user" ref="root" class="bell">
    <button type="button" class="bbtn" :aria-label="label" :aria-expanded="open" aria-haspopup="true" @click.stop="toggle">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 01-3.4 0" />
      </svg>
      <span v-if="unread > 0" class="badge">{{ unread > 9 ? '9+' : unread }}</span>
    </button>

    <div v-if="open" class="pop" role="region" aria-label="Daftar notifikasi">
      <div class="head">
        <strong>Notifikasi</strong>
        <NuxtLink v-if="user?.is_admin" to="/ajuan" class="all" @click="open = false">Semua ajuan</NuxtLink>
      </div>
      <p v-if="err" class="none" style="color: #7F1D1D">{{ err }}</p>
      <p v-else-if="!items.length" class="none">
        {{ user?.is_admin ? 'Belum ada ajuan yang menunggu.' : 'Belum ada keputusan atas ajuanmu.' }}
      </p>
      <ul v-else>
        <li v-for="i in items" :key="i.kind + i.id">
          <button type="button" class="row" :class="{ fresh: marked.has(i.id) }" @click="go(i)">
            <span class="dot" :class="i.status ?? i.kind" aria-hidden="true" />
            <span class="txt">
              <strong>{{ i.title }}</strong>
              <span v-if="i.status" class="chip" :class="i.status">{{ statusText[i.status] }}</span>
              <small>{{ i.text }}</small>
              <small class="when">{{ fmtDateTime(i.at) }}</small>
            </span>
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.bell { position: relative; }
.bbtn {
  position: relative; display: inline-flex; align-items: center; justify-content: center;
  width: 40px; height: 40px; border: 1px solid #b9c0d0; border-radius: 10px; background: #fff; color: #4B5563; cursor: pointer;
}
.bbtn:hover { background: #f4f5f9; }
.badge {
  position: absolute; top: -6px; right: -6px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px;
  background: #C62828; color: #fff; font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center;
}
.pop {
  position: absolute; top: calc(100% + 8px); right: 0; z-index: 60; width: min(360px, 92vw); max-height: 70vh; overflow-y: auto;
  background: #fff; border: 1px solid #D9DEE7; border-radius: 12px; box-shadow: 0 12px 24px rgba(20, 28, 51, .14);
}
.head { display: flex; justify-content: space-between; align-items: baseline; padding: 12px 14px; border-bottom: 1px solid #E5E9F0; }
.all { font-size: 13px; font-weight: 600; }
.none { margin: 0; padding: 16px 14px; color: #4B5563; font-size: 14px; }
ul { list-style: none; margin: 0; padding: 0; }
li + li { border-top: 1px solid #EEF1F6; }
.row { display: flex; gap: 10px; width: 100%; padding: 10px 14px; border: 0; background: #fff; text-align: left; cursor: pointer; font: inherit; color: inherit; }
.row:hover { background: #F8FAFC; }
.row.fresh { background: #EFF4FF; }
.dot { flex: none; width: 10px; height: 10px; margin-top: 6px; border-radius: 50%; background: #9CA3AF; }
.dot.red, .dot.rejected { background: #C62828; }
.dot.yellow { background: #E0A100; }
.dot.green, .dot.approved { background: #2E7D32; }
.txt { display: grid; gap: 2px; min-width: 0; font-size: 14px; }
.txt small { color: #4B5563; font-size: 12px; overflow-wrap: anywhere; }
.when { color: #6B7280 !important; }
.chip { justify-self: start; font-size: 11px; font-weight: 700; padding: 1px 8px; border-radius: 999px; }
.chip.red { background: #FDE2E2; color: #7F1D1D; }
.chip.yellow { background: #FFF1CC; color: #6B3F06; }
.chip.green { background: #E3F4EA; color: #14532D; }
@media (max-width: 720px) {
  .pop { right: auto; left: 0; }
}
</style>
