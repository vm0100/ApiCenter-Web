import { useMemo } from 'react';
import { getConnectionProviderVisual } from '@/app/shared/lib/connectionVisuals';
import { cn } from '@/app/shared/lib/utils';
import type { ConnectorIcon } from '@/app/shared/types/apicenter';

interface ConnectorIconBadgeProps {
  providerCode: string;
  icon?: ConnectorIcon | null;
  size?: 'sm' | 'md' | 'lg';
  showTag?: boolean;
  className?: string;
}

const SAFE_SVG_TAGS = new Set([
  'svg',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'g',
]);

function sanitizeInlineSvg(rawSvg: string): string | null {
  if (typeof window === 'undefined' || !rawSvg.trim().startsWith('<svg')) return null;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
    const root = doc.documentElement;
    if (!root || root.tagName.toLowerCase() !== 'svg') return null;

    const cleanNode = (el: Element): void => {
      for (const attr of Array.from(el.attributes)) {
        const lower = attr.name.toLowerCase();
        if (lower.startsWith('on') || lower === 'href' || lower === 'xlink:href') {
          el.removeAttribute(attr.name);
        }
      }
      for (const child of Array.from(el.children)) {
        if (!SAFE_SVG_TAGS.has(child.tagName.toLowerCase())) {
          child.remove();
        } else {
          cleanNode(child);
        }
      }
    };

    cleanNode(root);
    root.setAttribute('class', 'h-full w-full');
    return root.outerHTML;
  } catch {
    return null;
  }
}

export function ConnectorIconBadge({
  providerCode,
  icon,
  size = 'md',
  showTag = true,
  className,
}: ConnectorIconBadgeProps) {
  const fallback = getConnectionProviderVisual(providerCode);
  const FallbackIcon = fallback.Icon;

  const safeSvg = useMemo(() => {
    if (icon?.format === 'svg' && icon.value) {
      return sanitizeInlineSvg(icon.value);
    }
    return null;
  }, [icon]);

  const boxSize =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-11 w-11';
  const glyphSize =
    size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-5 w-5' : 'h-4 w-4';

  const customStyle =
    icon?.accentColor && (safeSvg || icon.format === 'url')
      ? { backgroundColor: icon.accentColor, color: '#ffffff' }
      : undefined;

  return (
    <div
      style={customStyle}
      className={cn(
        'flex shrink-0 flex-col items-center justify-center rounded-lg',
        boxSize,
        !customStyle && fallback.bgClass,
        className,
      )}
    >
      {safeSvg ? (
        <span
          className={cn('inline-flex items-center justify-center', glyphSize)}
          dangerouslySetInnerHTML={{ __html: safeSvg }}
        />
      ) : icon?.format === 'url' && icon.value ? (
        <img
          src={icon.value}
          alt={providerCode}
          className={cn('object-contain', glyphSize)}
        />
      ) : (
        <FallbackIcon className={glyphSize} />
      )}
      {showTag && size !== 'sm' && (
        <span className="mt-0.5 text-[9px] leading-none font-semibold tracking-tight opacity-90">
          {fallback.shortTag}
        </span>
      )}
    </div>
  );
}
