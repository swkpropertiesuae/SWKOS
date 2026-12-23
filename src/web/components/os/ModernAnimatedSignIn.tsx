import React, { memo, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { Eye, EyeOff } from 'lucide-react'

export const BottomGradient = () => (
  <>
    <span className="pointer-events-none absolute inset-x-0 -bottom-px block h-px w-full bg-gradient-to-r from-transparent via-[#64abb4] to-transparent opacity-0 transition duration-500 group-hover/btn:opacity-100" />
    <span className="pointer-events-none absolute inset-x-10 -bottom-px mx-auto block h-px w-1/2 bg-gradient-to-r from-transparent via-[#c3e4e9] to-transparent opacity-0 blur-sm transition duration-500 group-hover/btn:opacity-100" />
  </>
)

export const BoxReveal = memo(function BoxReveal({
  children,
  className = '',
  delay = 0,
  width = 'fit-content',
}: {
  children: ReactNode
  className?: string
  delay?: number
  width?: 'fit-content' | '100%'
}) {
  return (
    <div style={{ position: 'relative', width, overflow: 'hidden' }} className={className}>
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, delay, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>
    </div>
  )
})

export const Ripple = memo(function Ripple({
  mainCircleSize = 210,
  mainCircleOpacity = 0.24,
  numCircles = 7,
}: {
  mainCircleSize?: number
  mainCircleOpacity?: number
  numCircles?: number
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 select-none overflow-hidden [mask-image:linear-gradient(to_bottom,white,transparent_92%)]"
    >
      {Array.from({ length: numCircles }, (_, i) => {
        const size = mainCircleSize + i * 74
        const opacity = Math.max(0.03, mainCircleOpacity - i * 0.03)
        const borderStyle = i === numCircles - 1 ? 'dashed' : 'solid'
        return (
          <div
            key={i}
            className="bw-ripple-ring absolute left-1/2 top-1/2 rounded-full border"
            style={{
              width: `${size}px`,
              height: `${size}px`,
              opacity,
              animationDelay: `${i * 0.14}s`,
              borderStyle,
              borderWidth: '1px',
              borderColor: i % 2 === 0 ? 'rgba(100, 171, 180, 0.38)' : 'rgba(195, 228, 233, 0.28)',
              background:
                i === 0
                  ? 'radial-gradient(circle, rgba(41, 96, 103, 0.20), transparent 72%)'
                  : 'rgba(255, 255, 255, 0.015)',
            }}
          />
        )
      })}
    </div>
  )
})

export interface OrbitIconSpec {
  id: string
  label: string
  icon: ReactNode
  radius: number
  duration: number
  delay: number
  reverse?: boolean
}

export const OrbitingCircles = memo(function OrbitingCircles({
  children,
  radius = 140,
  duration = 24,
  delay = 0,
  reverse = false,
  title,
}: {
  children: ReactNode
  radius?: number
  duration?: number
  delay?: number
  reverse?: boolean
  title?: string
}) {
  return (
    <>
      <svg
        aria-hidden="true"
        xmlns="http://www.w3.org/2000/svg"
        className="pointer-events-none absolute inset-0 size-full"
      >
        <circle
          cx="50%"
          cy="50%"
          r={radius}
          fill="none"
          stroke="rgba(100, 171, 180, 0.20)"
          strokeWidth="1"
          strokeDasharray="3 6"
        />
      </svg>
      <div
        title={title}
        style={
          {
            '--bw-orbit-radius': radius,
            '--bw-orbit-duration': `${duration}s`,
            '--bw-orbit-angle': Math.round((delay / Math.max(duration, 1)) * 360),
            animationDelay: `-${delay}s`,
          } as React.CSSProperties
        }
        className={`absolute left-1/2 top-1/2 -ml-6 -mt-6 flex size-12 items-center justify-center rounded-2xl border border-[#64abb4]/45 bg-[#113236]/85 text-[#c3e4e9] shadow-[inset_0_1px_0_rgba(195,228,233,0.28),0_12px_28px_-10px_rgba(0,0,0,0.65)] backdrop-blur-md ${
          reverse ? 'bw-orbit-item-reverse' : 'bw-orbit-item'
        }`}
      >
        {children}
      </div>
    </>
  )
})

export const TechOrbitDisplay = memo(function TechOrbitDisplay({
  iconsArray,
  centerContent,
}: {
  iconsArray: OrbitIconSpec[]
  centerContent: ReactNode
}) {
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden">
      <Ripple mainCircleSize={190} mainCircleOpacity={0.26} numCircles={7} />
      <div className="relative z-10 flex flex-col items-center text-center px-6">
        {centerContent}
      </div>
      {iconsArray.map((item) => (
        <OrbitingCircles
          key={item.id}
          radius={item.radius}
          duration={item.duration}
          delay={item.delay}
          reverse={item.reverse}
          title={item.label}
        >
          {item.icon}
        </OrbitingCircles>
      ))}
    </div>
  )
})

export function AnimatedInput({
  id,
  label,
  type = 'text',
  value,
  onChange,
  placeholder,
  autoComplete,
  required,
}: {
  id: string
  label: string
  type?: 'text' | 'email' | 'password'
  value: string
  onChange: (value: string) => void
  placeholder?: string
  autoComplete?: string
  required?: boolean
}) {
  const [showPassword, setShowPassword] = useState(false)
  const isPassword = type === 'password'
  const resolvedType = isPassword ? (showPassword ? 'text' : 'password') : type

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[12px] font-semibold text-[#1f3538]">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={id}
          type={resolvedType}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          className="h-11 w-full rounded-xl border border-[#ccdcde] bg-white px-3.5 pr-10 text-[13.5px] text-[#113236] placeholder:text-[#779295] shadow-[inset_0_1px_2px_rgba(17,50,54,0.04)] transition focus:border-[#1d5057] focus:ring-2 focus:ring-[#1d5057]/20 outline-none"
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#455d60] hover:text-[#1d5057] transition cursor-pointer"
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
      </div>
    </div>
  )
}
