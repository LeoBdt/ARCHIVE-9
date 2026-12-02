import { useQuery } from "@tanstack/react-query";
import { getJson, type ErrorGroup, type TechniqueView, type Viewer } from "./api.ts";
import type { PixelIconName } from "./components/PixelIcon.tsx";

/** Things that wait for someone: only these get a number in the menu. */
export type Badge = "errors" | "notes" | "tidy";

export interface NavLinkItem {
  to: string;
  label: string;
  badge?: Badge;
  ownerOnly?: boolean;
  icon?: PixelIconName;
  /** Starts a new group in the second bar, after a separator. */
  apart?: boolean;
}

export interface NavItem extends NavLinkItem {
  subs?: NavLinkItem[];
}

export interface NavGroup {
  label: string | null;
  admin?: boolean;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  { label: null, items: [{ to: "/accueil", label: "Accueil" }] },
  {
    label: "Vous",
    items: [
      { to: "/dossiers", label: "Dossiers" },
      { to: "/relations", label: "Relations" },
    ],
  },
  {
    label: "Moi",
    items: [
      { to: "/esprit", label: "Esprit" },
      { to: "/skills", label: "Skills" },
      {
        to: "/journal",
        label: "Journal",
        subs: [
          { to: "/journal", label: "Mes réponses" },
          { to: "/journal/appris", label: "Ce que j'ai appris" },
          { to: "/journal/actions", label: "Mes actions" },
        ],
      },
    ],
  },
  {
    label: "Sous le capot",
    items: [
      {
        to: "/systeme",
        label: "Système",
        subs: [
          { to: "/systeme", label: "Coûts et tokens" },
          { to: "/systeme/tri", label: "Tri" },
          { to: "/systeme/erreurs", label: "Erreurs", badge: "errors" },
          { to: "/systeme/versions", label: "Versions" },
        ],
      },
    ],
  },
  {
    label: "Admin",
    admin: true,
    items: [
      { to: "/admin", label: "Réglages", icon: "settings" },
      { to: "/admin/acces", label: "Accès", ownerOnly: true, icon: "access" },
      { to: "/admin/carnet", label: "Mon carnet", badge: "notes", icon: "notebook", apart: true },
      { to: "/admin/rangement", label: "Rangement", badge: "tidy", icon: "tidy" },
      { to: "/admin/tiroirs", label: "Tiroirs", icon: "drawers" },
      { to: "/admin/stockage", label: "Stockage", icon: "storage" },
      { to: "/admin/direct", label: "Le direct", icon: "live", apart: true },
    ],
  },
];

export const ARCHIVES: NavItem = { to: "/archives", label: "Archives" };

/** The menu this viewer gets: no admin group for members, no Accès for admins who aren't the owner. */
export function navFor(viewer: Viewer): NavGroup[] {
  return NAV.filter((g) => !g.admin || viewer.isAdmin).map((g) => ({ ...g, items: g.items.filter((i) => !i.ownerOnly || viewer.isOwner) }));
}

export interface Here {
  group: NavGroup | null;
  item: NavItem | null;
  sub: NavLinkItem | null;
}

const matches = (to: string, path: string) => (to === "/" ? path === "/" : path === to || path.startsWith(`${to}/`));

/** Where a path sits in the menu: the most specific link wins (/admin/acces over /admin). */
export function locate(path: string, groups: NavGroup[]): Here {
  if (matches(ARCHIVES.to, path)) return { group: null, item: ARCHIVES, sub: null };
  let best: Here = { group: null, item: null, sub: null };
  let length = -1;
  for (const group of groups) {
    for (const item of group.items) {
      if (matches(item.to, path) && item.to.length > length) {
        best = { group, item, sub: null };
        length = item.to.length;
      }
      for (const sub of item.subs ?? []) {
        if (path === sub.to && sub.to.length >= length) {
          best = { group, item, sub };
          length = sub.to.length;
        }
      }
    }
  }
  if (best.item?.subs && !best.sub) best = { ...best, sub: best.item.subs[0] ?? null };
  return best;
}

/** Every page and sub-page, for the search box. */
export function allPages(groups: NavGroup[]): { to: string; label: string; trail: string }[] {
  const pages = [{ to: ARCHIVES.to, label: ARCHIVES.label, trail: "Archives" }];
  for (const g of groups) {
    for (const item of g.items) {
      const trail = [g.label, item.label].filter(Boolean).join(" › ");
      if (!item.subs) pages.push({ to: item.to, label: item.label, trail });
      for (const sub of item.subs ?? []) pages.push({ to: sub.to, label: sub.label, trail: `${trail} › ${sub.label}` });
      if (item.subs) pages.push({ to: item.to, label: item.label, trail });
    }
  }
  return pages;
}

export const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function useBadges(viewer: Viewer): Record<Badge, number> {
  const errors = useQuery({ queryKey: ["journal", "errors"], queryFn: () => getJson<ErrorGroup[]>("/api/journal/errors"), refetchInterval: 60_000 });
  const technique = useQuery({ queryKey: ["technique"], queryFn: () => getJson<TechniqueView>("/api/technique"), refetchInterval: 60_000, enabled: viewer.isAdmin });
  return {
    errors: errors.data?.filter((g) => !g.next).length ?? 0,
    notes: technique.data?.notes.filter((n) => n.status === "open").length ?? 0,
    tidy: technique.data?.operations.filter((o) => o.status === "planned").length ?? 0,
  };
}
