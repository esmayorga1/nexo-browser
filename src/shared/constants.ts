export const APP_NAME = 'Nexo'

export const INTERNAL_NEWTAB_URL = 'nexo://newtab'

export const DEFAULT_PROFILE_ID = 'default'
export const DEFAULT_PROFILE_NAME = 'Personal'
export const DEFAULT_PROFILE_ACCENT = '#2563eb'
export const DEFAULT_PROFILE_THEME = 'light' as const
export const DEFAULT_SEARCH_ENGINE_ID = 'google' as const

export const MAX_PROFILES = 20
export const MAX_WORKSPACES_PER_PROFILE = 12
export const MAX_GROUPS_PER_WORKSPACE = 20
export const MAX_HISTORY_ENTRIES = 2000
export const MAX_BOOKMARKS_PER_PROFILE = 2000
export const MAX_TOOL_CATEGORIES_PER_PROFILE = 50
export const MAX_TOOLS_PER_PROFILE = 1000
export const MAX_QUICK_LINKS_PER_PROFILE = 12
export const MAX_DOWNLOAD_RECORDS = 200

export const DEFAULT_QUICK_LINKS = [
  {
    id: 'ql-google',
    name: 'Google',
    description: 'Buscador web',
    url: 'https://www.google.com/',
    color: '#2563eb',
    favicon: 'https://www.google.com/favicon.ico'
  },
  {
    id: 'ql-wikipedia',
    name: 'Wikipedia',
    description: 'Enciclopedia libre',
    url: 'https://es.wikipedia.org/',
    color: '#475569',
    favicon: 'https://es.wikipedia.org/favicon.ico'
  },
  {
    id: 'ql-github',
    name: 'GitHub',
    description: 'Código y proyectos',
    url: 'https://github.com/',
    color: '#7c3aed',
    favicon: 'https://github.com/favicon.ico'
  },
  {
    id: 'ql-mdn',
    name: 'MDN Web Docs',
    description: 'Documentación web',
    url: 'https://developer.mozilla.org/es/',
    color: '#0891b2',
    favicon: 'https://developer.mozilla.org/favicon.ico'
  }
] as const

export const DEFAULT_TOOL_CATEGORIES = [
  { id: 'cat-ia', name: 'Inteligencia Artificial', color: '#2563eb' },
  { id: 'cat-mapas-mentales', name: 'Mapas Mentales', color: '#7c3aed' },
  { id: 'cat-programacion', name: 'Programación', color: '#059669' },
  { id: 'cat-diseno', name: 'Diseño', color: '#db2777' },
  { id: 'cat-productividad', name: 'Productividad', color: '#d97706' }
] as const
export const MAX_CLOSED_TABS_STACK = 20

export const DEFAULT_BOOKMARK_FOLDER = 'Barra de favoritos'

export const MANAGED_PERMISSIONS = [
  'media',
  'geolocation',
  'notifications',
  'clipboard-read',
  'fullscreen'
] as const

export const SEARCH_ENGINES = {
  google: {
    id: 'google',
    name: 'Google',
    searchUrl: 'https://www.google.com/search?q='
  },
  duckduckgo: {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    searchUrl: 'https://duckduckgo.com/?q='
  },
  bing: {
    id: 'bing',
    name: 'Bing',
    searchUrl: 'https://www.bing.com/search?q='
  }
} as const

export const DEFAULT_SEARCH_ENGINE_URL = SEARCH_ENGINES.google.searchUrl

export const PROFILE_ACCENT_COLORS = [
  '#2563eb',
  '#059669',
  '#7c3aed',
  '#d97706',
  '#dc2626',
  '#0891b2',
  '#db2777',
  '#475569'
] as const

export const GROUP_COLORS = [
  '#2563eb',
  '#059669',
  '#7c3aed',
  '#d97706',
  '#dc2626',
  '#0891b2',
  '#db2777',
  '#64748b'
] as const

export const WORKSPACE_ICONS = [
  'layers',
  'briefcase',
  'code',
  'book',
  'compass',
  'sparkles',
  'home',
  'rocket'
] as const

export const PROFILE_PRESETS = [
  {
    name: 'Trabajo',
    accentColor: '#059669',
    theme: 'light' as const,
    searchEngineId: 'google' as const
  },
  {
    name: 'Desarrollo',
    accentColor: '#7c3aed',
    theme: 'dark' as const,
    searchEngineId: 'duckduckgo' as const
  }
] as const

export const DEFAULT_WORKSPACE_ID = 'workspace-general'
export const DEFAULT_WORKSPACE_NAME = 'General'
export const DEFAULT_WORKSPACE_COLOR = '#2563eb'
export const DEFAULT_WORKSPACE_ICON = 'layers' as const

export const SIDEBAR_MIN_WIDTH = 180
export const SIDEBAR_MAX_WIDTH = 380
export const SIDEBAR_DEFAULT_WIDTH = 248
export const TOPBAR_HEIGHT = 48

export const SIDE_PANEL_MIN_WIDTH = 320
export const SIDE_PANEL_MAX_WIDTH = 680
export const SIDE_PANEL_DEFAULT_WIDTH = 420
export const DEFAULT_AUTO_SUSPEND_MINUTES = 30
export const AUTO_SUSPEND_OPTIONS = [0, 10, 15, 30, 60] as const

export const SIDE_PANEL_PRESETS = [
  {
    id: 'gemini',
    label: 'Gemini',
    url: 'https://gemini.google.com/app',
    accentColor: '#2563eb'
  },
  {
    id: 'chatgpt',
    label: 'ChatGPT',
    url: 'https://chatgpt.com/',
    accentColor: '#059669'
  },
  {
    id: 'claude',
    label: 'Claude',
    url: 'https://claude.ai/',
    accentColor: '#d97706'
  },
  {
    id: 'notion',
    label: 'Notion',
    url: 'https://www.notion.so/',
    accentColor: '#475569'
  }
] as const

export const DEFAULT_SIDE_PANEL_URL = SIDE_PANEL_PRESETS[0].url

export const ALLOWED_REMOTE_PROTOCOLS: ReadonlySet<string> = new Set([
  'http:',
  'https:'
])

export const ALLOWED_INTERNAL_URLS: ReadonlySet<string> = new Set([
  INTERNAL_NEWTAB_URL
])

export const BLOCKED_SCHEMES: ReadonlySet<string> = new Set([
  'javascript:',
  'file:',
  'data:',
  'vbscript:',
  'blob:',
  'chrome:',
  'chrome-extension:',
  'devtools:',
  'edge:',
  'view-source:'
])
