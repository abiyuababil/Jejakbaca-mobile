# JejakBaca Mobile (React Native + Expo)

Aplikasi mobile native pendamping untuk **JejakBaca** (platform digital reading & progress tracker), berbagi database dan otentikasi yang sama dengan aplikasi web berbasis Supabase.

---

## 📱 Fitur Mobile yang Sudah Diimplementasikan

1. **Otentikasi Supabase:**
   - Sign In & Sign Up dengan Email & Password.
   - Sesi tersimpan aman menggunakan `expo-secure-store`.

2. **Perpustakaan & Katalog (Library):**
   - Daftar koleksi buku lengkap dengan status progress (`%` dan halaman).
   - Filter tab: `All`, `Reading`, `Completed`, `Favorite`.
   - Pencarian real-time berdasarkan judul atau penulis buku.
   - Tambah buku digital (file PDF lokal via Document Picker) atau metadata buku fisik.
   - Hapus & tandai favorit.

3. **PDF & Physical Reader:**
   - Native PDF Reader dengan pagination, gesture swipe, dan jump-to-page.
   - Tracker manual untuk buku fisik (stepper halaman + tombol 'Mark as Completed').
   - Pelacakan progress otomatis tersinkron ke tabel `reading_progress` di Supabase.

4. **Diskusi & Catatan Per Halaman (Page Comments):**
   - Modal diskusi per halaman untuk mencatat ide atau kutipan penting.

5. **Review & Rating:**
   - Modal selebrasi dan rating bintang (1-5) otomatis saat buku selesai dibaca (100%).

6. **Reading Statistics & Sessions:**
   - Pelacakan durasi sesi membaca otomatis dan halaman yang diselesaikan.
   - Layar statistik membaca (total menit, total halaman, sesi).

---

## 🚀 Cara Menjalankan

### 1. Masuk ke direktori
```bash
cd JejakBaca-Mobile
```

### 2. Atur Variabel Lingkungan
Salin file `.env.example` menjadi `.env`:
```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```
*(Gunakan URL & Anon Key yang sama dari proyek JejakBaca web).*

### 3. Install Dependensi & Jalankan
```bash
npm install
npx expo start
```
- Tekan `a` untuk membuka di Emulator Android.
- Tekan `i` untuk membuka di Simulator iOS.
- Atau scan QR Code di aplikasi **Expo Go** pada smartphone Anda.
