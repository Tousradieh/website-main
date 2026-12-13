import type { RefObject } from 'react';
import { ChevronDown } from 'lucide-react';
import { EMPLOYEE_PORTAL_LINKS } from '@/lib/constants';
import { useHammasirData } from '@/hooks/useHammasirData';
import type { PortalFeatures } from '@/lib/hammasir';
import { cn } from '@/lib/utils';

interface EmployeeMenuProps {
  variant: 'desktop' | 'mobile';
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  containerRef: RefObject<HTMLDivElement | null>;
}

export default function EmployeeMenu({
  variant,
  isOpen,
  onToggle,
  onClose,
  containerRef,
}: EmployeeMenuProps) {
  const isDesktop = variant === 'desktop';

  return (
    <div
      className={cn(isDesktop ? 'relative mr-2 xl:mr-3' : 'px-2 py-1')}
      ref={containerRef}
    >
      <button
        type="button"
        onClick={onToggle}
        className={cn(
          'flex items-center font-medium text-brand-100 transition-colors hover:bg-white/10 hover:text-white',
          isDesktop
            ? 'gap-1.5 rounded-md px-2.5 xl:px-4 py-2 text-xs xl:text-sm duration-200 whitespace-nowrap'
            : 'w-full justify-between rounded-md px-3 py-3 text-sm',
        )}
        aria-expanded={isOpen}
        aria-haspopup="true"
      >
        <span>پنل کارکنان</span>
        <ChevronDown
          size={16}
          className={cn('transition-transform duration-200', isOpen && 'rotate-180')}
        />
      </button>

      {isOpen ? (
        <div
          className={cn(
            isDesktop
              ? 'absolute left-0 top-full mt-2 w-72 rounded-lg border border-white/15 bg-brand-900 p-2 shadow-xl'
              : 'mt-1 space-y-1 rounded-md bg-brand-800 p-2',
          )}
        >
          <EmployeeLinks isDesktop={isDesktop} onClose={onClose} />
        </div>
      ) : null}
    </div>
  );
}

function EmployeeLinks({ isDesktop, onClose }: { isDesktop: boolean; onClose: () => void }) {
  const { data } = useHammasirData<{ features: PortalFeatures }>('/api/status');
  const links = EMPLOYEE_PORTAL_LINKS.filter((link) =>
    link.href !== '/hammasir' || data?.features.campaign || data?.features.strategy,
  );
  return links.map((link) => {
    const guideOnly = link.href === '/hammasir' && data?.features.strategy && !data.features.campaign;
    return (
      <a
        key={link.href}
        href={guideOnly ? '/hammasir#strategy/map' : link.href}
        {...(link.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        onClick={onClose}
        className={cn('block rounded-md px-3 py-3 transition-colors hover:bg-white/10', !isDesktop && 'text-right')}
      >
        <span className="block text-sm font-semibold text-white">{guideOnly ? 'راهنمای استراتژی' : link.label}</span>
        <span className="mt-1 block text-xs text-brand-100/70">
          {guideOnly ? 'نقشه و راهنمای استراتژی سازمان' : link.description}
        </span>
      </a>
    );
  });
}
