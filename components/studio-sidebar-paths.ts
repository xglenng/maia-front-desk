export function hasStudioSidebar(path: string) {
  return path === '/settings' || path.startsWith('/settings/')
    || path === '/invoices' || path.startsWith('/invoices/')
    || path === '/banking' || path === '/inbox'
    || path === '/items' || path === '/checkout' || path === '/transactions'
    || path === '/channels' || path === '/waivers' || path.startsWith('/waivers/');
}
