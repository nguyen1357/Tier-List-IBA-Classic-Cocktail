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

- **Trên quầy (ly vừa rút):** ảnh minh hoạ của IBA, tên ly, dòng IBA, rượu nền, năm và nơi ra đời, mô tả ngắn 1–2 dòng.
- **Trên bảng:** thẻ có ảnh, tên ly và rượu nền. Nút **Gọn / Đầy đủ** (phím `V`) đổi sang thẻ lớn có thêm dòng IBA và mô tả ngắn.
- **Khung thông tin mở rộng:** chỉ cần **rê chuột** (không bấm) vào một ly ở bất kỳ đâu (trên bảng, nút ⓘ trên quầy, danh sách chọn ly, Quầy bar)
  là hiện một khung thiết kế như cửa sổ tin nhắn, gồm:
  1. Ảnh lớn của ly.
  2. Giới thiệu, hương vị, dòng IBA, rượu nền, năm, nơi ra đời, người tạo.
  3. **Công thức IBA**: nguyên liệu, cách pha, trang trí, ghi chú (nguyên văn từ IBA).
  4. **Câu chuyện đằng sau ly rượu** (tiếng Việt).
  5. Hạng bạn đang xếp ly đó (nếu có), link trang IBA, video pha chế của IBA và lượt xem trên IBA.

  Rê chuột vào trong khung để cuộn đọc tiếp; rời chuột ra là khung tự đóng. Trên điện thoại bấm nút ⓘ (khung hiện từ đáy màn hình).
  Phím `I` hoặc `Space` mở / đóng khung của ly đang trên quầy.

## Chạy local

```bash
node server.js
```

Mở **http://localhost:5174**. Không cần `npm install` (cần Node.js 18+). Đổi cổng: `PORT=8080 node server.js`. Bật mật khẩu: `APP_PASSWORD=matkhau node server.js`.

Khi chạy local, mỗi lần xếp lưu ở `data/sessions/<id>.json` (kèm bản `.md` dễ đọc) và nhật ký ở `data/logs/<id>.jsonl`. Các file này không được đưa lên Git.

## Deploy lên Cloudflare Pages (không cần tên miền)

Giống bản Tier List Nhạc, chỉ khác là repo này **không có `wrangler.toml`**, nên database được gắn trong giao diện Cloudflare:

1. Đăng nhập [dash.cloudflare.com](https://dash.cloudflare.com).
2. **Tạo database:** **Storage & Databases → D1 SQL Database → Create**, đặt tên ví dụ `tierlist-cocktail`. Không cần tạo bảng, web tự tạo ở lần chạy đầu.
3. **Tạo project:** **Workers & Pages → Create → Pages → Connect to Git**, chọn repo này, rồi điền:
   - Framework preset: `None`
   - Build command: `npm run build`
   - Build output directory: `public`

   Bấm **Save and Deploy**.
4. **Gắn database:** vào project → **Settings → Bindings → Add → D1 database**, Variable name là `DB`, chọn database vừa tạo.
5. **Đặt mật khẩu (nên làm):** **Settings → Variables and Secrets → Add**, kiểu *Secret*, tên `APP_PASSWORD`.
   Nếu không đặt, ai có link cũng xem và sửa được tier list của bạn.
6. Vào **Deployments → Retry deployment** (hoặc push một commit mới) để bước 4 và 5 có hiệu lực.

Xong. Web chạy ở `https://<ten-project>.pages.dev`, và mỗi lần push lên nhánh chính Cloudflare tự deploy lại.

**Chuyển các lần xếp trên máy lên cloud:** mở web online → Menu → **📥 Khôi phục từ file**, chọn các file trong `data/sessions/`,
hoặc chạy `node scripts/sync-to-cloud.mjs https://<ten-project>.pages.dev <matkhau>` (thêm `--list` để đẩy cả tiêu đề, các hạng đã sửa).

## Cách chơi

1. Bấm **🎲 Rút ly** (hoặc Space).
2. Rê chuột vào ly để xem công thức và câu chuyện.
3. Bấm vào một hạng để xếp ly. Chưa uống ly đó bao giờ thì bấm **Chưa thử** (phím `X`).

- **Ngẫu nhiên (nút 🔀 bật):** rút một ly bất kỳ.
- **Theo nhóm (nút 🔀 tắt):** rút lần lượt từng nhóm (thứ tự nhóm ngẫu nhiên, trong nhóm theo ABC). Nhóm theo **dòng IBA** hoặc **rượu nền**, đổi trong Quầy bar.
- **Quầy bar (nút 🍸, phím `F`):** bỏ tick dòng, loại rượu nền hoặc từng ly không muốn xếp lượt này, ví dụ chỉ xếp các ly gin.
- **Chọn ly (phím `L`, hoặc bấm đúp vào quầy):** tìm theo tên, rượu nền, cả nguyên liệu (thử gõ “chartreuse”).
- **Vote (phím `T`):** cả bàn bấm phiếu cho từng hạng, có đồng hồ đếm ngược.
- Kéo thẻ trên bảng để đổi hạng, chuột phải vào thẻ để đưa ly lên quầy xem lại, bấm vào tiêu đề hoặc tên hạng để sửa chữ.
- **Menu → Quản lý ly:** xoá ly khỏi danh sách (khôi phục lại được).

Phím tắt: `Space` rút ly / mở thông tin · `N` rút ly (`Shift+N` để sau) · `1`–`9` xếp hạng · `X` chưa thử · `Z` hoàn tác · `I` thông tin · `O` mở trang IBA ·
`S` bật/tắt ngẫu nhiên · `L` chọn ly · `F` Quầy bar · `V` kiểu thẻ · `T` vote · `E` sửa hạng · `M` menu · `C` cách chơi.

## Dữ liệu

`data/cocktails.json` chứa toàn bộ 102 ly, mỗi ly gồm:

| Trường | Nguồn |
|---|---|
| `name`, `category`, `iba.ingredients`, `iba.method`, `iba.garnish`, `iba.note`, `iba.views`, `iba.video`, ảnh | Lấy từ iba-world.com (tháng 12/2026) |
| `base` (rượu nền), `spirit` (nhóm rượu để lọc), `year`, `origin`, `creator`, `taste`, `short`, `story` | Viết thêm bằng tiếng Việt |

Ảnh nằm ở `public/img/cocktails/` (thu nhỏ còn 480px để tải nhanh). Nếu ảnh trong repo lỗi, web tự dùng ảnh gốc trên IBA.
Với những ly mà các nguồn lịch sử còn tranh cãi (Margarita, Bloody Mary, Illegal…), câu chuyện ghi rõ các thuyết khác nhau thay vì chọn một.

- **Sửa mô tả, câu chuyện:** sửa `data/cocktails.json`, rồi chạy `npm run build` (hoặc khởi động lại `node server.js`, server tự build).
- **Cập nhật theo IBA:** `npm run fetch-iba` tải lại công thức, lượt xem, video từ iba-world.com mà không đụng phần tiếng Việt.
  Thêm `-- --images` để tải ảnh cho ly mới. Nếu IBA thêm ly mới, script sẽ báo để bạn điền phần tiếng Việt.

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
functions/api/         Cloudflare Pages Function
server.js              server Node cho chạy local
scripts/               build-seed (đóng gói), fetch-iba (cập nhật từ IBA), sync-to-cloud
data/cocktails.json    dữ liệu gốc 102 ly
data/lists/            tiêu đề, các hạng mặc định
```
