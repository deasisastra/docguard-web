<script setup lang="ts">
// Perbandingan 8 parameter antara dokumen yang sudah diunggah (A) dan unggahan ini (B).
const props = defineProps<{ compare: any }>()
const c = computed(() => props.compare)
const identity = ['doc_no', 'doc_date', 'due_date']
const show = (r: any, v: any) => {
  if (v == null || v === '') return '-'
  return r.key === 'amount' ? money(v, '') : v
}
const decisionText: Record<string, string> = {
  red: 'Duplikat: semua parameter identitas dokumen cocok',
  yellow: 'Sangat mirip: perlu verifikasi manual',
  green: 'Berbeda: dianggap bukan duplikat',
}
</script>

<template>
  <section v-if="c" class="cmp" aria-label="Perbandingan parameter">
    <div class="top">
      <strong>Perbandingan dengan dokumen yang sudah diunggah</strong>
      <NuxtLink :to="`/documents/${c.doc_a.id}`" class="lnk">#{{ c.doc_a.id }} {{ c.doc_a.name }}</NuxtLink>
    </div>

    <div class="scroll">
      <table>
        <thead>
          <tr><th>No</th><th>Parameter</th><th>Dokumen A (sudah diunggah)</th><th>Dokumen B (unggahan ini)</th><th>Match?</th></tr>
        </thead>
        <tbody>
          <tr v-for="(r, i) in c.rows" :key="r.key">
            <td>{{ i + 1 }}</td>
            <td>
              {{ r.label }}
              <small v-if="identity.includes(r.key)" class="tag">identitas</small>
            </td>
            <td>{{ show(r, r.a) }}</td>
            <td>{{ show(r, r.b) }}</td>
            <td><span class="m" :class="r.match ? 'yes' : 'no'">{{ r.match ? 'Match' : 'Beda' }}</span></td>
          </tr>
          <tr class="info">
            <td>8</td>
            <td>
              Sequence Number
              <small class="tag">info</small>
              <small class="seqn">Diunggah {{ c.sequence }} kali (termasuk unggahan ini)</small>
            </td>
            <td>{{ c.sequence_a || '-' }}</td>
            <td>{{ c.sequence_b || '-' }}</td>
            <td><span class="m">Info</span></td>
          </tr>
        </tbody>
      </table>
    </div>

    <p class="sum">
      Parameter cocok: <strong>{{ c.score }} dari {{ c.of }}</strong>
      · identitas dokumen: <strong>{{ c.identity }} dari {{ c.identity_of }}</strong>
    </p>
    <p class="dec" :class="c.decision">{{ decisionText[c.decision] }}</p>
    <p class="muted note">
      Currency, Amount, Transaction Purpose, dan Cabang bisa sama pada transaksi berulang dengan mitra yang sama,
      jadi kecocokan di situ saja tidak dianggap mencurigakan. Sequence Number adalah nomor transaksi yang diisi petugas saat konfirmasi (kosong bila belum/tidak dikonfirmasi); hanya informasi dan tidak dihitung.
    </p>
  </section>
</template>

<style scoped>
.cmp { display: grid; gap: 10px; padding: 14px 16px; border: 1px solid #D9DEE7; border-radius: 12px; background: #fff; }
.top { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; align-items: baseline; }
.lnk { font-weight: 600; font-size: 13px; overflow-wrap: anywhere; }
.scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 14px; min-width: 640px; table-layout: fixed; }
th:nth-child(1), td:nth-child(1) { width: 48px; }
th:nth-child(2), td:nth-child(2) { width: 22%; }
th:nth-child(5), td:nth-child(5) { width: 96px; text-align: center; }
th { text-align: left; background: #1F4E79; color: #fff; padding: 10px 12px; font-weight: 600; }
td { padding: 10px 12px; vertical-align: top; border-bottom: 1px solid #E5E9F0; overflow-wrap: anywhere; }
.tag { margin-left: 6px; font-size: 11px; padding: 1px 6px; border-radius: 999px; background: #EEF1F6; color: #4B5563; }
.m { display: inline-block; white-space: nowrap; font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 6px; background: #EEF1F6; color: #4B5563; }
.m.yes { background: #FFF1CC; color: #6B3F06; }
.m.no { background: #E3F4EA; color: #14532D; }
.info td { color: #4B5563; }
.seqn { display: block; margin-top: 2px; font-size: 11px; color: #6B7280; }
.sum { margin: 0; font-size: 14px; }
.dec { margin: 0; padding: 10px 12px; border-radius: 8px; font-weight: 700; }
.dec.red { background: #FDE2E2; color: #7F1D1D; }
.dec.yellow { background: #FFF1CC; color: #6B3F06; }
.dec.green { background: #E3F4EA; color: #14532D; }
.note { margin: 0; font-size: 12px; }
</style>
