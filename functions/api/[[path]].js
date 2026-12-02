/*
 * Cloudflare Pages Function: xử lý mọi request /api/*.
 * Cần gắn D1 database với tên biến (binding) là DB.
 * Tuỳ chọn: biến môi trường APP_PASSWORD để bật mật khẩu.
 */
import { handleApi } from '../../lib/api.js';
import { d1Store } from '../../lib/store-d1.js';

export async function onRequest({ request, env }) {
  if (!env.DB) {
    return new Response(JSON.stringify({
      error: 'No D1 database bound. In Cloudflare: Pages project → Settings → Bindings → add a D1 database with variable name DB, then redeploy.',
    }), { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  }
  return handleApi(request, d1Store(env.DB), { password: env.APP_PASSWORD || '' });
}
