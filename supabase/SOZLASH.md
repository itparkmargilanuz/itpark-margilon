# Admin panelni ulash (Supabase) — Qadam-baqadam

Barcha jadvallar, ustunlar, xavfsizlik (RLS) qoidalari va funksiyalar to'liq ishlaydigan bitta faylga jamlandi: `supabase/FULL_SETUP.sql`.

---

### A. Yangi o'rnatish (yoki to'liq bir martalik sozlash):
1. **Loyiha yarating:** https://supabase.com → *Start your project* → GitHub bilan kiring → *New project*. (Masalan: `itpark-margilon`, Region: *Central EU Frankfurt*).
2. **Bazani yaratish (Eng muhim qadam):**
   - Chap menyuda **SQL Editor** → **New query** ni bosing.
   - `supabase/FULL_SETUP.sql` faylining barcha kodini ko'chirib o'tkazing va **Run** tugmasini bosing.
   - *Success* chiqishi kerak. Bu barcha jadvallar (news, groups, students, marks, attendance, certificates), ustunlar, storage va funksiyalarni avtomatik yaratadi.
3. **Admin foydalanuvchi:**
   - *Authentication → Users → Add user → Create new user*.
   - Email va parol kiriting, **Auto Confirm User** ga belgi qo'ying → *Create user*.
4. **Uni admin ro'yxatiga kiritish:**
   - *SQL Editor* → yangi so'rov:
     ```sql
     insert into public.admins (email) values ('SIZNING_EMAILINGIZ@gmail.com') on conflict do nothing;
     ```
   - **Run** ni bosing.
5. **Begonalar ro'yxatdan o'tmasin:**
   - *Authentication → Sign In / Providers → Email* → **Allow new users to sign up** ni o'chiring → Save.
6. **Kalitlar:**
   - *Project Settings → API Keys* (yoki *Connect* tugmasi):
   - **Project URL** va **anon public** kalitni `config.js` fayliga yozing.
   - ⚠️ `service_role` (secret) kalitni HECH QACHON saytga qo'ymang!

---

### B. Agar avval o'rnatilgan bo'lsa (Mavjud bazani yangilash):
Agar sizda eski baza bo'lsa va admin panelda *"jadval/funksiya topilmadi"* xabari chiqsa:
- *SQL Editor* → yangi so'rov oching va `supabase/updates.sql` (yoki `supabase/FULL_SETUP.sql`) faylini qo'yib **Run** ni bosing.
- Bu mavjud ma'lumotlaringizni o'chirmagan holda:
  - `attendance` jadvaliga `log_dates` sana ustunini qo'shadi;
  - `groups` jadvaliga `fee` (standart to'lov summasi) va `group_students` jadvaliga `has_discount`, `custom_fee` ustunlarini qo'shadi;
  - `payments` (o'quvchilar to'lovlari va qarzdorlik), `teacher_accounts` va `teacher_sessions` (ustozlar kabineti) jadvallarini yaratadi;
  - `groups` jadvalidagi `teacher_id` ni har ikki bo'limdagi ustozlarga moslashtiradi;
  - `news` jadvali va RLS qoidalarini yaratadi;
  - `check_attendance` va ustozlar kabineti RPC funksiyalarini yaratadi/yangilaydi hamda mavjud ustozlar uchun boshlang'ich loginlar yaratadi (boshlang'ich parol: `ustoz123`, keyin Admin panel → *Ustozlar kabineti* bo'limidan o'zgartiriladi).

---

### Ustozlar kabineti (`/teacher/`):
- Ustozlar `teacher/` manzilidan shaxsiy login va paroli bilan kirib, faqat o'z guruhlaridagi o'quvchilar davomatini belgilashlari mumkin.
- Barcha login/parol berish, o'zgartirish, bloklash va yangi fan/ustoz qo'shish ishlari Admin panel → **Ustozlar kabineti** bo'limida amalga oshiriladi.

---

### CRM va Guruhlar ish tartibi:
1. **Kurs** → **Guruh** (kurs, ustoz, muddat, dars kunlari tanlanadi). Ustoz ro'yxatida ham *Ustozlar*, ham *Ustozlar davomati* bo'limidagi mutaxassislar chiqadi.
2. Guruhga o'quvchi qo'shish → **Davomat olish**.
3. Tugash sanasidan keyingi kuni guruh avtomatik yakunlanadi va har bir o'quvchiga sertifikat *"Tasdiqlash kutilmoqda"* holatida yaratiladi.
4. *Sertifikatlar* bo'limida tasdiqlangach sertifikat faollashadi (QR kod orqali tekshiriladi, familiya-ism va kurs nomi bilan PDF/PNG yuklab olinadi).
