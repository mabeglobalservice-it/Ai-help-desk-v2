"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getSessionUser, getToken } from "@/lib/session";
import { homePathForRole } from "@/lib/roles";

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    router.replace(getToken() ? homePathForRole(getSessionUser()?.role) : "/login");
  }, [router]);

  return null;
}
