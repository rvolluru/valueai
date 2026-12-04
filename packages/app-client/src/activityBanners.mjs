// Bounded foreground presentation only. Durable notification history is separate.
export function enqueueActivityBanner(queue, banner) {
  if (!banner?.title) return queue;
  const key = `${banner.title}\n${banner.message || ''}`;
  if (queue.some(item => item.key === key)) return queue;
  const next = {...banner, key};
  return queue.length < 3 ? [...queue, next] : [queue[0], queue[queue.length - 1], next];
}
export function dismissActivityBanner(queue) { return queue.slice(1); }
