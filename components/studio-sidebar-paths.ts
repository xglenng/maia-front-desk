export function hasStudioSidebar(path: string) {
  return path === '/settings' || path.startsWith('/settings/')
    || path === '/items' || path === '/checkout' || path === '/transactions'
    || path === '/channels' || path === '/waivers' || path.startsWith('/waivers/');
}
