// Finds a website's link-preview image (the one WhatsApp shows)
export async function findOgImage(pageUrl) {
  try {
    const res = await fetch(pageUrl, {
      headers: { 'User-Agent': 'facebookexternalhit/1.1', Accept: 'text/html' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok || !res.headers.get('content-type')?.includes('text/html')) return null;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let html = '';
    while (html.length < 500_000) {
      const { done, value } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
    }
    reader.cancel().catch(() => {});
    for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
      if (!/(property|name)\s*=\s*["'](og:image|twitter:image)["']/i.test(tag)) continue;
      const content = tag.match(/content\s*=\s*["']([^"']+)["']/i)?.[1];
      if (!content) continue;
      const image = new URL(content.replaceAll('&amp;', '&'), res.url);
      if (image.protocol === 'https:' || image.protocol === 'http:') return image.href;
    }
  } catch {
    // Unreachable or invalid page: the card keeps its text background
  }
  return null;
}
