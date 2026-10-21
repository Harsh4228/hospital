import { Building2, Hash, Home, Layers, Percent, ReceiptText, ScrollText, ShieldCheck, Users, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  // Shown only to roles with this permission. Omit for everyone.
  permission?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

// Sidebar groups follow the design system: by when staff use them (Today, Clinical, Admin).
// Each module adds its links here as it is built.
export const NAVIGATION: NavGroup[] = [
  {
    label: "Today",
    items: [{ href: "/", label: "Home", icon: Home }],
  },
  {
    label: "Admin",
    items: [
      { href: "/settings/hospital", label: "Hospital profile", icon: Building2 },
      { href: "/settings/departments", label: "Departments", icon: Layers, permission: "settings.read" },
      { href: "/settings/services", label: "Services and prices", icon: ReceiptText, permission: "settings.read" },
      { href: "/settings/taxes", label: "Taxes", icon: Percent, permission: "settings.read" },
      { href: "/settings/id-formats", label: "ID formats", icon: Hash, permission: "settings.read" },
      { href: "/settings/users", label: "Users", icon: Users, permission: "users.read" },
      { href: "/settings/roles", label: "Roles and permissions", icon: ShieldCheck, permission: "roles.read" },
      { href: "/settings/audit-log", label: "Audit log", icon: ScrollText, permission: "audit.read" },
    ],
  },
];
