import type { Metadata } from "next";
import "./globals.css";
import NotificationProvider from "./notifications";

export const metadata: Metadata = {
  title:"경력 작업실",
  description:"프로젝트 근거에서 직무별 이력서와 자소서까지",
  robots:{index:false,follow:false},
  icons:{icon:"/favicon.svg"},
};

export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="ko"><body><NotificationProvider>{children}</NotificationProvider></body></html>;
}
