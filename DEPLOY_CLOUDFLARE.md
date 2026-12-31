# Panduan Deploy ke Cloudflare (Workers + D1 Gratis)

Website **Arkan Directory** sudah dikonfigurasi penuh untuk berjalan di **Cloudflare Workers (Static Assets)** dengan database SQLite persisten **Cloudflare D1**. Halaman publik (`/`) dan panel admin (`/admin`) berjalan di satu domain yang sama (tanpa CORS, tanpa biaya server).

---

## Opsi A: Deploy Lewat Wrangler CLI (Paling Cepat)

1. **Install dependensi** (di folder project):
   ```bash
   npm install
   ```

2. **Login ke akun Cloudflare**:
   ```bash
   npx wrangler login
   ```

3. **Buat database D1** (opsional — Wrangler juga bisa membuat otomatis saat deploy):
   ```bash
   npx wrangler d1 create arkan-directory-db
   ```
   > Jika Wrangler menampilkan `database_id`, masukkan ke dalam `d1_databases[0]` di [wrangler.jsonc](./wrangler.jsonc).

4. **Set secret password admin** (sangat disarankan sebelum deploy):
   ```bash
   npx wrangler secret put ADMIN_USERNAME
   npx wrangler secret put ADMIN_PASSWORD
   npx wrangler secret put PASSWORD_PEPPER
   ```
   *(Jika tidak di-set, login awal memakai default `admin` / `arkan2026` — segera ubah lewat tab **Akun** di `/admin`.)*

5. **Build & deploy**:
   ```bash
   npm run cf:deploy
   ```
   *(Database D1 akan otomatis membuat tabel & mengisi data contoh pada request pertama. Jika ingin apply migrasi SQL secara eksplisit, jalankan `npx wrangler d1 migrations apply arkan-directory-db --remote`.)*

6. **Selesai!** Wrangler akan menampilkan URL publik `https://arkan-directory.<subdomain>.workers.dev`.

---

## Opsi B: Hubungkan Otomatis via GitHub di Dashboard Cloudflare

1. Buka **Cloudflare Dashboard → Workers & Pages → Create → Workers → Connect to Git**.
2. Pilih repository **`arkantong/websitearkan`**.
3. Pengaturan build:
   - **Build command**: `npm run build`
   - **Deploy command**: `npx wrangler deploy`
4. Di tab **Settings → Bindings**, pastikan D1 binding `DB` sudah terhubung ke `arkan-directory-db` (Wrangler biasanya otomatis membuatnya).
5. Di tab **Settings → Variables and Secrets**, tambahkan secret:
   - `ADMIN_USERNAME` (contoh: `admin`)
   - `ADMIN_PASSWORD` (password kuat pilihanmu)
   - `PASSWORD_PEPPER` (string acak panjang)
6. Setiap kali kamu `git push` ke `main`, Cloudflare akan otomatis build & deploy ulang!

---

## Testing Lokal (Worker + D1 di Komputer Sendiri)

```bash
npm run build
npx wrangler d1 migrations apply arkan-directory-db --local
npm run cf:dev
```
Buka `http://localhost:8787` untuk halaman publik dan `http://localhost:8787/admin` untuk panel admin.

---

## Custom Domain (Opsional)

Di Cloudflare Dashboard → Worker `arkan-directory` → **Settings → Domains & Routes → Add → Custom Domain**, lalu masukkan domain milikmu. SSL/HTTPS aktif otomatis.
