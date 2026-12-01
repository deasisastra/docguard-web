<script setup lang="ts">
// Pembeli ("ditagihkan kepada") menurut dokumen, beserta dokumen lain yang pernah diunggah dengan nama itu.
const props = defineProps<{ docId: number; buyer?: string | null; typed?: string | null }>()
const { api } = useApi()

const data = ref<any>(null)
const loading = ref(true)
const failed = ref(false)

async function load() {
  loading.value = true
  failed.value = false
  try {
    const t = (props.typed ?? '').trim()
    const r = await api(`/documents/${props.docId}/buyer-history${t ? `?buyer=${encodeURIComponent(t)}` : ''}`)
    data.value = r.data ?? r
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(load)
watch(() => props.docId, load)
// petugas mengetik nama pembeli: cari ulang setelah berhenti mengetik sebentar
let timer: ReturnType<typeof setTimeout> | null = null
watch(() => props.typed, () => {
  if (timer) clearTimeout(timer)
  timer = setTimeout(load, 600)
})
onBeforeUnmount(() => { if (timer) clearTimeout(timer) })
const manual = computed(() => !!props.typed?.trim() && props.typed.trim() !== (props.buyer ?? '').trim())

const name = computed(() => (props.typed?.trim() ? props.typed.trim() : null) ?? data.value?.buyer ?? props.buyer ?? null)
const items = computed<any[]>(() => data.value?.items ?? [])
const stateText: Record<string, string> = { confirmed: 'Dikonfirmasi', rejected: 'Ditolak', pending: 'Belum diputuskan' }
// dokumen yang menunggu keputusan memakai warna status sistem; yang sudah diputuskan hijau atau merah
const chipClass = (it: any) => (it.state === 'pending' ? (it.status ?? 'yellow') : it.status)
</script>

<template>
  <section class="buyer" aria-label="Pembeli menurut dokumen">
    <div class="top">
      <span class="eyebrow">Ditagihkan kepada</span>
      <span v-if="name" class="tag">{{ manual ? 'Diisi petugas' : 'Terbaca dari dokumen' }}</span>
    </div>
    <strong class="nm">{{ name ?? 'Nama pembeli tidak terbaca' }}</strong>

    <template v-if="name">
      <p v-if="loading" class="muted sm">Memeriksa riwayat…</p>
      <p v-else-if="failed" class="muted sm">Riwayat pembeli gagal dimuat. <button type="button" class="lnk" @click="load">Coba lagi</button></p>

      <template v-else>
        <div class="sub">
          <span>Dokumen sebelumnya atas nama ini</span>
          <span class="muted">{{ data?.total ?? 0 }} dokumen</span>
        </div>

        <p v-if="!items.length" class="none">Tidak ada dokumen yang pernah diunggah dengan nama ini.</p>

        <ul v-else class="list">
          <li v-for="it in items" :key="it.id">
            <div class="l">
              <NuxtLink :to="`/documents/${it.id}`" class="file">{{ it.original_name }}</NuxtLink>
              <span class="muted sm">
                No. {{ it.doc_number ?? '-' }}
                <template v-if="it.amount"> · {{ money(it.amount, it.currency ?? '') }}</template>
                · {{ fmtDateTime(it.uploaded_at) }}<template v-if="it.uploaded_by">, {{ it.uploaded_by }}</template>
              </span>
              <span v-if="!it.same_name" class="sim"><i>Nama serupa</i> tertulis “{{ it.written_name }}”</span>
            </div>
            <span class="chip" :class="chipClass(it)">{{ stateText[it.state] }}</span>
          </li>
        </ul>

        <p class="muted note">Dicocokkan dari nama pembeli di dokumen; PT, CV, dan tanda baca diabaikan. Nama yang sama tidak berarti underlying yang sama.</p>
      </template>
    </template>
    <p v-else class="muted sm">Riwayat pembeli tidak dapat dicari karena namanya tidak terbaca. Periksa pada gambar dokumen.</p>
  </section>
</template>

<style scoped>
.buyer { display: grid; gap: 8px; padding: 14px 16px; border: 1px solid #D9DEE7; border-radius: 12px; background: #fff; }
.top { display: flex; justify-content: space-between; gap: 8px; align-items: center; }
.eyebrow { font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #4B5563; }
.tag { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #EEF1F6; color: #4B5563; }
.nm { font-size: 17px; }
.sub { display: flex; justify-content: space-between; gap: 8px; padding-top: 10px; margin-top: 2px; border-top: 1px solid #E5E9F0; font-size: 13px; font-weight: 600; }
.none { margin: 0; font-size: 14px; color: #14532D; }
.list { margin: 0; padding: 0; list-style: none; display: grid; gap: 10px; }
.list li { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.l { display: grid; gap: 2px; min-width: 0; }
.file { font-weight: 600; overflow-wrap: anywhere; }
.sm { font-size: 13px; }
.sim { font-size: 12px; color: #4B5563; }
.sim i { font-style: normal; font-weight: 600; padding: 1px 8px; border-radius: 999px; background: #FFF1CC; color: #6B3F06; margin-right: 4px; }
.chip { flex: none; font-size: 12px; font-weight: 700; padding: 3px 10px; border-radius: 999px; }
.chip.green { background: #E3F4EA; color: #14532D; }
.chip.yellow { background: #FFF1CC; color: #6B3F06; }
.chip.red { background: #FDE2E2; color: #7F1D1D; }
.note { margin: 4px 0 0; padding-top: 10px; border-top: 1px solid #E5E9F0; font-size: 12px; }
.lnk { background: none; border: 0; padding: 0; color: #1D3FBF; font-weight: 600; cursor: pointer; }
</style>
