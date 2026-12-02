# TIER LIST COCKTAIL — IBA OFFICIAL COCKTAILS

Web xếp tier list **102 ly cocktail chính thức của IBA** (Hiệp hội Bartender Quốc tế), chia thành 3 dòng giống trên
[iba-world.com](https://iba-world.com/cocktails/all-cocktails/):

| Dòng | Số ly | Ý nghĩa |
|---|---|---|
| [The Unforgettables](https://iba-world.com/cocktails/the-unforgettables/) | 34 | Những ly bất hủ, đa số trước thập niên 1950 |
| [Contemporary Classics](https://iba-world.com/cocktails/the-contemporary/) | 34 | Kinh điển đương đại |
| [New Era](https://iba-world.com/cocktails/the-new-era/) | 34 | Thời đại mới, nhiều ly ra đời sau năm 2000 |

Cách chơi giống bản Tier List Nhạc Ngọt: rút từng ly, xem, rồi xếp vào 5 hạng **CẠN LY / GỌI LẠI / ĐƯỢC ĐẤY / TẠM ỔN / NHẠT**.
Mỗi lần xếp được lưu lại, kèm nhật ký từng thao tác.

## Mỗi ly hiển thị gì

Giao diện tiếng Anh, tối giản kiểu slow bar.

- **Trên quầy (ly vừa rút):** ảnh của IBA, tên ly, dòng IBA, rượu nền (Base), năm (Born), nơi ra đời (Origin) và mô tả ngắn.
- **Trên bảng:** thẻ có ảnh, tên ly và rượu nền. Nút **Compact / Full** đổi sang thẻ lớn có thêm mô tả ngắn.
- **Khung thông tin (nút More):** rê chuột **hoặc bấm** vào nút More hay bất kỳ thẻ ly nào trên bảng. Khung thiết kế như cửa sổ tin nhắn:
  ảnh lớn, giới thiệu và hương vị, công thức IBA (nguyên văn), câu chuyện đằng sau ly rượu, hạng bạn đang xếp, link IBA, video và lượt xem.
  Mở bằng rê chuột thì rời chuột là đóng; mở bằng bấm thì khung đứng yên, bấm lại hoặc `Esc` để đóng. Trên điện thoại khung trượt lên từ đáy.

## Chạy local

```bash
node server.js
```

Mở **http://localhost:5174**. Không cần `npm install` (cần Node.js 18+). Đổi cổng: `PORT=8080 node server.js`. Bật mật khẩu: `APP_PASSWORD=matkhau node server.js`.

Khi chạy local, mỗi lần xếp lưu ở `data/sessions/<id>.json` (kèm bản `.md` dễ đọc) và nhật ký ở `data/logs/<id>.jsonl`. Các file này không được đưa lên Git.

## Deploy lên Cloudflare (không cần tên miền)

Repo chạy được theo cả hai kiểu project của Cloudflare. Cloudflare hiện mặc định tạo **Worker**, nên dùng cách A.

### A. Cloudflare Workers (`npx wrangler deploy`)

Cấu hình nằm sẵn trong `wrangler.jsonc` (web tĩnh `public/`, API `worker.js`, database D1 biến `DB`).

1. **Workers & Pages → Create → Import a repository**, chọn repo này, rồi điền:
   - Project name: `tier-list-iba-classic-cocktail` (phải trùng `"name"` trong `wrangler.jsonc`; đặt tên khác thì sửa cả file đó)
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
   - Root directory: **để trống** (gốc repo). Đây không phải ô chọn nhánh.
2. Nhánh deploy chọn ở **Settings → Build → Branch control** (chọn `main`).
3. **Database:** đã khai báo trong `wrangler.jsonc` (biến `DB` → D1 `tierlist-iba-cocktail`). Deploy vào tài khoản khác thì sửa `database_id` cho khớp, hoặc xoá dòng `database_id` để wrangler tự tạo database mới ở lần deploy đầu. Web tự tạo bảng ở lần chạy đầu.
4. **Đặt mật khẩu (nên làm):** **Settings → Variables and Secrets → Add**, kiểu *Secret*, tên `APP_PASSWORD`.
   Nếu không đặt, ai có link cũng xem và sửa được tier list của bạn.

Xong. Web chạy ở `https://tier-list-iba-classic-cocktail.<tên-tài-khoản>.workers.dev`, và mỗi lần push lên nhánh đã chọn Cloudflare tự deploy lại.

### B. Cloudflare Pages

1. **Storage & Databases → D1 SQL Database → Create**, đặt tên `tierlist-iba-cocktail`.
2. **Workers & Pages → Create → Pages → Connect to Git**, chọn repo này: Framework preset `None`, Build command `npm run build`, Build output directory `public`.
3. Vào project → **Settings → Bindings → Add → D1 database**, Variable name `DB`, chọn database vừa tạo.
4. Đặt secret `APP_PASSWORD` như trên, rồi **Deployments → Retry deployment**.

Web chạy ở `https://<ten-project>.pages.dev`. Kiểu Pages dùng `functions/api/[[path]].js` thay cho `worker.js`.

**Chuyển các lần xếp trên máy lên cloud:** mở web online → Menu → **📥 Khôi phục từ file**, chọn các file trong `data/sessions/`,
hoặc chạy `node scripts/sync-to-cloud.mjs https://<địa-chỉ-web> <matkhau>` (thêm `--list` để đẩy cả tiêu đề, các hạng đã sửa).

## Cách chơi

1. Bấm **Draw a drink** (hoặc `Space`). Luôn rút ngẫu nhiên.
2. Rê chuột hoặc bấm **More** để xem công thức và câu chuyện.
3. Bấm vào một hàng trên bảng (hàng sáng lên, ghi "Rank here") để xếp ly. Hoặc kéo thả, hoặc phím số.
   Chưa uống ly đó bao giờ thì bấm **Not tried**; muốn rút ly khác thì bấm **Later**.

Thanh dưới quầy chỉ có 3 nút: **Draw a drink**, **Undo**, **Menu**.
Menu gồm: New ranking · History · Choose drinks (bỏ tick dòng, rượu nền hoặc từng ly không muốn xếp) · Title & tiers · Download results · Back up · Restore.
Bấm vào tiêu đề, tên hạng hoặc tên lần xếp để sửa chữ. Ô để trống thì không hiện gì.

Phím tắt (chỉ những phím dễ đoán): `Space` rút ly / mở thông tin ly · `1`–`9` xếp vào hạng · `Ctrl+Z` (Mac: `Cmd+Z`) hoàn tác · `Esc` đóng.
Phím tắt đọc theo vị trí phím, nên vẫn chạy khi đang bật bộ gõ tiếng Việt (Telex / Unikey).

## Dữ liệu

`data/cocktails.json` chứa toàn bộ 102 ly, mỗi ly gồm:

| Trường | Nguồn |
|---|---|
| `name`, `category`, `iba.ingredients`, `iba.method`, `iba.garnish`, `iba.note`, `iba.views`, `iba.video`, ảnh | Lấy từ iba-world.com (tháng 12/2026) |
| `base` (rượu nền), `spirit` (nhóm rượu để lọc), `year`, `origin`, `creator`, `taste`, `short`, `story` | Viết thêm bằng tiếng Việt |

Ảnh nằm ở `public/img/cocktails/`, đã được cắt về cùng khung 4:5 (480×600): bỏ bớt khoảng đen phía trên, ly rượu nằm giữa khung và chiếm khoảng 3/4 chiều cao. Việc cắt do `scripts/crop-images.py` tự tìm vị trí ly trong ảnh gốc của IBA (cần Pillow + numpy). Nếu ảnh trong repo lỗi, web tự dùng ảnh gốc trên IBA.
Với những ly mà các nguồn lịch sử còn tranh cãi (Margarita, Bloody Mary, Illegal…), câu chuyện ghi rõ các thuyết khác nhau thay vì chọn một.

- **Sửa mô tả, câu chuyện:** sửa `data/cocktails.json`, rồi chạy `npm run build` (hoặc khởi động lại `node server.js`, server tự build).
- **Cập nhật theo IBA:** `npm run fetch-iba` tải lại công thức, lượt xem, video từ iba-world.com mà không đụng phần tiếng Việt.
  Thêm `-- --images` để tải ảnh cho ly mới. Nếu IBA thêm ly mới, script sẽ báo để bạn điền phần tiếng Việt.
  Ảnh mới tải về là ảnh gốc 2:3; muốn cùng khung với các ảnh khác thì cắt lại: đặt ảnh gốc vào một thư mục riêng rồi chạy `python3 scripts/crop-images.py <thư-mục-đó>`.

Ảnh, công thức và video thuộc về [International Bartenders Association](https://iba-world.com).

## Cấu trúc code

```
public/                giao diện (HTML, CSS, JS, hoa văn nền, ảnh cocktail)
public/cocktails.json  dữ liệu 102 ly cho trình duyệt (tự sinh)
lib/core.js            logic chung: danh sách ly đang tính, xuất Markdown
lib/api.js             API /api/* (chuẩn Request/Response, dùng chung Node & Cloudflare)
lib/store-fs.js        lưu vào thư mục data/ (chạy local)
lib/store-d1.js        lưu vào Cloudflare D1 (tự tạo bảng)
lib/seed-data.js       tiêu đề, các hạng + tên ly đóng gói sẵn (tự sinh, đừng sửa tay)
worker.js              Cloudflare Worker (API + file tĩnh), cấu hình trong wrangler.jsonc
functions/api/         Cloudflare Pages Function (khi deploy kiểu Pages)
server.js              server Node cho chạy local
scripts/               build-seed (đóng gói), fetch-iba (cập nhật từ IBA), sync-to-cloud
data/cocktails.json    dữ liệu gốc 102 ly
data/lists/            tiêu đề, các hạng mặc định
```
