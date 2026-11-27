import type { Metadata } from "next";
import { Golos_Text } from "next/font/google";
import { LanguageProvider } from "@/lib/i18n/provider";
import "./globals.css";
import { StoreProvider } from "@/lib/store";
import { ReminderWatcher } from "@/components/dashboard/ReminderWatcher";
const golos = Golos_Text({
  subsets: ["latin", "cyrillic", "cyrillic-ext"],
  display: "swap",
  variable: "--font-ui",
});
export const metadata: Metadata = {
  title: "Study Buddy",
  description: "Study Buddy — AI desk robot for students",
};
export const viewport = { themeColor: "#000000" };
export default function Layout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={golos.variable}>
      <body>
        <StoreProvider>
          <LanguageProvider>
            <ReminderWatcher />
            {children}
          </LanguageProvider>
        </StoreProvider>
      </body>
    </html>
  );
}
