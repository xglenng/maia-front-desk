export function hasStudioSidebar(path: string) {
  return path === '/settings' || path.startsWith('/settings/')
    || path === '/invoices' || path.startsWith('/invoices/')
    || path === '/channels' || path === '/waivers' || path.startsWith('/waivers/');
}
