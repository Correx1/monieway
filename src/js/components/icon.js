import {
  createElement,
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Award,
  BarChart2,
  Bell,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Home,
  Info,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  Moon,
  MoreVertical,
  PanelLeft,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Scale,
  Search,
  Settings,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
  Unlock,
  Upload,
  User,
  Users,
  Wallet,
  X,
  XCircle
} from 'lucide';

const ICON_MAP = {
  'alert-circle': AlertCircle,
  'alert-triangle': AlertTriangle,
  'arrow-down': ArrowDown,
  'arrow-right': ArrowRight,
  'arrow-up': ArrowUp,
  'arrow-up-down': ArrowUpDown,
  'arrow-up-right': ArrowUpRight,
  award: Award,
  'bar-chart-2': BarChart2,
  bell: Bell,
  'book-open': BookOpen,
  calendar: Calendar,
  check: Check,
  'check-circle-2': CheckCircle2,
  'check-square': CheckSquare,
  'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'chevrons-up-down': ChevronsUpDown,
  copy: Copy,
  download: Download,
  eye: Eye,
  'eye-off': EyeOff,
  'file-text': FileText,
  home: Home,
  info: Info,
  'layout-grid': LayoutGrid,
  lock: Lock,
  'log-out': LogOut,
  menu: Menu,
  moon: Moon,
  'more-vertical': MoreVertical,
  'panel-left': PanelLeft,
  pencil: Pencil,
  plus: Plus,
  printer: Printer,
  'qr-code': QrCode,
  'refresh-cw': RefreshCw,
  scale: Scale,
  search: Search,
  settings: Settings,
  shield: Shield,
  'sliders-horizontal': SlidersHorizontal,
  sun: Sun,
  'trash-2': Trash2,
  unlock: Unlock,
  upload: Upload,
  user: User,
  users: Users,
  wallet: Wallet,
  x: X,
  'x-circle': XCircle
};

/**
 * Render an inline Lucide SVG icon node.
 * @param {string} name Kebab-case icon name (e.g. 'more-vertical', 'search')
 * @param {{ size?: number, className?: string, strokeWidth?: number, label?: string }} [opts]
 * @returns {SVGElement}
 */
export function renderIcon(name, { size = 16, className = '', strokeWidth = 1.75, label = '' } = {}) {
  const iconNode = ICON_MAP[name];
  if (!iconNode) {
    const fallback = document.createElement('span');
    fallback.className = className;
    fallback.setAttribute('aria-hidden', 'true');
    return fallback;
  }

  const svg = createElement(iconNode, {
    width: size,
    height: size,
    'stroke-width': strokeWidth,
    class: `shrink-0 ${className}`.trim()
  });

  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }

  return svg;
}
