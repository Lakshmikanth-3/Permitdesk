import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'PermitDesk | Permit to work', description: 'Authorize, monitor, and safely close hazardous maintenance work.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
