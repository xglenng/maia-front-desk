const studioSidebarPages = ['/settings', '/invoices', '/checkout', '/inbox', '/items', '/transactions', '/channels', '/waivers'];

export function hasStudioSidebar(path: string) {
  return studioSidebarPages.some(base => path === base || path.startsWith(base + '/'));
}

export function isStudioMorePage(path: string) {
  return hasStudioSidebar(path) && !['/checkout', '/inbox'].some(base => path === base || path.startsWith(base + '/'));
}
