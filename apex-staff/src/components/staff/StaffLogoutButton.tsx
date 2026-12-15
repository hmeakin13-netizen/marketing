"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function StaffLogoutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={async () => {
        await createClient().auth.signOut();
        router.push("/login");
        router.refresh();
      }}
      className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-100"
    >
      Log out
    </button>
  );
}
