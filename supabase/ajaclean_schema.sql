-- =====================================================================
-- AjaClean: skema database (Supabase / PostgreSQL)
-- Disusun dari laporan v1 (Bab 4 dan 5): KF-01 s.d. KF-19, KNF-04, AB-01 s.d. AB-09
-- Jalankan seluruh file ini sekali di Supabase > SQL Editor.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. ENUM
-- ---------------------------------------------------------------------
create type peran_pengguna   as enum ('pelanggan', 'pekerja', 'pemilik');
create type jenis_layanan    as enum ('reguler', 'express');
create type status_pesanan   as enum ('Diterima', 'Dicuci', 'Dikeringkan', 'Selesai', 'Diambil');  -- AB-05
create type metode_layanan   as enum ('antar_sendiri', 'penjemputan');                              -- AB-01, AB-02
create type jenis_bukti      as enum ('sebelum', 'sesudah');                                        -- AB-04
create type jenis_transaksi  as enum ('pemasukan', 'pengeluaran');                                  -- KF-11


-- ---------------------------------------------------------------------
-- 2. TABEL
-- ---------------------------------------------------------------------

-- Profil pengguna, terhubung ke auth.users milik Supabase (KF-01, KF-19, KNF-04)
create table profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  nama_lengkap     text not null,
  nomor_handphone  text not null check (char_length(nomor_handphone) >= 8),   -- AB-01
  alamat           text,                                                      -- AB-01: wajib untuk penjemputan (dicek di pesanan)
  peran            peran_pengguna not null default 'pelanggan',
  aktif            boolean not null default true,                             -- KF-19: nonaktifkan akun pekerja
  dibuat_at        timestamptz not null default now()
);

-- Daftar layanan cuci sepatu (KF-02)
create table layanan (
  id               uuid primary key default gen_random_uuid(),
  nama             text not null,
  jenis            jenis_layanan not null,
  biaya            numeric(12,0) not null check (biaya >= 0),
  estimasi_menit   int not null check (estimasi_menit > 0),                   -- estimasi waktu dasar (KF-02)
  deskripsi        text,
  aktif            boolean not null default true
);

-- Kapasitas express per hari, ditetapkan pemilik (KF-18, AB-06)
create table kuota_express (
  tanggal          date primary key,
  kapasitas        int not null default 5 check (kapasitas >= 0)
);

-- Promo (KF-15). Aturan promo masih menunggu konfirmasi klien (laporan 5.6).
create table promo (
  id                 uuid primary key default gen_random_uuid(),
  kode               text not null unique,
  deskripsi          text,
  potongan_persen    numeric(5,2) check (potongan_persen between 0 and 100),
  potongan_nominal   numeric(12,0) check (potongan_nominal >= 0),
  berlaku_mulai      date not null,
  berlaku_sampai     date not null,
  aktif              boolean not null default true,
  check (berlaku_sampai >= berlaku_mulai),
  check ((potongan_persen is null) <> (potongan_nominal is null))             -- tepat salah satu
);

-- Membership pelanggan (KF-12). Ketentuan keuntungan belum final.
create table membership (
  pelanggan_id     uuid primary key references profiles(id) on delete cascade,
  mulai            date not null default current_date,
  berakhir         date,
  aktif            boolean not null default true,
  keterangan       text
);

-- Pesanan (KF-03, KF-04, KF-05, KF-06, KF-17, AB-01, AB-02, AB-07, AB-08, AB-09)
create table pesanan (
  id                  uuid primary key default gen_random_uuid(),
  kode_pesanan        text not null unique,                 -- diisi trigger
  pelanggan_id        uuid not null references profiles(id),
  layanan_id          uuid not null references layanan(id),
  tanggal_pesanan     date not null default current_date,
  metode              metode_layanan not null,
  alamat_penjemputan  text,
  jumlah_sepatu       int not null check (jumlah_sepatu > 0),
  merek_sepatu        text not null,                        -- AB-02 (ringkasan merek; lihat catatan di bawah)
  status              status_pesanan not null default 'Diterima',
  promo_id            uuid references promo(id),
  subtotal            numeric(12,0) not null default 0 check (subtotal >= 0),   -- dihitung trigger
  potongan            numeric(12,0) not null default 0 check (potongan >= 0),   -- dihitung trigger
  total               numeric(12,0) not null default 0 check (total >= 0),      -- dihitung trigger
  estimasi_selesai    timestamptz,                          -- KF-06, AB-07 (dihitung aplikasi)
  dibatalkan          boolean not null default false,
  dibatalkan_oleh     uuid references profiles(id),
  alasan_batal        text,
  dibuat_at           timestamptz not null default now(),
  diperbarui_at       timestamptz not null default now(),
  constraint alamat_wajib_penjemputan
    check (metode <> 'penjemputan' or (alamat_penjemputan is not null and char_length(trim(alamat_penjemputan)) > 0)),  -- AB-01
  constraint batal_wajib_alasan
    check (not dibatalkan or alasan_batal is not null),                                                                -- KF-17
  constraint total_konsisten
    check (total = subtotal - potongan and potongan <= subtotal)
);

-- Penugasan: satu pekerja penanggung jawab per pesanan (KF-07, AB-03)
create table penugasan (
  pesanan_id        uuid primary key references pesanan(id) on delete cascade,   -- primary key = satu pekerja per pesanan
  pekerja_id        uuid not null references profiles(id),
  ditugaskan_oleh   uuid not null default auth.uid() references profiles(id),
  ditugaskan_at     timestamptz not null default now()
);

-- Riwayat perubahan status (KF-05, KF-16, AB-05)
create table riwayat_status (
  id              bigint generated always as identity primary key,
  pesanan_id      uuid not null references pesanan(id) on delete cascade,
  status_lama     status_pesanan,
  status_baru     status_pesanan not null,
  diubah_oleh     uuid not null references profiles(id),
  catatan         text,
  diubah_at       timestamptz not null default now()
);

-- Bukti foto sebelum dan sesudah pengerjaan (KF-13, AB-04)
-- File disimpan di Supabase Storage bucket 'bukti-pengerjaan'; kolom ini menyimpan path-nya.
create table bukti_pengerjaan (
  id              uuid primary key default gen_random_uuid(),
  pesanan_id      uuid not null references pesanan(id) on delete cascade,
  pekerja_id      uuid not null references profiles(id),
  jenis           jenis_bukti not null,
  path_file       text not null,
  diunggah_at     timestamptz not null default now()
);

-- Permintaan dan isian feedback (KF-14). Bisa diisi pelanggan setelah pesanan selesai.
create table feedback (
  pesanan_id      uuid primary key references pesanan(id) on delete cascade,
  diminta_oleh    uuid not null references profiles(id),
  diminta_at      timestamptz not null default now(),
  rating          smallint check (rating between 1 and 5),
  komentar        text,
  diisi_at        timestamptz
);

-- Invoice otomatis per pesanan (KF-09, AB-09)
create table invoice (
  id              uuid primary key default gen_random_uuid(),
  pesanan_id      uuid not null unique references pesanan(id) on delete cascade,
  nomor_invoice   text not null unique,
  subtotal        numeric(12,0) not null,
  potongan        numeric(12,0) not null,
  total           numeric(12,0) not null,
  dibuat_at       timestamptz not null default now()
);

-- Catatan keuangan untuk laporan pemasukan dan pengeluaran (KF-11)
create table transaksi_keuangan (
  id              uuid primary key default gen_random_uuid(),
  tanggal         date not null default current_date,
  jenis           jenis_transaksi not null,
  kategori        text not null,
  jumlah          numeric(12,0) not null check (jumlah > 0),
  keterangan      text,
  pesanan_id      uuid references pesanan(id) on delete set null,
  dicatat_oleh    uuid not null references profiles(id)
);

create index idx_pesanan_pelanggan    on pesanan(pelanggan_id);
create index idx_pesanan_tanggal      on pesanan(tanggal_pesanan);
create index idx_pesanan_status       on pesanan(status);
create index idx_penugasan_pekerja    on penugasan(pekerja_id);
create index idx_riwayat_pesanan      on riwayat_status(pesanan_id);
create index idx_bukti_pesanan        on bukti_pengerjaan(pesanan_id);
create index idx_transaksi_tanggal    on transaksi_keuangan(tanggal);


-- ---------------------------------------------------------------------
-- 3. FUNGSI BANTU
-- ---------------------------------------------------------------------

-- Peran pengguna yang sedang login (dipakai di RLS)
create or replace function public.peran_saya()
returns peran_pengguna
language sql stable security definer set search_path = public
as $$
  select peran from profiles where id = auth.uid()
$$;

-- Buat profil otomatis saat akun baru dibuat. Peran selalu 'pelanggan'
-- agar pengguna tidak bisa mendaftar sebagai pemilik atau pekerja.
create or replace function public.buat_profil_baru()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, nama_lengkap, nomor_handphone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nama_lengkap', ''),
    coalesce(new.raw_user_meta_data->>'nomor_handphone', '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.buat_profil_baru();

-- Hanya pemilik (atau proses server dengan service role) yang boleh mengubah peran
create or replace function public.cegah_ubah_peran()
returns trigger
language plpgsql
as $$
begin
  if new.peran is distinct from old.peran
     and auth.uid() is not null
     and public.peran_saya() is distinct from 'pemilik' then
    raise exception 'Hanya pemilik yang dapat mengubah peran pengguna';
  end if;
  return new;
end;
$$;

create trigger trg_cegah_ubah_peran
before update on profiles
for each row execute function public.cegah_ubah_peran();


-- ---------------------------------------------------------------------
-- 4. TRIGGER ATURAN BISNIS
-- ---------------------------------------------------------------------

-- Hitung subtotal, potongan promo, dan total di server (KF-04, KF-15, AB-09).
-- Nama trigger diawali "trg_a_" agar berjalan lebih dulu (urutan trigger BEFORE INSERT).
create or replace function public.hitung_biaya_pesanan()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  harga      numeric;
  promo_rec  promo%rowtype;
begin
  select biaya into harga from layanan where id = new.layanan_id and aktif;
  if harga is null then
    raise exception 'Layanan tidak tersedia';
  end if;

  new.subtotal := harga * new.jumlah_sepatu;
  new.potongan := 0;

  if new.promo_id is not null then
    select * into promo_rec from promo
     where id = new.promo_id and aktif
       and new.tanggal_pesanan between berlaku_mulai and berlaku_sampai;
    if not found then
      raise exception 'Promo tidak berlaku';
    end if;
    if promo_rec.potongan_persen is not null then
      new.potongan := round(new.subtotal * promo_rec.potongan_persen / 100);
    else
      new.potongan := least(promo_rec.potongan_nominal, new.subtotal);
    end if;
  end if;

  new.total := new.subtotal - new.potongan;
  return new;
end;
$$;

create trigger trg_a_hitung_biaya
before insert on pesanan
for each row execute function public.hitung_biaya_pesanan();

-- Batas pesanan express per hari (AB-06)
-- Nama trigger diawali "trg_b_" agar berjalan setelah trg_a_.
create or replace function public.cek_kuota_express()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  kap       int;
  terpakai  int;
begin
  if (select jenis from layanan where id = new.layanan_id) = 'express' then
    -- kunci per tanggal agar dua pemesanan bersamaan tidak melewati kuota
    perform pg_advisory_xact_lock(hashtext(new.tanggal_pesanan::text));

    select kapasitas into kap from kuota_express where tanggal = new.tanggal_pesanan;
    if kap is null then
      kap := 5;
    end if;

    select count(*) into terpakai
      from pesanan p
      join layanan l on l.id = p.layanan_id
     where l.jenis = 'express'
       and p.tanggal_pesanan = new.tanggal_pesanan
       and not p.dibatalkan;

    if terpakai >= kap then
      raise exception 'Kuota express untuk % sudah penuh', new.tanggal_pesanan;
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_b_cek_kuota_express
before insert on pesanan
for each row execute function public.cek_kuota_express();

-- Kode pesanan otomatis, misalnya AJC-251124-0001
create sequence pesanan_nomor_seq;
grant usage on sequence public.pesanan_nomor_seq to authenticated;

create or replace function public.isi_kode_pesanan()
returns trigger
language plpgsql
as $$
begin
  if new.kode_pesanan is null or new.kode_pesanan = '' then
    new.kode_pesanan := 'AJC-' || to_char(now(), 'YYMMDD') || '-'
                        || lpad(nextval('pesanan_nomor_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

create trigger trg_c_isi_kode_pesanan
before insert on pesanan
for each row execute function public.isi_kode_pesanan();

-- Setelah pesanan dibuat: catat status awal dan buat invoice (KF-05, KF-09)
create or replace function public.pesanan_setelah_dibuat()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into riwayat_status (pesanan_id, status_lama, status_baru, diubah_oleh, catatan)
  values (new.id, null, new.status, new.pelanggan_id, 'Pesanan dibuat');

  insert into invoice (pesanan_id, nomor_invoice, subtotal, potongan, total)
  values (new.id, 'INV-' || new.kode_pesanan, new.subtotal, new.potongan, new.total);

  return null;
end;
$$;

create trigger trg_pesanan_setelah_dibuat
after insert on pesanan
for each row execute function public.pesanan_setelah_dibuat();

-- Validasi penugasan: pekerja harus aktif, dan pesanan belum dibatalkan atau diambil (AB-03)
create or replace function public.cek_penugasan()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from profiles
                  where id = new.pekerja_id and peran = 'pekerja' and aktif) then
    raise exception 'Pekerja tidak valid atau nonaktif';
  end if;

  if exists (select 1 from pesanan
              where id = new.pesanan_id and (dibatalkan or status = 'Diambil')) then
    raise exception 'Pesanan sudah dibatalkan atau sudah diambil';
  end if;

  return new;
end;
$$;

create trigger trg_cek_penugasan
before insert or update on penugasan
for each row execute function public.cek_penugasan();


-- ---------------------------------------------------------------------
-- 5. FUNGSI OPERASIONAL (dipanggil dari aplikasi lewat supabase.rpc)
-- ---------------------------------------------------------------------

-- Ubah status pesanan (KF-16, AB-04, AB-05). Hanya pekerja yang ditugaskan.
-- Status hanya maju satu tahap. Foto sebelum wajib sebelum "Dicuci",
-- foto sesudah wajib sebelum "Selesai". Saat "Diambil", pemasukan dicatat (KF-11).
create or replace function public.ubah_status_pesanan(
  p_pesanan      uuid,
  p_status_baru  status_pesanan,
  p_catatan      text default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  uid     uuid := auth.uid();
  p       pesanan%rowtype;
  urutan  status_pesanan[] := array['Diterima', 'Dicuci', 'Dikeringkan', 'Selesai', 'Diambil']::status_pesanan[];
begin
  if not exists (select 1 from penugasan where pesanan_id = p_pesanan and pekerja_id = uid) then
    raise exception 'Hanya pekerja yang ditugaskan yang dapat mengubah status (AB-05)';
  end if;

  select * into p from pesanan where id = p_pesanan for update;

  if p.dibatalkan then
    raise exception 'Pesanan sudah dibatalkan';
  end if;

  if array_position(urutan, p_status_baru) is distinct from array_position(urutan, p.status) + 1 then
    raise exception 'Perpindahan status dari % ke % tidak valid', p.status, p_status_baru;
  end if;

  if p_status_baru = 'Dicuci' and not exists (
       select 1 from bukti_pengerjaan where pesanan_id = p_pesanan and jenis = 'sebelum') then
    raise exception 'Unggah foto sebelum pengerjaan terlebih dahulu (AB-04)';
  end if;

  if p_status_baru = 'Selesai' and not exists (
       select 1 from bukti_pengerjaan where pesanan_id = p_pesanan and jenis = 'sesudah') then
    raise exception 'Unggah foto sesudah pengerjaan terlebih dahulu (AB-04)';
  end if;

  update pesanan set status = p_status_baru, diperbarui_at = now() where id = p_pesanan;

  insert into riwayat_status (pesanan_id, status_lama, status_baru, diubah_oleh, catatan)
  values (p_pesanan, p.status, p_status_baru, uid, p_catatan);

  if p_status_baru = 'Diambil' then
    insert into transaksi_keuangan (tanggal, jenis, kategori, jumlah, keterangan, pesanan_id, dicatat_oleh)
    values (current_date, 'pemasukan', 'Pendapatan layanan', p.total,
            'Pesanan ' || p.kode_pesanan, p.id, uid);
  end if;
end;
$$;

-- Batalkan pesanan (KF-17, AB-08).
-- Pelanggan hanya bisa membatalkan saat status "Diterima" dan tanpa alasan wajib.
-- Pemilik bisa membatalkan kapan saja (selain sudah "Diambil") dengan alasan tertulis.
create or replace function public.batalkan_pesanan(
  p_pesanan  uuid,
  p_alasan   text default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  uid         uuid := auth.uid();
  peran_user  peran_pengguna;
  p           pesanan%rowtype;
begin
  select peran into peran_user from profiles where id = uid;

  select * into p from pesanan where id = p_pesanan for update;
  if not found then
    raise exception 'Pesanan tidak ditemukan';
  end if;
  if p.dibatalkan then
    raise exception 'Pesanan sudah dibatalkan';
  end if;
  if p.status = 'Diambil' then
    raise exception 'Pesanan yang sudah diambil tidak dapat dibatalkan';
  end if;

  if peran_user = 'pelanggan' then
    if p.pelanggan_id <> uid then
      raise exception 'Ini bukan pesanan Anda';
    end if;
    if p.status <> 'Diterima' then
      raise exception 'Pesanan hanya dapat dibatalkan saat status Diterima';
    end if;
    update pesanan
       set dibatalkan = true, dibatalkan_oleh = uid,
           alasan_batal = coalesce(nullif(trim(p_alasan), ''), 'Dibatalkan oleh pelanggan'),
           diperbarui_at = now()
     where id = p_pesanan;

  elsif peran_user = 'pemilik' then
    if nullif(trim(p_alasan), '') is null then
      raise exception 'Alasan pembatalan oleh pemilik wajib diisi';
    end if;
    update pesanan
       set dibatalkan = true, dibatalkan_oleh = uid, alasan_batal = p_alasan,
           diperbarui_at = now()
     where id = p_pesanan;

  else
    raise exception 'Tidak berwenang membatalkan pesanan';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY (KNF-04: hak akses berdasarkan peran)
-- ---------------------------------------------------------------------

alter table profiles          enable row level security;
alter table layanan           enable row level security;
alter table kuota_express     enable row level security;
alter table promo             enable row level security;
alter table membership        enable row level security;
alter table pesanan           enable row level security;
alter table penugasan         enable row level security;
alter table riwayat_status    enable row level security;
alter table bukti_pengerjaan  enable row level security;
alter table feedback          enable row level security;
alter table invoice           enable row level security;
alter table transaksi_keuangan enable row level security;

-- profiles
create policy "profil: lihat sendiri atau pemilik"
  on profiles for select to authenticated
  using (id = auth.uid() or peran_saya() = 'pemilik');

create policy "profil: ubah sendiri"
  on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "profil: pemilik ubah semua"
  on profiles for update to authenticated
  using (peran_saya() = 'pemilik') with check (peran_saya() = 'pemilik');

-- layanan: publik bisa melihat layanan aktif (KF-02)
create policy "layanan: lihat aktif"
  on layanan for select to anon, authenticated
  using (aktif or peran_saya() = 'pemilik');

create policy "layanan: kelola pemilik"
  on layanan for all to authenticated
  using (peran_saya() = 'pemilik') with check (peran_saya() = 'pemilik');

-- kuota express
create policy "kuota: lihat"
  on kuota_express for select to authenticated using (true);

create policy "kuota: kelola pemilik"
  on kuota_express for all to authenticated
  using (peran_saya() = 'pemilik') with check (peran_saya() = 'pemilik');

-- promo
create policy "promo: lihat aktif"
  on promo for select to authenticated
  using (aktif or peran_saya() = 'pemilik');

create policy "promo: kelola pemilik"
  on promo for all to authenticated
  using (peran_saya() = 'pemilik') with check (peran_saya() = 'pemilik');

-- membership
create policy "membership: lihat sendiri atau pemilik"
  on membership for select to authenticated
  using (pelanggan_id = auth.uid() or peran_saya() = 'pemilik');

create policy "membership: kelola pemilik"
  on membership for all to authenticated
  using (peran_saya() = 'pemilik') with check (peran_saya() = 'pemilik');

-- pesanan
create policy "pesanan: lihat"
  on pesanan for select to authenticated
  using (
    pelanggan_id = auth.uid()
    or peran_saya() = 'pemilik'
    or exists (select 1 from penugasan t where t.pesanan_id = pesanan.id and t.pekerja_id = auth.uid())
  );

create policy "pesanan: pelanggan buat"
  on pesanan for insert to authenticated
  with check (pelanggan_id = auth.uid() and peran_saya() = 'pelanggan');

create policy "pesanan: pemilik ubah"
  on pesanan for update to authenticated
  using (peran_saya() = 'pemilik') with check (peran_saya() = 'pemilik');

-- Hak tabel diperlukan selain policy RLS; policy tetap membatasi baris yang dapat diakses.
grant usage on schema public to anon, authenticated;
grant select on table public.layanan to anon, authenticated;
grant select on table public.profiles to authenticated;
grant select, insert on table public.pesanan to authenticated;
grant select on table public.penugasan to authenticated;

-- penugasan
create policy "penugasan: lihat"
  on penugasan for select to authenticated
  using (pekerja_id = auth.uid() or peran_saya() = 'pemilik');

create policy "penugasan: pemilik kelola"
  on penugasan for all to authenticated
  using (peran_saya() = 'pemilik') with check (peran_saya() = 'pemilik');

-- riwayat status: hanya bisa ditulis lewat ubah_status_pesanan / trigger
create policy "riwayat: lihat jika pesanan terlihat"
  on riwayat_status for select to authenticated
  using (exists (select 1 from pesanan p where p.id = riwayat_status.pesanan_id));

-- bukti pengerjaan
create policy "bukti: lihat jika pesanan terlihat"
  on bukti_pengerjaan for select to authenticated
  using (exists (select 1 from pesanan p where p.id = bukti_pengerjaan.pesanan_id));

create policy "bukti: pekerja unggah untuk tugasnya"
  on bukti_pengerjaan for insert to authenticated
  with check (
    pekerja_id = auth.uid()
    and peran_saya() = 'pekerja'
    and exists (select 1 from penugasan t where t.pesanan_id = bukti_pengerjaan.pesanan_id and t.pekerja_id = auth.uid())
  );

-- feedback
create policy "feedback: lihat jika pesanan terlihat"
  on feedback for select to authenticated
  using (exists (select 1 from pesanan p where p.id = feedback.pesanan_id));

create policy "feedback: pekerja minta setelah selesai"
  on feedback for insert to authenticated
  with check (
    diminta_oleh = auth.uid()
    and peran_saya() = 'pekerja'
    and exists (
      select 1 from penugasan t join pesanan p on p.id = t.pesanan_id
       where t.pesanan_id = feedback.pesanan_id
         and t.pekerja_id = auth.uid()
         and p.status in ('Selesai', 'Diambil')
    )
  );

create policy "feedback: pelanggan isi"
  on feedback for update to authenticated
  using (exists (select 1 from pesanan p where p.id = feedback.pesanan_id and p.pelanggan_id = auth.uid()))
  with check (exists (select 1 from pesanan p where p.id = feedback.pesanan_id and p.pelanggan_id = auth.uid()));

-- invoice: hanya dibuat trigger, bisa dilihat pelanggan pemilik pesanan dan pemilik usaha
create policy "invoice: lihat jika pesanan terlihat"
  on invoice for select to authenticated
  using (exists (select 1 from pesanan p where p.id = invoice.pesanan_id));

-- transaksi keuangan: hanya pemilik
create policy "keuangan: pemilik saja"
  on transaksi_keuangan for all to authenticated
  using (peran_saya() = 'pemilik') with check (peran_saya() = 'pemilik');

-- Fungsi operasional hanya boleh dipanggil oleh pengguna yang sudah login
revoke execute on function public.ubah_status_pesanan(uuid, status_pesanan, text) from public, anon;
revoke execute on function public.batalkan_pesanan(uuid, text) from public, anon;
grant  execute on function public.ubah_status_pesanan(uuid, status_pesanan, text) to authenticated;
grant  execute on function public.batalkan_pesanan(uuid, text) to authenticated;


-- ---------------------------------------------------------------------
-- 7. STORAGE: bucket bukti pengerjaan (KF-13, AB-04)
--    Pola path: {pesanan_id}/{sebelum|sesudah}-{timestamp}.jpg
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('bukti-pengerjaan', 'bukti-pengerjaan', false)
on conflict (id) do nothing;

create policy "bukti storage: pekerja unggah untuk tugasnya"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'bukti-pengerjaan'
    and exists (
      select 1 from penugasan t
       where t.pekerja_id = auth.uid()
         and t.pesanan_id::text = (storage.foldername(name))[1]
    )
  );

create policy "bukti storage: baca pemilik dan pekerja tugasnya"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'bukti-pengerjaan'
    and (
      peran_saya() = 'pemilik'
      or exists (
        select 1 from penugasan t
         where t.pekerja_id = auth.uid()
           and t.pesanan_id::text = (storage.foldername(name))[1]
      )
    )
  );

-- =====================================================================
-- Selesai. Akun pekerja dibuat oleh pemilik lewat Edge Function (KF-19)
-- memakai service role; peran diset ke 'pekerja' oleh fungsi tersebut.
-- =====================================================================