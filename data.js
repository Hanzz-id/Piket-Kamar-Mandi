// data.js
// Data Anggota dan Mock Status

window.groups = {
  1: {
    leader: 'Husain',
    members: [
      { name: 'Husain', role: 'Ketua' },
      { name: 'Dzul Qornain', role: 'Anggota' },
      { name: 'Ikrimah', role: 'Anggota' },
      { name: 'Naufal', role: 'Anggota' },
      { name: 'Abdullah B', role: 'Anggota' },
      { name: 'Yahya S', role: 'Anggota' },
      { name: 'Abdullah F', role: 'Anggota' },
      { name: 'Ibrahim Y', role: 'Anggota' }
    ]
  },
  2: {
    leader: 'Khalil',
    members: [
      { name: 'Khalil', role: 'Ketua' },
      { name: 'Muhammad P', role: 'Anggota' },
      { name: 'Aqbil', role: 'Anggota' },
      { name: 'Musa', role: 'Anggota' },
      { name: 'Muhammad L', role: 'PJ Alat' }, // Penanggung Jawab Peralatan
      { name: 'Khalid F', role: 'Anggota' },
      { name: 'Alyasa\'', role: 'Anggota' },
      { name: 'Adam', role: 'Anggota' }
    ]
  }
};

window.tasks = [
  'Kamar Mandi 1',
  'Kamar Mandi 2',
  'Kamar Mandi 3',
  'Kamar Mandi 4',
  'Kamar Mandi 5',
  'Kamar Mandi 6',
  'Kamar Mandi 7',
  'Tempat Wudhu'
];

// Mock Status Database (Sementara pakai localStorage di script.js, ini struktur default)
window.defaultStatus = {
  // Key format: "YYYY-MM-DD-MemberName"
  // Value: "belum" | "sudah" | "telat" | "denda_kerja" | "denda_bayar"
};
