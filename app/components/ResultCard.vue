<script setup lang="ts">
const props = withDefaults(defineProps<{ doc: any; open?: boolean }>(), { open: false })
const { user } = useAuth()
const openPdf = useOpenPdf()
const isStaff = computed(() => !!user.value?.is_admin)
const reviewText: Record<string, string> = { processing: 'Sedang diproses', under_review: 'Sedang ditinjau', approved: 'Disetujui', rejected: 'Ditolak', cancelled: 'Dibatalkan' }
const reviewBanner: Record<string, string> = {
  processing: 'Dokumen sedang diproses',
  under_review: 'Dokumen diterima · Sedang ditinjau petugas',
  approved: 'Disetujui petugas',
  rejected: 'Ditolak petugas',
  cancelled: 'Pengajuan dibatalkan',
}

const d = computed(() => props.doc)
const cur = computed(() => d.value.invoice?.currency ?? '')
const reqCur = computed(() => d.value.request?.requested_currency ?? cur.value)
const dueDate = computed(() => d.value.invoice?.due_date ?? d.value.fields?.due_date ?? null)
const settled = computed(() => !!d.value.confirmed_at || !!d.value.rejected_at)

// Dokumen hanya bisa dipakai sekali, jadi permintaan tidak boleh melebihi nominal dokumen.
const cents = (v: any) => (v == null || v === '' ? null : Math.round(Number(v) * 100))
const over = computed(() => {
  const req = cents(d.value.request?.requested_amount)
  const doc = cents(d.value.invoice?.amount_read)
  return req != null && doc != null && req > doc
})

const banner = computed(() => {
  if (d.value.confirmed_at) return 'Hijau · Sudah dikonfirmasi petugas'
  if (d.value.rejected_at) return 'Merah · Ditolak petugas'
  return statusLabel[d.value.risk.status]
})
</script>

<template>
  <details class="card" :open="open">
    <summary class="head">
      <strong class="name">{{ d.original_name }}</strong>
      <span v-if="d.risk" class="chip" :class="d.risk.status">{{ statusShort[d.risk.status] }}</span>
      <span v-else-if="d.review" class="chip" :class="d.review.state">{{ reviewText[d.review.state] }}</span>
      <span v-else class="chip red">Gagal</span>
      <span class="muted">#{{ d.id }} · {{ fmtDateTime(d.uploaded_at) }}</span>
    </summary>

    <div class="body">
      <div v-if="d.status === 'failed'" class="error" role="alert">Gagal diproses: {{ d.error }}</div>

      <!-- tampilan nasabah: hanya status sederhana, tanpa penilaian sistem -->
      <template v-else-if="!isStaff && d.review">
        <div class="banner" :class="d.review.state">{{ reviewBanner[d.review.state] }}</div>
        <p v-if="d.review.state === 'under_review'" class="muted" style="margin: 0">
          Dokumen Anda sudah diterima. Petugas bank akan memeriksa dan menghubungi Anda bila diperlukan.
        </p>
        <dl class="facts">
          <div><dt>Nomor invoice</dt><dd>{{ d.fields?.doc_number ?? '-' }}</dd></div>
          <div><dt>Penerbit invoice</dt><dd>{{ d.fields?.sender ?? '-' }}</dd></div>
          <div><dt>Nominal pengajuan</dt><dd>{{ money(d.request?.requested_amount, d.request?.requested_currency ?? '') }}</dd></div>
          <div><dt>Tanggal transaksi</dt><dd>{{ d.request?.use_date ?? '-' }}</dd></div>
          <div><dt>Tujuan transaksi</dt><dd>{{ d.purpose ?? '-' }}</dd></div>
        </dl>
        <div class="actions">
          <button type="button" class="btn secondary" @click="openPdf(d.id)">Lihat PDF</button>
          <span v-if="d.rejected_at" class="bad">Ditolak: {{ d.reject_reason }}</span>
        </div>
      </template>

      <template v-else-if="d.risk">
        <div class="banner" :class="d.risk.status">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
            <template v-if="d.risk.status === 'green'"><circle cx="12" cy="12" r="9" /><path d="M8 12.5l3 3 5-6" /></template>
            <template v-else-if="d.risk.status === 'yellow'"><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18v.5" /></template>
            <template v-else><circle cx="12" cy="12" r="9" /><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" /></template>
          </svg>
          {{ banner }}
        </div>

        <p v-if="d.cancelled_at" class="muted" style="margin: 0">Dibatalkan oleh nasabah pada {{ fmtDateTime(d.cancelled_at) }}.</p>

        <ul v-if="d.risk.reasons?.length && !settled" class="reasons">
          <li v-for="r in d.risk.reasons" :key="r.code" class="reason">
            <strong>{{ reasonView(r).title }}</strong>
            <span v-if="reasonView(r).hint">{{ reasonView(r).hint }}</span>
          </li>
        </ul>
        <details v-else-if="d.risk.reasons?.length" class="old">
          <summary class="muted">Catatan sistem saat unggah ({{ d.risk.reasons.length }})</summary>
          <ul class="reasons">
            <li v-for="r in d.risk.reasons" :key="r.code" class="reason">
              <strong>{{ reasonView(r).title }}</strong>
              <span v-if="reasonView(r).hint">{{ reasonView(r).hint }}</span>
            </li>
          </ul>
        </details>

        <dl class="facts">
          <div><dt>Nomor invoice</dt><dd>{{ d.fields?.doc_number ?? '-' }}</dd></div>
          <div><dt>Penerbit invoice</dt><dd>{{ d.fields?.sender ?? '-' }}</dd></div>
          <div><dt>Nasabah pengaju</dt><dd>{{ d.nasabah?.name ?? '-' }}</dd></div>
          <div><dt>Diunggah oleh</dt><dd>{{ d.uploaded_by ?? '-' }}</dd></div>
          <div><dt>Tujuan transaksi</dt><dd>{{ d.purpose ?? '-' }}</dd></div>
          <div><dt>Cabang</dt><dd>{{ d.branch ?? '-' }}</dd></div>
          <div><dt>Nominal dokumen</dt><dd>{{ money(d.invoice?.amount_read, cur) }}</dd></div>
          <div>
            <dt>Nominal pengajuan</dt>
            <dd :class="{ bad: over }">{{ money(d.request?.requested_amount, reqCur) }}</dd>
            <small v-if="over" class="bad">Melebihi nominal dokumen</small>
          </div>
          <div><dt>Tanggal dokumen</dt><dd>{{ d.fields?.doc_date ?? '-' }}</dd></div>
          <div v-if="dueDate"><dt>Jatuh waktu</dt><dd>{{ dueDate }}</dd></div>
          <div><dt>Tanggal transaksi</dt><dd>{{ d.request?.use_date ?? '-' }}</dd></div>
        </dl>

        <CompareTable :compare="d.compare" />

        <BuyerHistory :doc-id="d.id" :buyer="d.buyer?.name" />

        <p v-if="!settled" class="muted" style="margin: 0">
          Nominal terbaca dari dokumen belum tentu benar. Status akhir ditentukan setelah petugas mengonfirmasi.
        </p>

        <div class="actions">
          <button type="button" class="btn secondary" @click="openPdf(d.id)">Lihat PDF</button>
          <NuxtLink v-if="user?.is_admin && !settled" :to="`/documents/${d.id}`" class="go">Periksa dan konfirmasi →</NuxtLink>
          <span v-if="d.rejected_at" class="bad">Ditolak: {{ d.reject_reason }}</span>
          <span v-if="d.confirmed_at" class="done">Sudah dikonfirmasi</span>
        </div>

        <details>
          <summary class="muted">Data mentah (untuk pengembangan)</summary>
          <pre style="overflow: auto; font-size: 12px">{{ JSON.stringify(d, null, 2) }}</pre>
        </details>
      </template>
    </div>
  </details>
</template>

<style scoped>
.head { display: flex; gap: 12px; align-items: center; cursor: pointer; list-style: none; flex-wrap: wrap; }
.head::-webkit-details-marker { display: none; }
.name { font-size: 15px; }
.body { display: grid; gap: 16px; margin-top: 16px; }
.chip { font-size: 12px; font-weight: 700; padding: 3px 10px; border-radius: 999px; }
.chip.green, .banner.green, .chip.approved, .banner.approved { background: #E3F4EA; color: #14532D; }
.chip.cancelled, .banner.cancelled { background: #ECEFF3; color: #4B5563; }
.chip.under_review, .banner.under_review, .chip.processing, .banner.processing { background: #E8EEFF; color: #1D3FBF; }
.chip.yellow, .banner.yellow { background: #FFF1CC; color: #6B3F06; }
.chip.red, .banner.red, .chip.rejected, .banner.rejected { background: #FDE2E2; color: #7F1D1D; }
.banner { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 10px; font-weight: 600; }
.facts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin: 0; }
.facts dt { font-size: 12px; color: #4B5563; }
.facts dd { margin: 4px 0 0; font-weight: 600; }
.facts small { display: block; font-size: 12px; }
.bad { color: #7F1D1D; font-weight: 600; }
.reasons { margin: 8px 0 0; padding: 0; display: grid; gap: 8px; }
.reason { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; background: #F8FAFC; border-radius: 8px; list-style: none; }
.reason span { font-size: 13px; color: #4B5563; }
.old summary { cursor: pointer; font-size: 13px; }
.actions { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.go { display: inline-flex; align-items: center; min-height: 44px; padding: 0 18px; border-radius: 10px; background: #1D3FBF; color: #fff; font-weight: 600; text-decoration: none; }
.go:hover { background: #17329A; }
.done { font-weight: 600; color: #14532D; }
@media (max-width: 800px) { .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
