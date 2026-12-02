/*
 * Cloudflare Worker (khi deploy bằng `npx wrangler deploy`, xem wrangler.jsonc):
 *   /api/*   -> API dùng chung (lib/api.js), lưu vào D1 (biến DB)
 *   còn lại  -> file tĩnh trong public/ (biến ASSETS)
 * Tuỳ chọn: secret APP_PASSWORD để bật mật khẩu.
 * (Nếu deploy bằng Cloudflare Pages thì functions/api/[[path]].js lo phần API thay cho file này.)
 */
import { handleApi } from './lib/api.js';
import { d1Store } from './lib/store-d1.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (!env.DB) {
      return new Response(JSON.stringify({
        error: 'Chưa gắn D1 database. Kiểm tra d1_databases trong wrangler.jsonc (binding = DB) rồi deploy lại.',
      }), { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    }
    return handleApi(request, d1Store(env.DB), { password: env.APP_PASSWORD || '' });
  },
};
