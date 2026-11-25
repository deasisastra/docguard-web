// Teks alasan untuk aturan "dokumen hanya boleh dipakai sekali".
// Kode lain tetap memakai reasonOf dari labels.ts.
export function reasonView(r: { code: string; message: string }): { title: string; hint: string } {
  if (r.code === 'already_uploaded') {
    return { title: 'Dokumen sudah pernah diunggah', hint: r.message }
  }
  if (r.code === 'similar_upload') {
    return { title: 'Sangat mirip dokumen yang sudah diunggah', hint: r.message + ' Periksa apakah ini dokumen yang sama yang diubah sedikit.' }
  }
  if (r.code === 'over_limit') {
    return { title: 'Melebihi nominal dokumen', hint: 'Nominal pengajuan lebih besar dari nominal pada dokumen underlying. Dokumen hanya bisa dipakai sekali.' }
  }
  if (r.code === 'exhausted') {
    return { title: 'Dokumen sudah dipakai', hint: 'Dokumen underlying hanya bisa dipakai satu kali.' }
  }
  return reasonOf(r)
}
