import type { JSX } from 'react'
import {
  Briefcase,
  Code2,
  Globe,
  Layers,
  Shield,
  Star,
  Terminal,
  User
} from 'lucide-react'

interface ProfileAvatarIconProps {
  avatar: string
  className?: string
}

export function ProfileAvatarIcon({ avatar, className = 'h-3 w-3' }: ProfileAvatarIconProps): JSX.Element {
  switch (avatar) {
    case 'briefcase':
      return <Briefcase className={className} />
    case 'code':
      return <Code2 className={className} />
    case 'shield':
      return <Shield className={className} />
    case 'globe':
      return <Globe className={className} />
    case 'star':
      return <Star className={className} />
    case 'layers':
      return <Layers className={className} />
    case 'terminal':
      return <Terminal className={className} />
    case 'user':
      return <User className={className} />
    default:
      return (
        <span className="text-[10px] font-bold leading-none uppercase">
          {avatar.slice(0, 2)}
        </span>
      )
  }
}
