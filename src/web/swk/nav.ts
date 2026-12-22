import type { LucideIcon } from 'lucide-react'
import {
  BadgeCheck,
  Banknote,
  BarChart3,
  Brain,
  Briefcase,
  Building,
  Building2,
  Calculator,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CheckCheck,
  Clapperboard,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Contact,
  Crown,
  Database,
  DatabaseBackup,
  Landmark as DevIcon,
  FileBarChart,
  FileCheck,
  FileCode2,
  FileInput,
  FilePen,
  FileSignature,
  FileSpreadsheet,
  FileStack,
  Flame,
  FolderKanban,
  FolderLock,
  Gauge,
  Gavel,
  Globe,
  Globe2,
  GraduationCap,
  HandCoins,
  Handshake,
  History,
  Home,
  IdCard,
  KanbanSquare,
  KeyRound,
  Languages,
  LayoutDashboard,
  LayoutList,
  LineChart,
  Link2,
  ListChecks,
  Mail,
  Map,
  MapPinned,
  Megaphone,
  MessageCircle,
  Navigation,
  Palette,
  Percent,
  PhoneCall,
  Plane,
  Plug,
  QrCode,
  Radio,
  Receipt,
  ReceiptText,
  Rocket,
  Scale,
  ScanText,
  ScrollText,
  Search,
  Settings,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  ShieldHalf,
  Smartphone,
  Sparkles,
  SquareCheckBig,
  Table2,
  Target,
  TriangleAlert,
  Trophy,
  UserPlus,
  UserRoundCog,
  Users,
  UsersRound,
  Wallet,
  Wrench,
  Zap,
} from 'lucide-react'
import * as menu from '@shared/os-menu'

export { LAUNCHER_CATEGORIES, LOCKED_ITEMS, LOCKED_SECTIONS, SWK_CORE_SUITE_KEYS, getNavLayout, isAdminOnlyItem, isNavItemVisible, setNavLayout } from '@shared/os-menu'
export type { AppTone, CustomListMeta, LauncherCategory, NavAccessUser, NavLayout } from '@shared/os-menu'

/** The shared OS menu (src/shared/os-menu.ts) with its icon names turned into components. */
const ICONS: Record<string, LucideIcon> = { BadgeCheck, Banknote, BarChart3, Brain, Briefcase, Building, Building2, Calculator, CalendarCheck, CalendarClock, CalendarDays, CheckCheck, Clapperboard, ClipboardCheck, ClipboardList, Clock, Contact, Crown, Database, DatabaseBackup, DevIcon, FileBarChart, FileCheck, FileCode2, FileInput, FilePen, FileSignature, FileSpreadsheet, FileStack, Flame, FolderKanban, FolderLock, Gauge, Gavel, Globe, Globe2, GraduationCap, HandCoins, Handshake, History, Home, IdCard, KanbanSquare, KeyRound, Languages, LayoutDashboard, LayoutList, LineChart, Link2, ListChecks, Mail, Map, MapPinned, Megaphone, MessageCircle, Navigation, Palette, Percent, PhoneCall, Plane, Plug, QrCode, Radio, Receipt, ReceiptText, Rocket, Scale, ScanText, ScrollText, Search, Settings, Settings2, ShieldAlert, ShieldCheck, ShieldHalf, Smartphone, Sparkles, SquareCheckBig, Table2, Target, TriangleAlert, Trophy, UserPlus, UserRoundCog, Users, UsersRound, Wallet, Wrench, Zap }
type WithIcon<T> = Omit<T, 'icon'> & { icon: LucideIcon }
export type NavItem = WithIcon<menu.NavItem>
export type NavSection = Omit<menu.NavSection, 'items'> & { items: NavItem[] }
export type LauncherApp = WithIcon<Omit<menu.LauncherApp, 'items'>> & { items: NavItem[] }

const draw = <T extends { icon: string }>(x: T): WithIcon<T> => ({ ...x, icon: ICONS[x.icon] ?? LayoutList })
const drawItems = <T extends { items: menu.NavItem[] }>(x: T) => ({ ...x, items: x.items.map(draw) })

export const SWK_NAV: NavSection[] = menu.SWK_NAV.map(drawItems)
export const APP_META = Object.fromEntries(Object.entries(menu.APP_META).map(([k, v]) => [k, draw(v)]))
export const QUICK_CREATE = menu.QUICK_CREATE.map(draw)
export const navSections = (): NavSection[] => menu.navSections().map(drawItems)
export const launcherApps = (...a: Parameters<typeof menu.launcherApps>): LauncherApp[] => menu.launcherApps(...a).map(x => draw(drawItems(x)))
export function findNav(pathname: string, search = ''): { section: NavSection; item: NavItem } | null {
  const hit = menu.findNav(pathname, search)
  return hit && { section: drawItems(hit.section), item: draw(hit.item) }
}

const RECENT_KEY = 'swk.recent'
export function clearRecentVisits() {
  try { localStorage.removeItem(RECENT_KEY) } catch { /* ignore */ }
}
export function rememberVisit(pathname: string, search = '') {
  const hit = findNav(pathname, search)
  if (!hit) return
  try {
    const list: string[] = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
    localStorage.setItem(RECENT_KEY, JSON.stringify([hit.item.to, ...list.filter(t => t !== hit.item.to)].slice(0, 8)))
  } catch { /* ignore */ }
}
export function recentItems(can: (module: string, action?: 'view') => boolean, limit = 4, user?: menu.NavAccessUser): (NavItem & { section: string })[] {
  let list: string[] = []
  try { list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') } catch { /* ignore */ }
  const all = navSections().flatMap(s => s.items.map(i => ({ ...i, section: s.label })))
  return list
    .map(to => all.find(i => i.to === to))
    .filter((i): i is NavItem & { section: string } => Boolean(i && menu.isNavItemVisible(i, can, user)))
    .slice(0, limit)
}
