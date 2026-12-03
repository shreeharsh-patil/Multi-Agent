import { cn } from '@/lib/utils'

/** Shown while the microphone is on. Adapted from Flawik "Voice Bloom" (MIT). */
export function VoiceBars({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('inline-flex h-4 items-center gap-[3px]', className)}>
      {[0.5, 0.8, 1, 0.7, 0.45].map((peak, index) => (
        <span key={index} className="w-[3px] origin-center animate-voice-bar rounded-full bg-current" style={{ height: `${peak * 100}%`, animationDelay: `${index * 110}ms` }} />
      ))}
    </span>
  )
}
