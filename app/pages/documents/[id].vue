<script setup lang="ts">
const route = useRoute()
const router = useRouter()
const { api } = useApi()
const { user } = useAuth()

const id = Number(route.params.id)

// Kembali ke halaman sebelumnya (daftar dengan tab, halaman, dan urutan yang sama). Tanpa riwayat, ke daftar bawaan.
const cameFrom = import.meta.client ? ((router.options.history.state?.back as string | null) ?? null) : null
function goBack() {
  if (cameFrom) router.back()
  else navigateTo(user.value?.is_admin ? '/ajuan' : '/riwayat')
}
const doc = ref<any>(null)
const loading = ref(true)
const loadError = ref('')

const pdfBase = ref('')
const pdfError = ref('')

const currencies = ['IDR', 'USD', 'EUR', 'JPY', 'CNY', 'SGD', 'GBP', 'AUD', 'MYR', 'HKD', 'CHF', 'THB']
const f = reactive({
  amount: '', currency: '', invoice_number: '', issuer: '',
  issue_date: '', due_date: '', buyer: '', invoice_choice: '', transaction_ref: '', branch: '',
})
const saving = ref(false)
const rejecting = ref(false)
const rejectBranch = ref('')
const reason = ref('')
const rejectError = ref('')
const problem = ref<{ message: string; reasons: { code: string; message: string }[] } | null>(null)
const notice = ref<{ open: boolean; kind: 'success' | 'error'; title: string; message?: string; detail?: string; actionLabel?: string }>({
  open: false, kind: 'success', title: '',
})

const inv = computed(() => doc.value?.invoice)
const candidates = computed<any[]>(() => inv.value?.candidates ?? [])
const isNear = computed(() => inv.value?.match_status === 'near')
const cur = computed(() => f.currency || inv.value?.currency || '')
const readOnly = computed(() => !user.value?.is_admin || !!doc.value?.confirmed_at || !!doc.value?.rejected_at)
const isExact = computed(() => inv.value?.match_status === 'exact')
// Dokumen hanya boleh dipakai sekali: invoice yang sudah tercatat tidak bisa dikonfirmasi lagi,
// dan untuk invoice yang mirip petugas harus memastikan dokumen ini memang bukan yang sama.
const canSubmit = computed(() => !saving.value && !doc.value?.cancelled_at && !isExact.value && !live.value?.red && !(isNear.value && f.invoice_choice !== 'new'))
const dupReason = computed(() => (doc.value?.risk?.reasons ?? []).find((r: any) => r.code === 'already_uploaded') ?? null)

// Pratinjau penilaian dari data yang sedang diisi petugas. Tidak disimpan; status resmi baru tercatat saat konfirmasi atau tolak.
const live = ref<any>(null)
const liveBusy = ref(false)
let liveTimer: ReturnType<typeof setTimeout> | null = null
let liveSeq = 0
const shownStatus = computed(() => live.value?.risk?.status ?? doc.value?.risk?.status)
const shownReasons = computed<any[]>(() => live.value?.risk?.reasons ?? doc.value?.risk?.reasons ?? [])
const shownCompare = computed(() => (live.value ? live.value.compare : doc.value?.compare))

async function runPreview() {
  const seq = ++liveSeq
  liveBusy.value = true
  const body: Record<string, any> = {}
  const amount = f.amount.replace(/\s/g, '').replace(',', '.')
  if (/^\d+(\.\d{1,2})?$/.test(amount)) body.amount = amount
  for (const k of ['currency', 'invoice_number', 'issuer', 'issue_date', 'due_date'] as const) {
    if ((f as any)[k]) body[k] = (f as any)[k]
  }
  try {
    const r = await api(`/documents/${id}/preview`, { method: 'POST', body })
    if (seq !== liveSeq) return
    const d = r?.data ?? null
    if (d && !d.incomplete) live.value = d
  } catch {
    // pratinjau hanya bantuan; kegagalannya tidak mengganggu pengisian
  } finally {
    if (seq === liveSeq) liveBusy.value = false
  }
}
watch(
  () => [f.invoice_number, f.issuer, f.issue_date, f.due_date, f.amount, f.currency],
  () => {
    if (!doc.value || readOnly.value) return
    if (liveTimer) clearTimeout(liveTimer)
    liveTimer = setTimeout(runPreview, 600)
  },
)
onBeforeUnmount(() => { if (liveTimer) clearTimeout(liveTimer) })

const verdictText: Record<string, string> = { same: 'sama persis', similar: 'mirip', different: 'berbeda' }

function fill(d: any) {
  f.amount = d.invoice?.amount_read ?? ''
  f.currency = d.invoice?.currency ?? ''
  f.invoice_number = d.fields?.doc_number ?? ''
  f.issuer = d.fields?.sender ?? ''
  f.issue_date = d.fields?.doc_date ?? ''
  f.due_date = d.invoice?.due_date ?? ''
  f.buyer = d.buyer?.name ?? ''
}

async function loadPdf() {
  try {
    const blob = await api(`/documents/${id}/file`, { responseType: 'blob' })
    pdfBase.value = URL.createObjectURL(blob as Blob)
  } catch {
    pdfError.value = 'Berkas PDF tidak dapat dimuat.'
  }
}
const pdfUrl = computed(() => (pdfBase.value ? `${pdfBase.value}#toolbar=0&navpanes=0&view=FitH` : ''))

onMounted(async () => {
  try {
    const r = await api(`/documents/${id}`)
    doc.value = r.data ?? r
    fill(doc.value)
    loadPdf()
  } catch (e: any) {
    loadError.value = (e?.status ?? e?.statusCode) === 404 ? 'Dokumen tidak ditemukan.' : 'Dokumen gagal dimuat.'
  } finally {
    loading.value = false
  }
})
onBeforeUnmount(() => {
  if (pdfBase.value) URL.revokeObjectURL(pdfBase.value)
})

// Perkiraan hasil di layar. Keputusan resmi tetap dari server.
const cents = (v: any) => {
  const n = Number(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) && String(v ?? '') !== '' ? Math.round(n * 100) : null
}
// Nominal pengajuan dibandingkan dengan nominal dokumen. Dokumen hanya bisa dipakai sekali.
const nominal = computed(() => {
  const req = cents(doc.value?.request?.requested_amount)
  const typed = cents(f.amount)
  if (req == null || typed == null) return null
  return { req: req / 100, doc: typed / 100, over: req > typed }
})

function fail(message: string, reasons: any[] = []) {
  problem.value = { message, reasons }
}

async function confirm() {
  problem.value = null
  const amount = f.amount.replace(/\s/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) return fail('Nominal harus angka, contoh 13215 atau 13215.50.')
  if (!f.transaction_ref.trim()) return fail('Isi nomor transaksi.')
  if (!f.branch) return fail('Pilih cabang yang mengonfirmasi.')

  const body: Record<string, any> = { amount, transaction_ref: f.transaction_ref.trim(), branch: f.branch }
  for (const k of ['currency', 'invoice_number', 'issuer', 'issue_date', 'due_date', 'buyer', 'invoice_choice'] as const) {
    if ((f as any)[k]) body[k] = (f as any)[k]
  }

  saving.value = true
  try {
    const r = await api(`/documents/${id}/confirm`, { method: 'POST', body })
    doc.value = r.data ?? r
    notice.value = {
      open: true, kind: 'success', title: 'Dokumen dikonfirmasi',
      message: 'Dokumen sudah dikonfirmasi.',
      detail: 'Status dokumen sekarang hijau.',
      actionLabel: 'Kembali ke daftar',
    }
  } catch (e: any) {
    const d = e?.data ?? {}
    const reasons = d.reasons
      ?? (d.errors ? Object.values(d.errors).flat().map((m: any) => ({ code: 'validation', message: String(m) })) : [])
    fail(d.message ?? 'Konfirmasi gagal.', reasons)
    notice.value = {
      open: true, kind: 'error', title: 'Konfirmasi ditolak',
      message: d.message ?? 'Konfirmasi gagal.', detail: 'Rincian ada di bagian atas formulir.',
    }
  } finally {
    saving.value = false
  }
}

function startReject() {
  rejecting.value = true
  rejectError.value = ''
  nextTick(() => document.getElementById('why')?.focus())
}

async function reject() {
  rejectError.value = ''
  problem.value = null
  if (reason.value.trim().length < 5) {
    rejectError.value = 'Alasan penolakan minimal 5 karakter.'
    return
  }
  if (!rejectBranch.value) {
    rejectError.value = 'Pilih cabang yang menolak.'
    return
  }
  saving.value = true
  try {
    const r = await api(`/documents/${id}/reject`, { method: 'POST', body: { reason: reason.value.trim(), branch: rejectBranch.value } })
    doc.value = r.data ?? r
    rejecting.value = false
    notice.value = {
      open: true, kind: 'success', title: 'Dokumen ditolak',
      message: 'Penolakan dan alasannya sudah tersimpan.', actionLabel: 'Kembali ke daftar',
    }
  } catch (e: any) {
    const d = e?.data ?? {}
    rejectError.value = d.message ?? 'Penolakan gagal.'
    notice.value = { open: true, kind: 'error', title: 'Penolakan gagal', message: d.message ?? 'Terjadi kesalahan.' }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppHeader />
  <NoticeDialog v-bind="notice" @close="notice.open = false" @action="goBack" />

  <main class="wrap">
    <a href="#" class="back" @click.prevent="goBack">← {{ user?.is_admin ? 'Daftar ajuan' : 'Dokumen saya' }}</a>
    <h1>Periksa dan konfirmasi</h1>

    <p v-if="loading" class="muted">Memuat…</p>
    <div v-else-if="loadError" class="error" role="alert">{{ loadError }}</div>

    <p v-else-if="doc && !doc.risk && !doc.review" class="muted">
      Dokumen ini belum selesai diproses atau gagal dibaca. Muat ulang beberapa saat lagi.
    </p>

    <!-- baca saja -->
    <template v-else-if="doc && (readOnly || !user?.is_admin)">
      <p class="muted" style="margin: 0 0 16px">
        <template v-if="!user?.is_admin && !doc.confirmed_at && !doc.rejected_at">Dokumen sedang ditinjau petugas bank.</template>
        <template v-else-if="doc.confirmed_at">Sudah dikonfirmasi pada {{ fmtDateTime(doc.confirmed_at) }}.</template>
        <template v-else-if="doc.rejected_at">Ditolak pada {{ fmtDateTime(doc.rejected_at) }}. Alasan: {{ doc.reject_reason }}</template>
        <template v-else>Hanya petugas yang dapat mengonfirmasi dokumen.</template>
      </p>
      <ResultCard :doc="doc" open />
    </template>

    <!-- konfirmasi petugas -->
    <template v-else-if="doc">
    <div class="grid">
      <section class="card pdf">
        <div class="pdfbar">
          <strong>{{ doc.original_name }}</strong>
          <a v-if="pdfBase" :href="pdfBase" target="_blank" rel="noopener">Buka di tab baru</a>
        </div>
        <iframe v-if="pdfUrl" :src="pdfUrl" title="Dokumen PDF" />
        <p v-else-if="pdfError" class="error">{{ pdfError }}</p>
        <p v-else class="muted">Memuat PDF…</p>
      </section>

      <form class="card form" @submit.prevent="confirm">
        <div class="banner" :class="shownStatus">{{ statusLabel[shownStatus] }}</div>
        <p v-if="live" class="muted" style="margin: 0; font-size: 13px">
          Penilaian diperbarui dari data yang kamu isi<template v-if="liveBusy"> (memeriksa…)</template>. Belum disimpan sampai kamu mengonfirmasi atau menolak.
        </p>
        <p class="muted" style="margin: 0">
          Diunggah oleh <strong>{{ doc.uploaded_by ?? '-' }}</strong> untuk nasabah <strong>{{ doc.nasabah?.name ?? '-' }}</strong>.
          Dokumen ini hanya boleh dipakai satu kali.<br />
          Tujuan transaksi: <strong>{{ doc.purpose ?? '-' }}</strong> · Cabang: <strong>{{ doc.branch ?? '-' }}</strong>
        </p>


        <div v-if="problem" class="error" role="alert">
          <strong>{{ problem.message }}</strong>
          <p v-if="problem.reasons.length" style="margin: 4px 0 0">
            Sistem menilai ulang memakai data yang sudah kamu periksa. Status kuning di atas
            adalah penilaian awal dari hasil baca yang belum pasti, sedangkan pelanggaran di bawah
            ini berlaku untuk data yang sudah kamu isi. Jika data sudah benar, tolak dokumen ini.
          </p>
          <ul v-if="problem.reasons.length" style="margin: 6px 0 0; padding-left: 18px">
            <li v-for="(r, i) in problem.reasons" :key="i">{{ reasonView(r).title }}<template v-if="reasonView(r).hint"> — {{ reasonView(r).hint }}</template></li>
          </ul>
          <button v-if="problem.reasons.length && !rejecting" type="button" class="btn danger" style="margin-top: 8px" @click="startReject">
            Tolak dokumen ini
          </button>
        </div>

        <ul v-if="shownReasons.length" class="reasons">
          <li v-for="r in shownReasons" :key="r.code">
            <strong>{{ reasonView(r).title }}</strong>
            <span v-if="reasonView(r).hint">{{ reasonView(r).hint }}</span>
          </li>
        </ul>

        <div class="fields">
          <div>
            <span class="lbl">Nominal terbaca sistem</span>
            <div class="readonly">{{ money(inv?.amount_read, inv?.currency) }}</div>
          </div>
          <div>
            <label for="amt">Nominal setelah diperiksa</label>
            <input id="amt" v-model="f.amount" inputmode="decimal" />
          </div>
          <div>
            <label for="no">Nomor invoice</label>
            <input id="no" v-model="f.invoice_number" />
          </div>
          <div>
            <label for="iss">Penerbit</label>
            <input id="iss" v-model="f.issuer" />
          </div>
          <div class="wide">
            <label for="buyer">Pembeli (ditagihkan kepada)</label>
            <input id="buyer" v-model="f.buyer" placeholder="Isi bila tidak terbaca atau salah baca" />
          </div>
          <div>
            <label for="cur">Mata uang</label>
            <select id="cur" v-model="f.currency">
              <option value="">Pilih</option>
              <option v-for="c in currencies" :key="c" :value="c">{{ c }}</option>
            </select>
          </div>
          <div>
            <label for="idt">Tanggal terbit</label>
            <input id="idt" v-model="f.issue_date" type="date" />
          </div>
          <div>
            <label for="due">Jatuh waktu</label>
            <input id="due" v-model="f.due_date" type="date" />
          </div>
          <div>
            <span class="lbl">Tanggal transaksi</span>
            <div class="readonly">{{ doc.request?.use_date ?? '-' }}</div>
          </div>
        </div>

        <fieldset v-if="isNear" class="choice">
          <legend>Ada invoice yang mirip. Apakah ini dokumen yang sama?</legend>

          <div v-for="c in candidates" :key="c.invoice_id" class="cand dup">
            <div>
              <strong>Mirip invoice #{{ c.invoice_id }} · {{ c.number }}</strong>
              <span class="muted">{{ c.issuer }} · {{ money(c.total, c.currency) }}</span>
              <span v-if="c.compare" class="cmp">
                <i :class="c.compare.number?.verdict">Nomor {{ verdictText[c.compare.number?.verdict] }}</i>
                <i :class="c.compare.issuer?.verdict">Penerbit {{ verdictText[c.compare.issuer?.verdict] }}</i>
                <i v-if="c.compare.amount_same !== null" :class="c.compare.amount_same ? 'same' : 'different'">
                  Nominal {{ c.compare.amount_same ? 'sama' : 'berbeda' }}
                </i>
              </span>
            </div>
          </div>

          <label class="cand" :class="{ on: f.invoice_choice === 'dup' }">
            <input v-model="f.invoice_choice" type="radio" name="choice" value="dup" />
            <div><strong>Dokumen yang sama</strong><span class="muted">Sudah pernah dipakai. Dokumen hanya bisa dipakai sekali, jadi tidak bisa dikonfirmasi; tolak dokumen ini.</span></div>
          </label>
          <label class="cand" :class="{ on: f.invoice_choice === 'new' }">
            <input v-model="f.invoice_choice" type="radio" name="choice" value="new" />
            <div><strong>Bukan dokumen yang sama</strong><span class="muted">Dicatat sebagai invoice baru.</span></div>
          </label>
          <p v-if="f.invoice_choice === 'dup'" class="bad" style="margin: 0">Dokumen yang sama tidak bisa dikonfirmasi. Gunakan tombol “Tolak dokumen”.</p>
        </fieldset>

        <p v-else-if="isExact" class="bad" style="margin: 0">
          Invoice ini sudah tercatat (#{{ inv.invoice_id }}). Dokumen hanya boleh dipakai sekali, jadi tidak bisa dikonfirmasi.
        </p>
        <p v-else class="muted" style="margin: 0">Invoice ini belum tercatat. Akan dicatat sebagai pemakaian penuh satu kali.</p>

        <div>
          <label for="br">Cabang yang mengonfirmasi</label>
          <select id="br" v-model="f.branch">
            <option value="" disabled>Pilih cabang</option>
            <option v-for="b in BRANCHES" :key="b" :value="b">{{ b }}</option>
          </select>
        </div>

        <div>
          <label for="trx">Nomor transaksi</label>
          <input id="trx" v-model="f.transaction_ref" placeholder="Contoh: TRX-2026-0001" />
        </div>

        <div v-if="nominal" class="outcome" :class="{ over: nominal.over }" aria-live="polite">
          <strong>Pemeriksaan nominal</strong>
          <table class="calc">
            <tbody>
              <tr><td>Nominal pada dokumen</td><td>{{ money(nominal.doc, cur) }}</td></tr>
              <tr class="sum" :class="{ bad: nominal.over }"><td>Nominal pengajuan</td><td>{{ money(nominal.req, cur) }}</td></tr>
            </tbody>
          </table>
          <p v-if="nominal.over" class="bad" style="margin: 6px 0 0">Pengajuan melebihi nominal dokumen. Dokumen hanya bisa dipakai sekali, jadi pengajuan ini akan ditolak.</p>
          <p v-else style="margin: 6px 0 0">Pengajuan tidak melebihi nominal dokumen.</p>
          <small>Perkiraan di layar. Keputusan akhir dihitung ulang oleh sistem saat konfirmasi.</small>
        </div>

        <p class="muted" style="margin: 0">Setiap koreksi tersimpan dengan nilai lama, nilai baru, siapa, dan kapan.</p>

        <div v-if="rejecting" class="rejectbox">
          <label for="why">Alasan penolakan</label>
          <textarea id="why" v-model="reason" rows="3" placeholder="Contoh: nominal tidak sesuai dokumen pendukung" />
          <label for="rbr">Cabang yang menolak</label>
          <select id="rbr" v-model="rejectBranch">
            <option value="" disabled>Pilih cabang</option>
            <option v-for="b in BRANCHES" :key="b" :value="b">{{ b }}</option>
          </select>
          <small class="muted">Penolakan bersifat final. Alasan, nama petugas, dan waktunya tersimpan.</small>
          <p v-if="rejectError" class="error" role="alert" style="margin: 0">{{ rejectError }}</p>
        </div>

        <div class="acts">
          <template v-if="!rejecting">
            <button class="btn" :disabled="!canSubmit">{{ saving ? 'Menyimpan…' : 'Konfirmasi dokumen' }}</button>
            <button type="button" class="btn danger" @click="startReject">Tolak dokumen</button>
          </template>
          <template v-else>
            <button type="button" class="btn danger-solid" :disabled="saving" @click="reject">{{ saving ? 'Menyimpan…' : 'Tolak dokumen' }}</button>
            <button type="button" class="btn secondary" @click="rejecting = false">Batal</button>
          </template>
        </div>
      </form>
    </div>

    <!-- di luar grid supaya PDF yang menempel tidak menutupi tabel; memakai lebar penuh -->
    <div class="full">
      <CompareTable :compare="shownCompare" />
      <BuyerHistory :doc-id="doc.id" :buyer="doc.buyer?.name" :typed="f.buyer" />
    </div>
    </template>
  </main>
</template>

<style scoped>
.wrap { max-width: 1280px; margin: 24px auto 48px; padding: 0 24px; }
.back { font-weight: 600; text-decoration: none; }
h1 { margin: 8px 0 20px; }
.grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 20px; align-items: start; }
.full { display: grid; gap: 16px; margin-top: 20px; }
.pdf { position: sticky; top: 16px; height: calc(100vh - 32px); display: flex; flex-direction: column; padding: 0; overflow: hidden; }
.pdfbar { display: flex; justify-content: space-between; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--line); font-size: 14px; }
.pdf iframe { display: block; width: 100%; flex: 1; min-height: 0; border: 0; background: #eef1f6; }
.pdf .error, .pdf .muted { margin: 16px; }
.form { display: grid; gap: 18px; }
.banner { padding: 14px 16px; border-radius: 10px; font-weight: 600; }
.banner.green { background: var(--green-bg); color: var(--green); }
.banner.yellow { background: var(--yellow-bg); color: var(--yellow); }
.banner.red { background: var(--red-bg); color: var(--red); }
.reasons { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
.reasons li { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; background: #f8fafc; border-radius: 8px; }
.reasons span { font-size: 13px; color: var(--muted); }
.fields { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.readonly { min-height: 44px; display: flex; align-items: center; padding: 0 2px; font-weight: 700; color: var(--red); }
.fields > div.wide { grid-column: 1 / -1; }
.fields > div:nth-child(9) .readonly { color: var(--text); }
.choice { border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px 14px; margin: 0; display: grid; gap: 10px; }
.choice legend { padding: 0 6px; font-size: 13px; font-weight: 600; }
.cand { display: flex; gap: 12px; align-items: flex-start; margin: 0; padding: 12px; border: 1px solid var(--line); border-radius: 10px; cursor: pointer; font-weight: 400; font-size: 14px; }
.cand.on { border-color: var(--primary); background: #f3f6ff; }
.cand input[type='radio'] { width: 18px; height: 18px; padding: 0; margin-top: 2px; flex: none; accent-color: var(--primary); }
.cand > div { display: grid; gap: 4px; min-width: 0; }
.cmp { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.cmp i { font-style: normal; font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: #eef1f6; color: var(--muted); }
.cmp i.same { background: var(--green-bg); color: var(--green); }
.cmp i.similar { background: var(--yellow-bg); color: var(--yellow); }
.cmp i.different { background: var(--red-bg); color: var(--red); }
.outcome { padding: 12px 14px; border-radius: 10px; background: #f4f5f9; font-size: 14px; display: block; }
.outcome small { display: block; margin-top: 4px; color: var(--muted); }
.rejectbox { display: grid; gap: 10px; padding: 14px; border: 1px solid #e0a3a3; border-radius: 10px; background: #fff8f8; }
.bad { color: var(--red); font-weight: 700; }
.acts { display: flex; gap: 12px; flex-wrap: wrap; }
.calc { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 14px; }
.calc td { padding: 5px 0; }
.calc td:last-child { text-align: right; font-variant-numeric: tabular-nums; }
.calc .sub td { border-top: 1px solid var(--line); font-weight: 600; }
.calc .sum td { border-top: 2px solid var(--text); font-weight: 700; }
.calc .sum.bad td { color: var(--red); }
@media (max-width: 1000px) {
  .grid { grid-template-columns: 1fr; }
  .pdf { position: static; height: auto; }
  .pdf iframe { flex: none; height: 60vh; }
  .fields { grid-template-columns: 1fr; }
}
.cand.dup { cursor: default; background: #f8fafc; }
.outcome.over { background: #fff8f8; }
</style>
