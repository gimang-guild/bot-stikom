const prisma = require('../db');

// Engine FSM sederhana untuk sistem menu yang didorong angka (1,2,3...)
// Tujuan: menyederhanakan navigasi menu berbasis numeric dan menyimpan
// state percakapan pada tabel `Session`.

// handleFSM(chatId, text)
// - chatId: identifier obrolan (mis. nomor WA)
// - text: isi pesan dari user
// Alur:
// 1) Ambil session untuk chatId, default state = 'root'
// 2) Jika input adalah angka murni, coba cocokkan key menu berupa `${state}.${digit}`
//    jika cocok -> update session ke state baru dan kembalikan teks menu.
// 3) Jika tidak ada kecocokan numeric dan state adalah 'root', kembalikan
//    daftar item root yang tersedia (misal untuk menampilkan menu utama).
// 4) Jika tidak ada yang cocok, kembalikan null (biarkan engine lain menanggapi).
async function handleFSM(chatId, text) {
  const session = await prisma.session.findUnique({ where: { chatId } });
  // state saat ini disimpan di session; fallback ke 'root' bila belum ada
  let state = session ? session.state : 'root';

  // Normalisasi input
  const trimmed = String(text || '').trim();

  // Jika user memasukkan angka saja -> interpretasikan sebagai pilihan menu
  if (/^\d+$/.test(trimmed)) {
    // Bentuk key menu disusun seperti 'root.1' atau 'root.2' atau 'root.1.3' dsb
    const key = `${state}.${trimmed}`;
    const menu = await prisma.menuItem.findFirst({ where: { key } });
    if (menu) {
      // Simpan state baru ke session
      await upsertSession(chatId, key);
      // Kembalikan teks yang telah disimpan untuk pilihan tersebut
      return menu.text;
    }
  }

  // Bila tidak ada input numeric dan kita berada di root,
  // tampilkan daftar item root (menu utama) HANYA jika user memang meminta menu.
  if (state === 'root') {
    const wantMenu = /^(menu|help|bantuan|mulai|start|opsi|pilihan)$/i.test(trimmed);
    if (wantMenu) {
      const rootItems = await prisma.menuItem.findMany({ where: { key: { startsWith: 'root.' } }, orderBy: { order: 'asc' } });
      if (rootItems.length) {
        // Susun garis per pilihan: "1. Info produk"
        const lines = rootItems.map(i => `${i.key.split('.').pop()}. ${i.text}`);
        return lines.join('\n');
      }
    }
  }

  // Tidak ada jawaban dari FSM
  return null;
}

// upsertSession: buat atau perbarui session untuk chatId
// - menyimpan state saat ini dan optional data (JSON)
async function upsertSession(chatId, state, data = {}) {
  await prisma.session.upsert({
    where: { chatId },
    create: { chatId, state, data },
    update: { state, data },
  });
}

module.exports = { handleFSM, upsertSession };
