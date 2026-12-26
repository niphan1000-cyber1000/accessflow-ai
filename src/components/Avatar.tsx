import { useState } from 'react';

interface AvatarProps {
  name: string;
  initials: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'slate' | 'indigo' | 'rose' | 'violet' | 'emerald';
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-11 w-11 text-sm',
};

const TONE_CLASSES: Record<NonNullable<AvatarProps['tone']>, string> = {
  slate: 'bg-[#283148] text-[#E2E8F0] border-[#3B4666]',
  indigo: 'bg-[#4338CA] text-white border-[#6366F1]/40',
  rose: 'bg-[#BE123C] text-white border-[#FB7185]/40',
  violet: 'bg-[#7E22CE] text-white border-[#C084FC]/40',
  emerald: 'bg-[#047857] text-white border-[#34D399]/40',
};

export function Avatar({
  name,
  initials,
  src,
  size = 'md',
  tone = 'slate',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={`รูปโปรไฟล์ ${name}`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${SIZE_CLASSES[size]} shrink-0 rounded-full object-cover object-top border border-[#2F364E] bg-[#1E2436]`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${SIZE_CLASSES[size]} ${TONE_CLASSES[tone]} shrink-0 rounded-full font-semibold flex items-center justify-center border select-none`}
    >
      {initials}
    </div>
  );
}
