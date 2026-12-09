import type { Metadata } from 'next';
import { Montserrat } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/contexts/AuthContext';
import Navbar from '@/components/Navbar';
import ConditionalFooter from '@/components/ConditionalFooter';
import { SpeedInsights } from '@vercel/speed-insights/next';

const montserrat = Montserrat({
  subsets: ['latin'],
  variable: '--font-montserrat',
  weight: ['300', '400', '500', '600', '700', '800', '900'],
  style: ['normal'],
});

export const metadata: Metadata = {
  title: 'Brightside — Financial Literacy for Everyone',
  description: 'Brightside is a nonprofit empowering communities through practical financial education — from kids learning to save their first dollar, to seniors planning their legacy.',
  icons: {
    icon: '/logo.png?v=2',
    apple: '/logo.png?v=2',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${montserrat.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var m=localStorage.getItem('darkMode');if(m==='true'){document.documentElement.classList.add('dark')}else{document.documentElement.classList.remove('dark')}}catch(e){}})();` }} />
      </head>
      <body className="min-h-full flex flex-col bg-warm-white dark:bg-[#1a1f1a] text-charcoal dark:text-[#e8f0e0] transition-colors duration-200">
        <AuthProvider>
          <Navbar />
          <main className="flex-grow flex flex-col">{children}</main>
          <ConditionalFooter />
          <SpeedInsights />
        </AuthProvider>
      </body>
    </html>
  );
}
