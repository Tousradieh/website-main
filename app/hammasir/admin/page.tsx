import type { Metadata } from 'next';
import AdminPanel from '@/components/hammasir/AdminPanel';
import { HAMMASIR_NAME } from '@/lib/hammasir';

export const metadata: Metadata = {
  title: `مدیریت ${HAMMASIR_NAME}`,
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function HammasirAdminPage() {
  return (
    <>
      <header className="bg-brand-900 px-4 pb-6 pt-24 text-white sm:px-6 lg:px-8">
        <div className="mx-auto max-w-[96rem]">
          <h1 className="font-heading text-2xl font-black sm:text-3xl">مدیریت {HAMMASIR_NAME}</h1>
        </div>
      </header>
      <section className="bg-background py-6 md:py-10">
        <div className="mx-auto max-w-[96rem] px-4 sm:px-6 lg:px-8">
          <AdminPanel />
        </div>
      </section>
    </>
  );
}
