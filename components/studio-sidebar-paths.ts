export function hasStudioSidebar(path: string) {
  return path === '/settings' || path.startsWith('/settings/')
    || path === '/channels' || path === '/waivers' || path.startsWith('/waivers/');
}
