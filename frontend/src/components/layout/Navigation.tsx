"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import styles from "./Navigation.module.css";

export default function Navigation() {
  const pathname = usePathname();
  const { status, user } = useAuth();

  const navItems = [
    { label: "Главная", href: "/" },
    { label: "Каталог курсов", href: "/courses" },
  ];

  if (status === "authenticated") {
    navItems.push({ label: "Мои курсы", href: "/my-courses" });
  }

  if (status === "authenticated" && user?.roles.includes("Author")) {
    navItems.push({ label: "Курсы автора", href: "/author" });
  }

  return (
    <nav className={styles.desktopNav}>
      <ul className={styles.navList}>
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={`${styles.navLink} ${isActive ? styles.active : ""}`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}