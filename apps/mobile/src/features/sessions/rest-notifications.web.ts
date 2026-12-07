/** Local notifications are not available on the web build. */

export async function configureRestNotifications(): Promise<boolean> {
  return false;
}

export async function scheduleRestNotification(_endsAtMs: number, _body: string): Promise<void> {
  // No-op on web.
}

export async function cancelRestNotification(): Promise<void> {
  // No-op on web.
}
