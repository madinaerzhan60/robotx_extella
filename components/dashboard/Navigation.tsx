"use client";
import Link from "next/link";
import { FaceModeLink } from "@/components/robot/FaceModeLink";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  ListTodo,
  Timer,
  Settings,
  Bot,
  History,
  Brain,
} from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";
export function Navigation() {
  const { t } = useI18n();
  const path = usePathname();
  const items = [
    { href: "/dashboard", label: t.today, Icon: CalendarDays },
    { href: "/dashboard/tasks", label: t.tasks, Icon: ListTodo },
    { href: "/dashboard/pomodoro", label: t.pomodoro, Icon: Timer },
    { href: "/dashboard/history", label: t.history, Icon: History },
    { href: "/dashboard/memory", label: t.memory, Icon: Brain },
    { href: "/dashboard/settings", label: t.settings, Icon: Settings },
    { href: "/robot", label: t.robot, Icon: Bot },
  ];
  return (
    <>
      <aside className="sidebar">
        <Link href="/dashboard" className="brand">
          Study Buddy
        </Link>
        <nav>
          {items.map(({ href, label, Icon }) => (
            <FaceModeLink
              className={path === href ? "active" : ""}
              aria-current={path === href ? "page" : undefined}
              href={href}
              key={href}
            >
              <Icon size={20} strokeWidth={1.75} />
              {label}
            </FaceModeLink>
          ))}
        </nav>
      </aside>
      <nav className="mobile-nav">
        {items
          .filter((_, i) => [0, 1, 2, 5, 6].includes(i))
          .map(({ href, label, Icon }) => (
            <FaceModeLink
              href={href}
              key={href}
              aria-current={path === href ? "page" : undefined}
            >
              <Icon size={20} strokeWidth={1.75} />
              <span>{label}</span>
            </FaceModeLink>
          ))}
      </nav>
    </>
  );
}
