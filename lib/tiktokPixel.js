/**
 * Fire a TikTok Pixel standard event from anywhere in the app. Safe to call
 * unconditionally - a no-op until TikTokPixel.js has actually loaded ttq (no
 * NEXT_PUBLIC_TIKTOK_PIXEL_ID set, on /admin, or before the script tag runs).
 *
 * Takes the same flat shape the call sites already build for
 * trackMetaEvent() (content_ids, content_type, content_name, value,
 * currency, num_items) and reshapes it into TikTok's own event schema
 * (a `contents` array per line item) - callers don't need to know the two
 * pixels disagree on shape.
 *
 * Pass eventId once the backend also sends this event via TikTok's Events
 * API (not wired up yet - same idea as trackMetaEvent's eventId for Meta's
 * Conversions API), so TikTok can dedupe the browser and server copies.
 */
export function trackTikTokEvent(eventName, params = {}, eventId) {
  if (typeof window === "undefined" || typeof window.ttq?.track !== "function")
    return;
  const { content_ids, content_type, content_name, value, currency, num_items } =
    params;
  const contents = (content_ids || []).map((id) => ({
    content_id: id,
    content_type: content_type || "product",
    ...(content_name ? { content_name } : {}),
  }));
  const payload = {
    contents,
    content_type: content_type || "product",
    value,
    currency,
    quantity: num_items,
  };
  if (eventId) window.ttq.track(eventName, payload, { event_id: eventId });
  else window.ttq.track(eventName, payload);
}
