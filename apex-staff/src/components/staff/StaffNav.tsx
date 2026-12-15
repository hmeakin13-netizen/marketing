"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  /** Section heading the link sits under. */
  group: string;
  /** Only lit on this exact address (for a page that has sub-pages listed beside it). */
  exact?: boolean;
  /** Small count shown beside the label (e.g. questions waiting). */
  badge?: number;
}

export function StaffNav({ items, name, role }: { items: NavItem[]; name: string; role: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const isActive = (i: NavItem) => (i.href === "/" || i.exact ? pathname === i.href : pathname.startsWith(i.href));
  // Sub-pages that are not in the menu (Ad maker activity, desks) still open their parent's section.
  const here =
    items.find(isActive)?.group ??
    items.filter((i) => i.href !== "/" && pathname.startsWith(i.href)).sort((a, b) => b.href.length - a.href.length)[0]?.group ??
    items[0]?.group ??
    "";
  // One section open at a time: the one you are in, or the one you last tapped.
  const [shown, setShown] = useState<string | null>(here);
  useEffect(() => setShown(here), [here]);

  async function logout() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const groups = Array.from(new Set(items.map((i) => i.group)));

  const links = (
    <nav className="flex flex-col gap-1">
      {groups.map((g) => {
        const rows = items.filter((i) => i.group === g);
        const isOpen = shown === g;
        const waiting = rows.reduce((n, i) => n + (i.badge ?? 0), 0);
        return (
          <div key={g}>
            <button
              type="button"
              onClick={() => setShown(isOpen ? null : g)}
              aria-expanded={isOpen}
              className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[15px] font-semibold transition hover:bg-zinc-100 ${g === here ? "text-zinc-900" : "text-zinc-700"}`}
            >
              {g}
              {waiting && !isOpen ? <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-700">{waiting}</span> : null}
              <span className="ml-auto text-xs text-zinc-600">{isOpen ? "▾" : "▸"}</span>
            </button>
            {isOpen ? (
              <div className="mb-2 flex flex-col gap-0.5">
                {rows.map((i) => {
                  const active = isActive(i);
                  return (
                    <Link
                      key={i.href}
                      href={i.href}
                      onClick={() => setOpen(false)}
                      className={`flex items-center gap-3 rounded-xl py-2 pl-6 pr-3 text-sm font-medium transition ${
                        active ? "bg-emerald-100 text-emerald-700" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                      }`}
                    >
                      <span className="w-5 text-center text-base">{i.icon}</span>
                      {i.label}
                      {i.badge ? <span className="ml-auto rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-700">{i.badge}</span> : null}
                    </Link>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}
    </nav>
  );

  const user = (
    <div className="border-t border-zinc-200 pt-4">
      <p className="truncate text-sm font-medium text-zinc-900">{name}</p>
      <p className="text-xs capitalize text-zinc-600">{role}</p>
      <button type="button" onClick={logout} className="mt-3 text-xs font-medium text-zinc-600 hover:text-zinc-900">
        Log out
      </button>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar: the link list scrolls on its own, the user block stays pinned. */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-zinc-200 bg-white p-5 lg:flex">
        <div className="mb-4 shrink-0">
          <p className="px-3 text-xs font-semibold uppercase tracking-[0.2em] text-emerald-700">Apex Leads</p>
          <p className="px-3 text-lg font-semibold text-zinc-900">Team portal</p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1 [scrollbar-width:thin]">{links}</div>
        <div className="shrink-0 pt-4">{user}</div>
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 border-b border-zinc-200 bg-white/90 backdrop-blur lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <p className="text-sm font-semibold text-zinc-900">
            <span className="text-emerald-700">Apex</span> Team
          </p>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-800"
          >
            {open ? "Close" : "Menu"}
          </button>
        </div>
        {open ? (
          <div className="max-h-[80vh] space-y-4 overflow-y-auto px-4 pb-4">
            {links}
            {user}
          </div>
        ) : null}
      </div>
    </>
  );
}
